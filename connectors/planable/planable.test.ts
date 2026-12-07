import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { ATTRIBUTION, collectPlanable, MENTIONS_SKIPPED, MENTIONS_WITHOUT_LINK, zonedDayBounds } from './collect-core.ts'
import { builtMentionIdentity, builtMentionNativeId, coveredFrom, hasNoLink, keywordOwners, profileOwners, MentionsSchema, mentionFieldShape, mentionNativeId, mentionRow, mentionSkipReasons, pageMetrics, platformOf } from './normalize.ts'
import { FakeDb, fakeFetch, noSleep, type FakeResponse } from '../shared/test-helpers.ts'

// Răspunsurile sunt construite după schema OpenAPI publică (api.planable.io/api/v1/openapi.json, 2026-10-12):
// derivate din documentație, neconfirmate pe un cont real.

const T1 = '10000000-0000-0000-0000-000000000001'
const T2 = '10000000-0000-0000-0000-000000000002'
const B1 = '20000000-0000-0000-0000-000000000011'
const B2 = '20000000-0000-0000-0000-000000000021'
const CRED = '50000000-0000-0000-0000-0000000000c1'
const CONN = '50000000-0000-0000-0000-0000000000c2'
const CONN_T2 = '50000000-0000-0000-0000-0000000000c3'
const NOW = new Date('2026-10-08T07:00:00Z') // 10:00 în București; ieri = 2026-10-07
const TOKEN = 'pln_SECRET-TOKEN-DO-NOT-LOG'
const WS = 'ws-urinal'

const page = (id: string, platform: string, isConnected = true) => ({ id, name: `Pagina ${id}`, platform, workspaceId: WS, createdAt: '2026-01-01T00:00:00Z', isConnected, profilePicture: null, link: null })
const snapshot = (fetchedAt: string, totalFollowers: number, extra: Record<string, unknown> = {}) => ({
  pageId: 'pg-ig', pageType: 'instagram', fetchedAt, partial: false,
  instagram: { gainedFollowers: 3, unFollows: 1, totalFollowers, impressions: 900, views: 1200, reach: 700, engagement: 55, ...extra },
})
const post = (id: string, o: Record<string, unknown> = {}) => ({
  id, workspaceId: WS, pageId: 'pg-ig', type: 'post', classification: 'organic', plainText: `Text ${id}`, createdAt: '2026-10-01T08:00:00Z', creatorId: 'u1',
  campaignId: null, media: [], scheduledAt: '2026-10-02T09:30:00Z', status: 'published', approved: true, approval: {}, published: true, scheduledSet: true,
  teamOnly: false, archived: false, commentsCounter: 0, notesCounter: 0, suggestionsCounter: 0, publishedPostLink: `https://www.instagram.com/p/${id}/`, ...o,
})
const mention = (url: string, sentiment = 'positive') => ({ platform: 'instagram', publishedAt: '2026-10-05T12:00:00Z', engagement: 10, sentiment, url, text: `Mențiune ${url}`, author: { name: 'A', username: 'a', profileImageUrl: null } })
const json = (body: unknown, status = 200): FakeResponse => ({ status, body: JSON.stringify(body) })

function routes(overrides: Record<string, FakeResponse | ((url: URL) => FakeResponse)> = {}) {
  const base: Record<string, FakeResponse | ((url: URL) => FakeResponse)> = {
    '/api/v1/workspaces': json({ data: [{ id: WS, name: 'Urinal', companyId: 'co1', timezone: 'Europe/Bucharest' }] }),
    '/api/v1/pages': json({ data: [page('pg-ig', 'instagram'), page('pg-off', 'facebook', false)], pagination: { offset: 0, limit: 50, hasMore: false } }),
    '/api/v1/pages/pg-ig/metrics': json({
      data: [snapshot('2026-10-06T05:00:00Z', 5000), snapshot('2026-10-06T20:00:00Z', 5010), snapshot('2026-10-07T05:00:00Z', 5020, { reach: undefined })],
      pagination: { offset: 0, limit: 90, hasMore: false },
    }),
    '/api/v1/posts': json({ data: [post('p1'), post('p2', { published: false, status: 'draft' })], pagination: { offset: 0, limit: 50, hasMore: false } }),
    '/api/v1/posts/p1/metrics': json({ data: { postId: 'p1', pageId: 'pg-ig', pageType: 'instagram', fetchedAt: '2026-10-07T06:00:00Z', impressions: 400, engagement: 30, reactions: 25, instagram: {} } }),
    '/api/v1/keywords': json({ data: [{ keywordId: 'k1', text: 'Urinal', type: 'brand', createdAt: '2026-01-01T00:00:00Z' }] }),
    '/api/v1/pages/pg-ig/competitors': json({ data: [] }),
    '/api/v1/keywords/k1/mentions': (url) =>
      url.searchParams.get('cursor') === '1'
        ? json({ data: [mention('https://x.com/b/1', 'negative')], pagination: { nextCursor: null, total: 2 } })
        : json({ data: [mention('https://x.com/a/1')], pagination: { nextCursor: 1, total: 2 } }),
  }
  const table = { ...base, ...overrides }
  return fakeFetch((raw) => {
    const url = new URL(raw)
    const r = table[url.pathname]
    if (!r) throw new Error(`rută neașteptată ${url.pathname}`)
    return typeof r === 'function' ? r(url) : r
  })
}

function setup(o: { credential?: 'unverified' | 'missing' | 'invalid' | null; connections?: Array<Record<string, unknown>>; tables?: Record<string, Array<Record<string, unknown>>> } = {}) {
  const cred = o.credential === undefined ? 'unverified' : o.credential
  const db = new FakeDb({
    source_connections: [
      ...(cred ? [{ id: CRED, tenant_id: T1, brand_id: null, provider: 'planable_account', external_account_id: 'STADA', status: 'active', credential_status: cred }] : []),
      ...(o.connections ?? [{ id: CONN, tenant_id: T1, brand_id: B1, provider: 'planable', external_account_id: WS, status: 'active', credential_status: 'missing' }]),
    ],
    sync_runs: [],
    provider_api_calls: [],
    social_daily: [],
    social_posts: [],
    mentions: [],
    ...o.tables,
  })
  const validations: Array<Record<string, unknown>> = []
  db.rpcs.get_source_token = (a) => {
    if (a.p_connection_id !== CRED) throw new Error('token cerut pentru altă conexiune')
    return TOKEN
  }
  db.rpcs.record_source_validation = (a) => void validations.push(a)
  return { db, validations }
}

describe('normalizare Planable', () => {
  test('platformele, ca în contractul CSV', () => {
    assert.equal(platformOf('twitter'), 'x')
    assert.equal(platformOf('googleMyBusiness'), 'google_business')
    assert.equal(platformOf('Instagram'), 'instagram')
  })

  test('metricile de pagină: câmp lipsă → NULL, valoare negativă → NULL cu notă', () => {
    const notes: string[] = []
    const r = pageMetrics({ pageId: 'p', pageType: 'linkedin', fetchedAt: '2026-10-07T00:00:00Z', partial: false, linkedin: { totalFollowers: 10, impressions: -1, reactions: 0 } }, notes)
    assert.equal(r.metrics.followers, 10)
    assert.equal(r.metrics.impressions, null)
    assert.equal(r.metrics.likes, 0)
    assert.equal(r.metrics.comments, null)
    assert.equal(notes.length, 1)
  })

  test('native_id identic cu importul CSV fără ID (hash-ul URL-ului)', () => {
    assert.match(mentionNativeId('https://x.com/a/1'), /^h:[0-9a-f]{32}$/)
  })

  const parsed = (o: Record<string, unknown>) => MentionsSchema.parse({ data: [{ ...mention('https://x.com/a/1'), ...o }], pagination: { nextCursor: null } }).data[0]!

  test('motivele pentru care o mențiune e sărită: URL fără http(s) sau dată invalidă; fără link, dar cu dată, nu se sare', () => {
    const m = parsed
    assert.deepEqual(mentionSkipReasons(m({})), [])
    assert.deepEqual(mentionSkipReasons(m({ url: '' })), [], 'fără link, cu dată: se scrie cu cheie construită')
    assert.deepEqual(mentionSkipReasons(m({ url: '   ' })), [])
    assert.deepEqual([hasNoLink(m({ url: '' })), hasNoLink(m({ url: '  ' })), hasNoLink(m({}))], [true, true, false])
    assert.deepEqual(mentionSkipReasons(m({ url: 'www.exemplu.ro/articol' })), ['url_not_http'])
    assert.deepEqual(mentionSkipReasons(m({ publishedAt: 'ieri' })), ['date_invalid'])
    assert.deepEqual(mentionSkipReasons(m({ url: '', publishedAt: '' })), ['url_missing', 'date_invalid'])
  })

  test('cheia construită: aceeași mențiune dă aceeași cheie; rețeaua, autorul, momentul, textul sau numărul de ordine o schimbă', () => {
    const web = (o: Record<string, unknown> = {}) => parsed({ platform: 'web', url: '', text: null, author: { name: 'Site de știri', username: null, profileImageUrl: null }, ...o })
    const id = (o: Record<string, unknown> = {}, n = 1) => builtMentionNativeId(builtMentionIdentity(web(o)), n)
    assert.match(id(), /^s:[0-9a-f]{32}$/)
    assert.equal(id(), id(), 'stabilă între rulări')
    assert.equal(id({ platform: ' WEB ' }), id(), 'spațiile și majusculele rețelei nu contează')
    assert.equal(id({ author: { name: ' site de ȘTIRI ', username: null } }), id(), 'nici ale autorului')
    assert.equal(id({ publishedAt: '2026-10-05T15:00:00+03:00' }), id(), 'același moment, scris cu alt fus')
    assert.equal(id({ sentiment: 'negative', engagement: 999 }), id(), 'sentimentul și engagementul se pot schimba fără o mențiune nouă')
    const others = [id({ platform: 'news' }), id({ author: { name: 'Alt site', username: null } }), id({ publishedAt: '2026-10-05T12:00:01Z' }), id({ text: 'Un text' }), id({}, 2)]
    assert.equal(new Set([id(), ...others]).size, others.length + 1)
    assert.ok(!id().startsWith('h:'), 'nu se poate confunda cu o cheie din URL')
  })

  test('rândul unei mențiuni fără link: url și text NULL, niciun câmp inventat; autorul cum îl trimite sursa (AI)', () => {
    const m = parsed({ platform: 'web', url: '', text: null, author: { name: 'Site de știri', username: null, profileImageUrl: null } })
    const key = builtMentionNativeId(builtMentionIdentity(m), 1)
    const row = mentionRow(m, { tenant_id: T1, brand_id: B1, source_id: 'c', sync_run_id: 'r', collected_at: '2026-10-08T05:00:00.000Z', payload_hash: 'a'.repeat(64), timezone: 'Europe/Bucharest' } as never, null, key)
    assert.deepEqual([row.native_id, row.url, row.text, row.source_name, row.sentiment], [key, null, null, 'web', 'positive'])
    assert.deepEqual([row.author_name, row.author_username, row.engagement], ['Site de știri', null, 10], 'username gol → NULL, nu text inventat')
    assert.ok(!('profileImageUrl' in row) && !JSON.stringify(row).includes('profileImageUrl'), 'poza de profil nu se păstrează')
    // Cu link, rândul rămâne cel dinainte.
    assert.equal(mentionRow(parsed({}), {} as never).url, 'https://x.com/a/1')
  })
})

describe('câmpurile unei mențiuni (diagnostic)', () => {
  test('doar nume: cu valoare, goale și cele cu link http(s); obiectele se deschid un nivel', () => {
    const shape = mentionFieldShape({
      platform: 'web', url: '', publishedAt: '2026-10-05T12:00:00Z', text: 'Text SECRET', sentiment: null, tags: [], media: ['a'], engagement: 0,
      permalink: ' https://exemplu.ro/stire-SECRET ', author: { name: 'Ana SECRET', username: '', site: 'http://exemplu.ro', deep: { x: 1 } }, extra: {},
      'cheie ciudată/<x>': 1,
    })
    assert.deepEqual(shape.filled.sort(), ['author.deep', 'author.name', 'author.site', 'cheie_ciudat_x_', 'engagement', 'media', 'permalink', 'platform', 'publishedAt', 'text'])
    assert.deepEqual(shape.empty.sort(), ['author.username', 'extra', 'sentiment', 'tags', 'url'])
    assert.deepEqual(shape.links.sort(), ['author.site', 'permalink'])
    assert.ok(!JSON.stringify(shape).includes('SECRET'), 'valorile nu apar')
  })
})

describe('collectPlanable', () => {
  test('fără token al clientului: not_connected, fără sync_run și fără cereri', async () => {
    const { db } = setup({ credential: null })
    const f = routes()
    const out = await collectPlanable({ db, fetch: f.fetch, sleep: noSleep().sleep, now: () => NOW })
    assert.deepEqual(out.map((o) => [o.source, o.status]), [['planable_analytics', 'not_connected'], ['planable_listening', 'not_connected'], ['planable_listening_competitors', 'not_connected'], ['planable_listening_topics', 'not_connected'], ['planable_competitors', 'not_connected']])
    assert.equal(db.tables.sync_runs!.length, 0)
    assert.equal(f.calls.length, 0)
  })

  test('token marcat invalid: motivul apare pe conexiunile brandurilor', async () => {
    const { db } = setup({ credential: 'invalid' })
    const out = await collectPlanable({ db, fetch: routes().fetch, sleep: noSleep().sleep, now: () => NOW })
    assert.equal(out[0]!.status, 'not_connected')
    assert.match(out[0]!.reason ?? '', /token Planable/)
  })

  test('rulare completă: social, postări, mențiuni, cu proveniență API și acoperire', async () => {
    const { db, validations } = setup()
    const f = routes()
    const out = await collectPlanable({ db, fetch: f.fetch, sleep: noSleep().sleep, now: () => NOW })
    assert.deepEqual(out.map((o) => [o.source, o.status]), [['planable_analytics', 'succeeded'], ['planable_listening', 'succeeded'], ['planable_listening_competitors', 'not_connected'], ['planable_listening_topics', 'not_connected'], ['planable_competitors', 'not_connected']])

    const daily = db.tables.social_daily!
    assert.deepEqual(daily.map((r) => [r.date, r.followers]).sort(), [['2026-10-06', 5010], ['2026-10-07', 5020]])
    const oct7 = daily.find((r) => r.date === '2026-10-07')!
    assert.equal(oct7.reach_not_additive, null, 'reach lipsă → NULL, nu 0')
    assert.equal(oct7.platform, 'instagram')
    assert.equal(oct7.account_id, 'pg-ig')
    for (const r of [...daily, ...db.tables.social_posts!, ...db.tables.mentions!]) {
      assert.equal(r.collection_method, 'api')
      assert.equal(r.import_batch_id, null)
      assert.equal(r.row_number, null)
      assert.equal(r.source_id, CONN)
      assert.equal(r.tenant_id, T1)
      assert.equal(r.brand_id, B1)
      assert.match(String(r.payload_hash), /^[0-9a-f]{64}$/)
    }

    assert.equal(db.tables.social_posts!.length, 1, 'doar postarea publicată')
    assert.deepEqual(
      (({ post_id, metrics_scope, snapshot_date, impressions, engagements, likes }) => ({ post_id, metrics_scope, snapshot_date, impressions, engagements, likes }))(db.tables.social_posts![0]!),
      { post_id: 'p1', metrics_scope: 'lifetime', snapshot_date: '2026-10-07', impressions: 400, engagements: 30, likes: 25 },
    )
    assert.deepEqual(db.tables.mentions!.map((m) => m.sentiment).sort(), ['negative', 'positive'])

    const analytics = db.tables.sync_runs!.find((r) => r.source === 'planable_analytics')!
    assert.equal(analytics.source_connection_id, CONN)
    assert.deepEqual(analytics.coverage, { social_daily: { expected_days: 35, covered_days: 2, coverage: 0.0571 } })
    assert.equal(analytics.period_end, '2026-10-07')

    assert.ok(f.calls.every((c) => (c.init?.headers as Record<string, string>).Authorization === `Bearer ${TOKEN}`))
    assert.ok(!f.calls.some((c) => c.url.includes('pg-off/metrics')), 'pagina neconectată nu se interoghează')
    const calls = db.tables.provider_api_calls!
    assert.deepEqual(calls.map((c) => [c.source_connection_id, c.brand_id]), [[CRED, null], [CONN, B1]])
    assert.equal(calls.reduce((s, c) => s + (c.calls as number), 0), f.calls.length, 'fiecare cerere e contorizată')
    assert.deepEqual(validations, [{ p_connection_id: CRED, p_ok: true }])
    assert.ok(!JSON.stringify(db.tables).includes('SECRET-TOKEN'), 'tokenul nu ajunge în baza de date')
  })

  test('cont propriu (D-22): autorul = o pagină a workspace-ului pe aceeași platformă; extern = false; fără autor = null', async () => {
    const { db } = setup()
    const own = { platform: 'instagram', publishedAt: '2026-10-05T12:00:00Z', engagement: 1, url: 'https://ig.test/own', text: 'postarea noastră', author: { name: 'Pagina PG-IG', username: null, profileImageUrl: null } }
    const ext = { ...own, url: 'https://ig.test/ext', author: { name: 'Ana Popescu', username: 'ana.p', profileImageUrl: null } }
    const otherPlatform = { ...own, platform: 'tiktok', url: 'https://tt.test/x' }
    const noAuthor = { platform: 'instagram', publishedAt: '2026-10-05T12:00:00Z', engagement: 1, url: 'https://ig.test/none', text: 'x' }
    const f = routes({ '/api/v1/keywords/k1/mentions': json({ data: [own, ext, otherPlatform, noAuthor], pagination: { nextCursor: null, total: 4 } }) })
    await collectPlanable({ db, fetch: f.fetch, sleep: noSleep().sleep, now: () => NOW })
    const by = (u: string) => db.tables.mentions!.find((m) => m.url === u)!.author_is_owned
    assert.equal(by('https://ig.test/own'), true)
    assert.equal(by('https://ig.test/ext'), false)
    assert.equal(by('https://tt.test/x'), false, 'același nume pe altă platformă nu e contul propriu')
    assert.equal(by('https://ig.test/none'), null)
    const ana = db.tables.mentions!.find((m) => m.url === 'https://ig.test/ext')!
    assert.deepEqual([ana.author_name, ana.author_username], ['Ana Popescu', 'ana.p'], 'autorul se păstrează (deciziile AI)')
    const none = db.tables.mentions!.find((m) => m.url === 'https://ig.test/none')!
    assert.deepEqual([none.author_name, none.author_username], [null, null], 'fără autor în payload: NULL, nu un nume inventat')
  })

  test('mențiunile sărite: o notă pe rețea și motiv, cu numărul lor; cele valide se scriu, statusul rămâne succeeded', async () => {
    const { db } = setup()
    const bad = (o: Record<string, unknown>) => ({ ...mention('https://x.com/ok'), ...o })
    const data = [
      mention('https://x.com/ok'),
      bad({ platform: 'news', url: 'exemplu.ro/stire' }), bad({ platform: 'news', url: 'alt.ro/stire', permalink: 'https://legatura-ascunsa.test/1' }),
      bad({ platform: 'tiktok', url: '', publishedAt: 'necunoscut' }),
      bad({ platform: 'tiktok', publishedAt: '' }),
    ]
    const f = routes({ '/api/v1/keywords/k1/mentions': json({ data, pagination: { nextCursor: null, total: data.length } }) })
    const out = await collectPlanable({ db, fetch: f.fetch, sleep: noSleep().sleep, now: () => NOW })
    const l = out.find((o) => o.source === 'planable_listening')!
    assert.equal(l.status, 'succeeded', 'notele nu schimbă statusul')
    assert.equal(l.rows_written, 1)
    assert.deepEqual(db.tables.mentions!.map((m) => m.url), ['https://x.com/ok'])
    const notes = l.errors.filter((e) => e.dimension === MENTIONS_SKIPPED)
    assert.ok(notes.every((e) => e.code === 'parser_note'))
    const common = 'author.name, author.username, engagement, platform'
    assert.deepEqual(notes.map((e) => e.message), [
      '2 mențiuni sărite din news: URL care nu începe cu http(s)',
      'câmpurile lor (news): cu valoare: author.name, author.username, engagement, permalink (1), platform, publishedAt, sentiment, text, url; goale: author.profileImageUrl; cu link http(s): permalink (1)',
      '1 mențiune sărită din tiktok: fără dată de publicare validă',
      `câmpurile lor (tiktok): cu valoare: ${common}, sentiment, text, url; goale: author.profileImageUrl, publishedAt; cu link http(s): url`,
      '1 mențiune sărită din tiktok: fără URL și fără dată de publicare validă',
      `câmpurile lor (tiktok): cu valoare: ${common}, publishedAt, sentiment, text; goale: author.profileImageUrl, url; cu link http(s): niciunul`,
    ])
    assert.equal(l.errors.length, 6, 'două note pe grup, nu câte una pe mențiune')
    const run = db.tables.sync_runs!.find((r) => r.source === 'planable_listening')!
    assert.deepEqual((run.errors as Array<{ dimension?: string }>).filter((e) => e.dimension === MENTIONS_SKIPPED).length, 6, 'notele ajung în sync_runs.errors')
    for (const secret of ['exemplu.ro', 'legatura-ascunsa', 'Mențiune', 'necunoscut']) assert.ok(!JSON.stringify(run.errors).includes(secret), `valoarea „${secret}” nu se scrie în note`)
  })

  describe('mențiuni fără link (web)', () => {
    // Forma văzută la rularea reală din 11 nov. 2026: fără url și fără text; doar autor, dată, sentiment, engagement.
    const web = (name: string, publishedAt: string, o: Record<string, unknown> = {}) => ({ platform: 'web', publishedAt, engagement: 0, sentiment: 'neutral', url: '', text: '', author: { name, username: '', profileImageUrl: '' }, ...o })
    const listening = async (db: FakeDb, byKeyword: Record<string, unknown[]>, keywords = Object.keys(byKeyword)) => {
      const over: Record<string, FakeResponse> = { '/api/v1/keywords': json({ data: keywords.map((k) => ({ keywordId: k, text: k, type: 'brand', workspaceId: WS })) }) }
      for (const [k, data] of Object.entries(byKeyword)) over[`/api/v1/keywords/${k}/mentions`] = json({ data, pagination: { nextCursor: null, total: data.length } })
      const out = await collectPlanable({ db, fetch: routes(over).fetch, sleep: noSleep().sleep, now: () => NOW })
      return out.find((o) => o.source === 'planable_listening')!
    }
    const builtRows = (db: FakeDb) => db.tables.mentions!.filter((m) => String(m.native_id).startsWith('s:'))

    test('se scriu, cu url și text NULL și cheie construită; o notă spune câte sunt, fără să schimbe statusul', async () => {
      const { db } = setup()
      const l = await listening(db, { k1: [mention('https://x.com/ok'), web('ziar.test', '2026-10-05T08:00:00Z'), web('ziar.test', '2026-10-05T09:00:00Z', { sentiment: 'negative' }), web('blog.test', '2026-10-05T08:00:00Z')] })
      assert.equal(l.status, 'succeeded')
      assert.equal(l.rows_written, 4)
      const rows = builtRows(db)
      assert.equal(rows.length, 3)
      for (const r of rows) {
        assert.deepEqual([r.url, r.text, r.source_name, r.tenant_id, r.brand_id, r.collection_method], [null, null, 'web', T1, B1, 'api'])
        assert.match(String(r.native_id), /^s:[0-9a-f]{32}$/)
      }
      assert.equal(new Set(rows.map((r) => r.native_id)).size, 3)
      assert.deepEqual(rows.map((r) => r.sentiment).sort(), ['negative', 'neutral', 'neutral'])
      assert.deepEqual(rows.map((r) => r.author_name).sort(), ['blog.test', 'ziar.test', 'ziar.test'], 'autorul (site-ul) se păstrează (deciziile AI)')
      assert.ok(rows.every((r) => r.author_username === null && r.engagement === 0), 'username gol → NULL; interacțiunile 0 raportate rămân 0')
      assert.deepEqual(l.errors.map((e) => [e.code, e.dimension, e.message]), [['parser_note', MENTIONS_WITHOUT_LINK, '3 mențiuni scrise din web fără link de la sursă (3 și fără text); cheia e construită din rețea, autor și dată']])
      assert.ok(!JSON.stringify(l.errors).includes('ziar.test'))
    })

    test('aceeași rulare repetată nu dublează nimic', async () => {
      const { db } = setup()
      const data = { k1: [web('ziar.test', '2026-10-05T08:00:00Z'), web('blog.test', '2026-10-05T08:00:00Z')] }
      await listening(db, data)
      const first = builtRows(db).map((r) => r.native_id).sort()
      await listening(db, data)
      assert.deepEqual(builtRows(db).map((r) => r.native_id).sort(), first)
      assert.equal(builtRows(db).length, 2)
    })

    test('mențiuni identice (același site, același moment) rămân separate: numărul lor nu scade', async () => {
      const { db } = setup()
      const same = () => web('ziar.test', '2026-10-05T00:00:00Z')
      await listening(db, { k1: [same(), same(), same()] })
      assert.equal(builtRows(db).length, 3)
      // La rularea următoare vin doar două: cele două chei existente se regăsesc, nu apar altele.
      const before = new Set(builtRows(db).map((r) => r.native_id))
      await listening(db, { k1: [same(), same()] })
      assert.ok(builtRows(db).every((r) => before.has(r.native_id)))
    })

    test('aceeași mențiune găsită de două cuvinte urmărite se scrie o dată; pe fiecare identitate rămâne cea mai lungă listă', async () => {
      const { db } = setup()
      const a = () => web('ziar.test', '2026-10-05T08:00:00Z')
      const b = () => web('blog.test', '2026-10-05T10:00:00Z')
      const l = await listening(db, { k1: [a(), a(), b()], k2: [a(), b()] })
      assert.equal(builtRows(db).length, 3, 'două de la ziar (maximul dintre cuvinte), una de la blog')
      assert.match(l.errors.find((e) => e.dimension === MENTIONS_WITHOUT_LINK)!.message, /^3 mențiuni scrise din web/)
    })

    test('fără link, dar cu text: textul se păstrează și intră în identitate', async () => {
      const { db } = setup()
      const l = await listening(db, { k1: [web('ziar.test', '2026-10-05T08:00:00Z', { text: 'Primul text' }), web('ziar.test', '2026-10-05T08:00:00Z', { text: 'Al doilea text' }), web('ziar.test', '2026-10-05T08:00:00Z')] })
      assert.deepEqual(builtRows(db).map((r) => r.text).sort(), [null, 'Al doilea text', 'Primul text'].sort())
      assert.match(l.errors[0]!.message, /^3 mențiuni scrise din web fără link de la sursă \(1 și fără text\)/)
    })

    test('sentimentul revizuit de om pe o mențiune fără link nu se suprascrie la rularea următoare', async () => {
      const { db } = setup()
      await listening(db, { k1: [web('ziar.test', '2026-10-05T08:00:00Z')] })
      const row = builtRows(db)[0]!
      Object.assign(row, { sentiment: 'positive', sentiment_reviewed_by: 'u-om', sentiment_reviewed_at: '2026-10-06T10:00:00Z' })
      await listening(db, { k1: [web('ziar.test', '2026-10-05T08:00:00Z', { sentiment: 'negative' })] })
      assert.deepEqual([builtRows(db).length, builtRows(db)[0]!.sentiment, builtRows(db)[0]!.sentiment_reviewed_by], [1, 'positive', 'u-om'])
    })

    test('fără link și fără dată validă: rămâne sărită, nu primește o cheie', async () => {
      const { db } = setup()
      const l = await listening(db, { k1: [web('ziar.test', 'necunoscut')] })
      assert.equal(builtRows(db).length, 0)
      assert.match(l.errors.find((e) => e.dimension === MENTIONS_SKIPPED)!.message, /^1 mențiune sărită din web: fără URL și fără dată de publicare validă$/)
    })
  })

  test('fără mențiuni sărite nu apare nicio notă despre ele', async () => {
    const { db } = setup()
    const out = await collectPlanable({ db, fetch: routes().fetch, sleep: noSleep().sleep, now: () => NOW })
    assert.equal(out.find((o) => o.source === 'planable_listening')!.errors.filter((e) => e.dimension === MENTIONS_SKIPPED).length, 0)
  })

  test('sentimentul revizuit de om nu se suprascrie; un rând CSV cu aceeași cheie devine rând API', async () => {
    const reviewedId = mentionNativeId('https://x.com/a/1')
    const { db } = setup({
      tables: {
        mentions: [{ id: 1, tenant_id: T1, brand_id: B1, native_id: reviewedId, sentiment: 'neutral', sentiment_reviewed_by: 'u-om', sentiment_reviewed_at: '2026-10-06T10:00:00Z', collection_method: 'csv', import_batch_id: 'lot-1', row_number: 4 }],
        social_daily: [{ id: 2, tenant_id: T1, brand_id: B1, platform: 'instagram', account_id: 'pg-ig', date: '2026-10-06', followers: 1, collection_method: 'csv', import_batch_id: 'lot-1', row_number: 1 }],
      },
    })
    await collectPlanable({ db, fetch: routes().fetch, sleep: noSleep().sleep, now: () => NOW })
    const m = db.tables.mentions!.find((r) => r.native_id === reviewedId)!
    assert.equal(m.sentiment, 'neutral', 'corecția umană rămâne')
    assert.equal(m.collection_method, 'api')
    assert.equal(m.import_batch_id, null)
    const d = db.tables.social_daily!.find((r) => r.date === '2026-10-06')!
    assert.equal(d.followers, 5010)
    assert.equal(d.import_batch_id, null)
    assert.equal(d.row_number, null)
  })

  test('401 la /workspaces: tokenul se marchează invalid, ambele rulări eșuează', async () => {
    const { db, validations } = setup()
    const out = await collectPlanable({ db, fetch: routes({ '/api/v1/workspaces': json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, 401) }).fetch, sleep: noSleep().sleep, now: () => NOW })
    assert.deepEqual(out.map((o) => [o.source, o.status, o.errors[0]?.code]), [['planable_analytics', 'failed', 'access_denied'], ['planable_listening', 'failed', 'access_denied'], ['planable_listening_competitors', 'failed', 'access_denied'], ['planable_listening_topics', 'failed', 'access_denied'], ['planable_competitors', 'failed', 'access_denied']])
    assert.deepEqual(validations.map((v) => v.p_ok), [false])
  })

  test('workspace-ul brandului nu e accesibil tokenului: failed, fără să marcheze tokenul invalid', async () => {
    const { db, validations } = setup({ connections: [{ id: CONN, tenant_id: T1, brand_id: B1, provider: 'planable', external_account_id: 'ws-altul', status: 'active', credential_status: 'missing' }] })
    const out = await collectPlanable({ db, fetch: routes().fetch, sleep: noSleep().sleep, now: () => NOW })
    assert.equal(out[0]!.status, 'failed')
    assert.equal(out[0]!.errors[0]!.code, 'workspace_not_found')
    assert.deepEqual(validations.map((v) => v.p_ok), [true])
  })

  test('postare fără metrici (404): notă, nu eroare; metrici de pagină eșuate → parțial', async () => {
    const { db } = setup()
    const out = await collectPlanable({
      db,
      fetch: routes({ '/api/v1/posts/p1/metrics': { status: 404, body: '' }, '/api/v1/pages/pg-ig/metrics': json({ error: { code: 'INTERNAL' } }, 500) }).fetch,
      sleep: noSleep().sleep,
      now: () => NOW,
    })
    const a = out.find((o) => o.source === 'planable_analytics')!
    assert.equal(a.status, 'failed', 'fără niciun rând scris și cu erori → failed')
    assert.ok(a.errors.some((e) => e.code === 'parser_note' && /p1/.test(e.message)))
    assert.ok(a.errors.some((e) => e.code === 'server_error'))
  })

  test('pagină de tip nesuportat de Planable (400 „Page type not supported”): notă, nu eroare; rularea rămâne succeeded', async () => {
    const { db } = setup()
    const out = await collectPlanable({
      db,
      fetch: routes({ '/api/v1/pages/pg-ig/metrics': json({ error: { code: 'VALIDATION_ERROR', message: 'Page type not supported' } }, 400) }).fetch,
      sleep: noSleep().sleep,
      now: () => NOW,
    })
    const a = out.find((o) => o.source === 'planable_analytics')!
    assert.equal(a.status, 'succeeded')
    assert.ok(a.rows_written > 0, 'postările paginii se scriu în continuare')
    assert.ok(!a.errors.some((e) => e.code === 'bad_request'))
    assert.ok(a.errors.some((e) => e.code === 'parser_note' && /pg-ig.*nu oferă statistici pentru acest tip de pagină/.test(e.message)))
    assert.equal(db.tables.social_daily?.length ?? 0, 0, 'nicio zi inventată pentru pagină')
  })

  test('alt 400 la metricile paginii: rămâne eroare, rularea e partial', async () => {
    const { db } = setup()
    const out = await collectPlanable({
      db,
      fetch: routes({ '/api/v1/pages/pg-ig/metrics': json({ error: { code: 'VALIDATION_ERROR', message: 'startDate is invalid' } }, 400) }).fetch,
      sleep: noSleep().sleep,
      now: () => NOW,
    })
    const a = out.find((o) => o.source === 'planable_analytics')!
    assert.equal(a.status, 'partial')
    assert.ok(a.errors.some((e) => e.code === 'bad_request'))
  })

  test('fără cuvinte de tip brand în Listening: listening not_connected, fără sync_run', async () => {
    const { db } = setup()
    const out = await collectPlanable({ db, fetch: routes({ '/api/v1/keywords': json({ data: [] }) }).fetch, sleep: noSleep().sleep, now: () => NOW })
    const l = out.find((o) => o.source === 'planable_listening')!
    assert.equal(l.status, 'not_connected')
    assert.equal(db.tables.sync_runs!.filter((r) => r.source === 'planable_listening').length, 0)
  })

  test('izolare: tokenul unui client nu se folosește pentru brandul altui client', async () => {
    const { db } = setup({
      connections: [
        { id: CONN, tenant_id: T1, brand_id: B1, provider: 'planable', external_account_id: WS, status: 'active', credential_status: 'missing' },
        { id: CONN_T2, tenant_id: T2, brand_id: B2, provider: 'planable', external_account_id: WS, status: 'active', credential_status: 'missing' },
      ],
    })
    const out = await collectPlanable({ db, fetch: routes().fetch, sleep: noSleep().sleep, now: () => NOW })
    const t2 = out.filter((o) => o.tenant_id === T2)
    assert.ok(t2.every((o) => o.status === 'not_connected'))
    assert.ok(db.tables.social_daily!.every((r) => r.tenant_id === T1))
  })
})

describe('Planable: mențiunile competitorilor (deciziile Y)', () => {
  const kwByType = (url: URL) =>
    url.searchParams.get('type') === 'competitor'
      ? json({ data: [{ keywordId: 'c1', text: ' Prostamol ', type: 'competitor' }, { keywordId: 'c2', text: 'Alt competitor', type: 'competitor' }] })
      : json({ data: [{ keywordId: 'k1', text: 'Urinal', type: 'brand' }] })
  const web = (publishedAt: string, sentiment = 'neutral') => ({ platform: 'web', publishedAt, url: '', engagement: 1, sentiment, author: { name: 'Site', username: null } })

  test('cuvintele de tip „competitor” → competitor_mentions pe cuvânt și competitor_trackers, fără text și fără autor', async () => {
    const { db } = setup({ tables: { competitor_mentions: [], competitor_trackers: [] } })
    const out = await collectPlanable({
      db,
      fetch: routes({
        '/api/v1/keywords': kwByType,
        '/api/v1/keywords/c1/mentions': json({
          data: [mention('https://x.com/p/1'), mention('https://x.com/p/2', 'NEGATIVE'), web('2026-10-04T10:00:00Z'), web('2026-10-04T10:00:00Z'), { ...mention('ftp://x'), url: 'ftp://x' }],
          pagination: { nextCursor: null, total: 5 },
        }),
        '/api/v1/keywords/c2/mentions': json({ error: { code: 'INTERNAL', message: 'x' } }, 500),
      }).fetch,
      sleep: noSleep().sleep,
      now: () => NOW,
    })
    const c = out.find((o) => o.source === 'planable_listening_competitors')!
    assert.equal(c.status, 'partial', 'un cuvânt citit, unul cu eroare')
    const rows = db.tables.competitor_mentions!
    assert.equal(rows.length, 4, 'două cu link, două identice fără link (numerotate), cea cu ftp sărită')
    assert.ok(rows.every((r) => r.keyword_id === 'c1' && r.tenant_id === T1 && r.brand_id === B1 && r.source_id === CONN && r.sync_run_id === c.sync_run_id))
    assert.ok(rows.every((r) => !('text' in r) && !('author_is_owned' in r)), 'fără text și fără autor')
    // AF: textul pleacă doar în `language_text`, coloana de intrare golită de trigger înainte de scriere (FakeDb nu rulează triggerul).
    assert.equal(rows.find((r) => r.url === 'https://x.com/p/1')!.language_text, 'Mențiune https://x.com/p/1', 'textul merge doar spre stabilirea limbii')
    assert.ok(rows.filter((r) => r.url === null).every((r) => r.language_text === null), 'fără text (web), limba rămâne nedeterminată')
    assert.deepEqual(rows.filter((r) => r.url === null).map((r) => String(r.native_id).slice(0, 2)), ['s:', 's:'])
    assert.equal(new Set(rows.map((r) => r.native_id)).size, 4)
    assert.equal(rows.find((r) => r.url === 'https://x.com/p/2')!.sentiment, 'negative')
    assert.equal(rows.find((r) => r.url === 'https://x.com/p/1')!.native_id, mentionNativeId('https://x.com/p/1'), 'aceeași cheie ca la mențiunile brandului')
    assert.ok(c.errors.some((e) => e.dimension === MENTIONS_SKIPPED && /1 mențiune sărită din instagram/.test(e.message)))

    const t = db.tables.competitor_trackers!
    assert.deepEqual(t.map((r) => [r.external_id, r.label, r.covered_from, r.covered_to, r.complete, r.source]).sort(), [
      ['c1', 'Prostamol', '2026-09-03', '2026-10-07', true, 'planable_listening'],
      ['c2', 'Alt competitor', '2026-09-03', '2026-10-07', false, 'planable_listening'],
    ])
    assert.equal(db.tables.mentions!.length, 2, 'mențiunile brandului rămân doar ale cuvântului de tip „brand”')
    const run = db.tables.sync_runs!.find((r) => r.source === 'planable_listening_competitors')!
    assert.equal(run.period_start, '2026-09-03')
  })

  test('a doua rulare păstrează prima zi acoperită când ferestrele se suprapun', async () => {
    const { db } = setup({
      tables: {
        competitor_mentions: [],
        competitor_trackers: [{ tenant_id: T1, brand_id: B1, source: 'planable_listening', external_id: 'c1', covered_from: '2026-08-20', covered_to: '2026-09-30' }],
      },
    })
    await collectPlanable({
      db,
      fetch: routes({
        '/api/v1/keywords': (url) => (url.searchParams.get('type') === 'competitor' ? json({ data: [{ keywordId: 'c1', text: 'Prostamol', type: 'competitor' }] }) : json({ data: [] })),
        '/api/v1/keywords/c1/mentions': json({ data: [], pagination: { nextCursor: null, total: 0 } }),
      }).fetch,
      sleep: noSleep().sleep,
      now: () => NOW,
    })
    const t = db.tables.competitor_trackers!.find((r) => r.external_id === 'c1')!
    assert.deepEqual([t.covered_from, t.covered_to, t.complete], ['2026-08-20', '2026-10-07', true], 'zero mențiuni, dar cuvânt citit complet')
  })

  test('API-ul ignoră parametrul `type`: fiecare tip de cuvânt ajunge doar în tabelul lui (brand, competitor, topic)', async () => {
    const { db } = setup({ tables: { competitor_mentions: [], competitor_trackers: [], topic_mentions: [], listening_trackers: [] } })
    const all = json({ data: [{ keywordId: 'k1', text: 'Urinal', type: 'brand' }, { keywordId: 'c1', text: 'Prostamol', type: 'COMPETITOR' }, { keywordId: 't1', text: 'prostată', type: 'Topic' }] })
    const f = routes({
      '/api/v1/keywords': all,
      '/api/v1/keywords/c1/mentions': json({ data: [mention('https://x.com/c/1')], pagination: { nextCursor: null, total: 1 } }),
      '/api/v1/keywords/t1/mentions': json({ data: [mention('https://x.com/t/1', 'negative')], pagination: { nextCursor: null, total: 1 } }),
    })
    await collectPlanable({ db, fetch: f.fetch, sleep: noSleep().sleep, now: () => NOW })
    assert.deepEqual(db.tables.mentions!.map((m) => m.url).sort(), ['https://x.com/a/1', 'https://x.com/b/1'])
    assert.deepEqual(db.tables.competitor_mentions!.map((m) => [m.keyword_id, m.url]), [['c1', 'https://x.com/c/1']])
    assert.deepEqual(db.tables.topic_mentions!.map((m) => [m.keyword_id, m.url, m.sentiment, m.engagement]), [['t1', 'https://x.com/t/1', 'negative', 10]])
  })

  test('workspace fără cuvinte de tip „competitor”: not_connected, fără sync_run', async () => {
    const { db } = setup()
    const out = await collectPlanable({ db, fetch: routes().fetch, sleep: noSleep().sleep, now: () => NOW })
    const c = out.find((o) => o.source === 'planable_listening_competitors')!
    assert.equal(c.status, 'not_connected')
    assert.match(c.reason ?? '', /competitor/)
    assert.equal(db.tables.sync_runs!.filter((r) => r.source === 'planable_listening_competitors').length, 0)
  })

  test('topicuri (AI): mențiunile fără text și fără autor, limba trimisă doar spre trigger, topicul citit cu zilele acoperite', async () => {
    const { db } = setup({ tables: { topic_mentions: [], listening_trackers: [] } })
    const out = await collectPlanable({
      db,
      fetch: routes({
        '/api/v1/keywords': (url) => (url.searchParams.get('type') === 'topic' ? json({ data: [{ keywordId: 't1', text: ' dureri articulare ', type: 'topic' }] }) : json({ data: [{ keywordId: 'k1', text: 'Urinal', type: 'brand' }] })),
        '/api/v1/keywords/t1/mentions': json({ data: [mention('https://x.com/t/1'), { platform: 'web', publishedAt: '2026-10-05T08:00:00Z', engagement: 'mult', sentiment: 'neutral', url: '', text: '', author: { name: 'Ana Popescu', username: '' } }], pagination: { nextCursor: null, total: 2 } }),
      }).fetch,
      sleep: noSleep().sleep,
      now: () => NOW,
    })
    const t = out.find((o) => o.source === 'planable_listening_topics')!
    assert.equal(t.status, 'succeeded')
    assert.equal(t.rows_written, 3, 'două mențiuni și un topic citit')
    const rows = db.tables.topic_mentions!
    assert.deepEqual(rows.map((r) => [r.url, r.engagement]).sort(), [[null, null], ['https://x.com/t/1', 10]], 'interacțiuni într-o formă necunoscută → NULL, nu 0')
    assert.ok(rows.every((r) => !('text' in r) && !('author_name' in r)), 'fără text și fără autor')
    assert.ok(!JSON.stringify(rows).includes('Ana Popescu'))
    assert.deepEqual(rows.map((r) => r.language_text).sort(), ['Mențiune https://x.com/t/1', null], 'textul pleacă doar spre trigger (coloana se golește în baza de date)')
    const tr = db.tables.listening_trackers!.filter((r) => r.kind === 'topic')
    assert.deepEqual(tr.map((r) => [r.keyword_id, r.label, r.covered_from, r.covered_to, r.complete]), [['t1', 'dureri articulare', '2026-09-03', '2026-10-07', true]])
  })

  test('workspace fără topicuri: not_connected, fără sync_run', async () => {
    const { db } = setup()
    const out = await collectPlanable({ db, fetch: routes().fetch, sleep: noSleep().sleep, now: () => NOW })
    const t = out.find((o) => o.source === 'planable_listening_topics')!
    assert.equal(t.status, 'not_connected')
    assert.match(t.reason ?? '', /topic/)
    assert.equal(db.tables.sync_runs!.filter((r) => r.source === 'planable_listening_topics').length, 0)
  })

  test('acoperirea cuvintelor brandului (AI): citit complet → complete; o pagină eșuată → incomplet; nu intră în rows_written', async () => {
    const { db } = setup({ tables: { listening_trackers: [] } })
    const out = await collectPlanable({
      db,
      fetch: routes({
        '/api/v1/keywords': json({ data: [{ keywordId: 'k1', text: 'Urinal', type: 'brand' }, { keywordId: 'k2', text: 'Urinal Akut', type: 'brand' }] }),
        '/api/v1/keywords/k2/mentions': json({ message: 'eroare' }, 500),
      }).fetch,
      sleep: noSleep().sleep,
      now: () => NOW,
    })
    const l = out.find((o) => o.source === 'planable_listening')!
    assert.equal(l.rows_written, 2, 'doar mențiunile')
    const tr = db.tables.listening_trackers!.filter((r) => r.kind === 'brand').map((r) => [r.keyword_id, r.label, r.covered_from, r.covered_to, r.complete])
    assert.deepEqual(tr.sort(), [['k1', 'Urinal', '2026-09-03', '2026-10-07', true], ['k2', 'Urinal Akut', '2026-09-03', '2026-10-07', false]])
  })

  test('coveredFrom: continuitate, pauză, prima rulare', () => {
    assert.equal(coveredFrom(undefined, '2026-09-03'), '2026-09-03')
    assert.equal(coveredFrom({ covered_from: '2026-08-01', covered_to: '2026-09-02' }, '2026-09-03'), '2026-08-01', 'ferestre lipite')
    assert.equal(coveredFrom({ covered_from: '2026-08-01', covered_to: '2026-09-01' }, '2026-09-03'), '2026-09-03', 'o zi lipsă = pauză')
    assert.equal(coveredFrom({ covered_from: '2026-09-10', covered_to: '2026-10-01' }, '2026-09-03'), '2026-09-03', 'fereastra nouă începe mai devreme')
    assert.equal(coveredFrom({ covered_from: null, covered_to: '2026-10-01' }, '2026-09-03'), '2026-09-03')
  })
})

describe('Planable Competitors (deciziile Y)', () => {
  const tracked = json({ data: [
    { trackedCompetitorId: 't1', scrapedPageId: 'sp1', handle: 'Prostamol.RO', displayName: 'Prostamol', platform: 'instagram', profileImageUrl: null, syncStatus: 'complete', lastSyncedAt: '2026-10-07T03:00:00Z' },
    { trackedCompetitorId: 't2', scrapedPageId: null, handle: 'nou.profil', displayName: 'Nou', platform: 'instagram', profileImageUrl: null, syncStatus: 'running', lastSyncedAt: null },
  ] })
  const series = json({ data: [
    { id: 'pg-ig', isOwn: true, handle: 'urinal.ro', displayName: 'Urinal', platform: 'instagram', profileImageUrl: null, points: [{ date: '2026-10-07T00:00:00.000Z', followers: 5020, engagement: 70 }] },
    { id: 'sp1', isOwn: false, handle: 'prostamol.ro', displayName: 'Prostamol', platform: 'instagram', profileImageUrl: null, points: [
      { date: '2026-10-06T00:00:00.000Z', followers: 900, engagement: 10 }, { date: '2026-10-07T00:00:00.000Z', followers: 910, engagement: 12 }, { date: '2026-08-01T00:00:00.000Z', followers: 1, engagement: 1 },
    ] },
  ] })
  const comparison = (fail?: string) => (url: URL) => {
    const day = url.searchParams.get('endDate')!.slice(0, 10)
    if (fail && day === fail) return json({ error: { code: 'INTERNAL', message: 'x' } }, 500)
    const posts = day === '2026-10-06' ? 2 : 0
    return json({ data: [
      { id: 'pg-ig', isOwn: true, displayName: 'Urinal', handle: 'urinal.ro', platform: 'instagram', profileImageUrl: null, followers: 5020, posts: 1, totalEngagement: 40, avgEngagement: 40 },
      { id: 'sp1', isOwn: false, displayName: 'Prostamol', handle: 'prostamol.ro', platform: 'instagram', profileImageUrl: null, followers: 910, posts, totalEngagement: posts * 15, avgEngagement: posts ? 15 : null },
      { id: 'necunoscut', isOwn: false, displayName: 'X', handle: 'x', platform: 'instagram', profileImageUrl: null, followers: 1, posts: 1, totalEngagement: 1, avgEngagement: 1 },
    ] })
  }
  const run = async (o: { failDay?: string; tables?: Record<string, Array<Record<string, unknown>>> } = {}) => {
    const { db } = setup({ tables: { competitor_mentions: [], competitor_trackers: [], competitor_social_daily: [], ...o.tables } })
    const f = routes({
      '/api/v1/pages/pg-ig/competitors': tracked,
      '/api/v1/pages/pg-ig/competitors/metrics': series,
      '/api/v1/pages/pg-ig/competitors/comparison': comparison(o.failDay),
    })
    const out = await collectPlanable({ db, fetch: f.fetch, sleep: noSleep().sleep, now: () => NOW })
    return { db, f, out, c: out.find((x) => x.source === 'planable_competitors')! }
  }

  test('profilurile urmărite → competitor_social_daily pe profil și zi (urmăritori din serie, postări din comparația zilei), plus pagina proprie', async () => {
    const { db, f, c } = await run()
    assert.equal(c.status, 'succeeded')
    const rows = db.tables.competitor_social_daily!
    const sp1 = rows.filter((r) => r.profile_id === 'sp1').sort((a, b) => String(a.date).localeCompare(String(b.date)))
    assert.equal(sp1.length, 35, 'o zi pentru fiecare zi a ferestrei cu comparație')
    assert.deepEqual(sp1.filter((r) => String(r.date) >= '2026-10-06').map((r) => [r.date, r.followers, r.posts, r.engagement, r.is_own, r.handle, r.display_name]), [
      ['2026-10-06', 900, 2, 30, false, 'Prostamol.RO', 'Prostamol'],
      ['2026-10-07', 910, 0, 0, false, 'Prostamol.RO', 'Prostamol'],
    ])
    assert.equal(sp1[0]!.followers, null, 'zi fără punct în serie: urmăritorii rămân NULL, nu 0')
    assert.ok(!rows.some((r) => r.date === '2026-08-01'), 'punctele din afara ferestrei nu se scriu')
    assert.ok(!rows.some((r) => r.profile_id === 'necunoscut'), 'un profil care nu e în lista urmărită nu se scrie')
    const own = rows.find((r) => r.is_own && r.date === '2026-10-07')!
    assert.deepEqual([own.profile_id, own.followers, own.posts, own.engagement], ['pg-ig', 5020, 1, 40])
    assert.ok(rows.every((r) => r.tenant_id === T1 && r.brand_id === B1 && r.source_id === CONN && /^[0-9a-f]{64}$/.test(String(r.payload_hash))))
    const t = db.tables.competitor_trackers!.filter((r) => r.source === 'planable_competitors')
    assert.deepEqual(t.map((r) => [r.external_id, r.label, r.display_name, r.covered_from, r.covered_to, r.complete]), [['sp1', 'Prostamol.RO', 'Prostamol', '2026-09-03', '2026-10-07', true]])
    assert.ok(c.errors.some((e) => e.code === 'parser_note' && /nou\.profil/.test(e.message)), 'profilul încă nepreluat apare ca notă')
    const comps = f.calls.filter((x) => x.url.includes('/competitors/comparison'))
    assert.equal(comps.length, 35)
    const oct7 = new URL(comps.at(-1)!.url)
    assert.deepEqual([oct7.searchParams.get('startDate'), oct7.searchParams.get('endDate')], ['2026-10-06T21:00:00.000Z', '2026-10-07T20:59:59.999Z'], 'ziua în fusul workspace-ului')
  })

  test('o zi de comparație eșuată: rulare parțială, profilul marcat incomplet', async () => {
    const { db, c } = await run({ failDay: '2026-10-06' })
    assert.equal(c.status, 'partial')
    assert.equal(db.tables.competitor_trackers!.find((r) => r.external_id === 'sp1')!.complete, false)
  })

  test('fără profiluri urmărite: not_connected, fără sync_run; o pagină fără competitor analytics (400) nu e eroare', async () => {
    const { db } = setup()
    const out = await collectPlanable({ db, fetch: routes({ '/api/v1/pages/pg-ig/competitors': json({ error: { code: 'VALIDATION_ERROR', message: 'x' } }, 400) }).fetch, sleep: noSleep().sleep, now: () => NOW })
    const c = out.find((x) => x.source === 'planable_competitors')!
    assert.equal(c.status, 'not_connected')
    assert.equal(db.tables.sync_runs!.filter((r) => r.source === 'planable_competitors').length, 0)
  })

  test('403 (add-on-ul Analytics inactiv): rularea eșuează cu motivul, nu tace', async () => {
    const { db } = setup({ tables: { competitor_social_daily: [], competitor_trackers: [] } })
    const out = await collectPlanable({ db, fetch: routes({ '/api/v1/pages/pg-ig/competitors': json({ error: { code: 'FORBIDDEN', message: 'Analytics add-on inactive' } }, 403) }).fetch, sleep: noSleep().sleep, now: () => NOW })
    const c = out.find((x) => x.source === 'planable_competitors')!
    assert.equal(c.status, 'failed')
    assert.equal(c.errors[0]!.code, 'access_denied')
  })

  test('zonedDayBounds: ziua din fusul dat, inclusiv ziua de 25 de ore la trecerea la ora de iarnă', () => {
    assert.deepEqual(zonedDayBounds('2026-10-07', 'Europe/Bucharest'), { start: '2026-10-06T21:00:00.000Z', end: '2026-10-07T20:59:59.999Z' })
    assert.deepEqual(zonedDayBounds('2026-10-25', 'Europe/Bucharest'), { start: '2026-10-24T21:00:00.000Z', end: '2026-10-25T21:59:59.999Z' })
    assert.deepEqual(zonedDayBounds('2026-01-15', 'UTC'), { start: '2026-01-15T00:00:00.000Z', end: '2026-01-15T23:59:59.999Z' })
  })
})

describe('raportul de atribuire pe competitori (deciziile Y)', () => {
  const SET = '40000000-0000-0000-0000-000000000011'
  const tables = {
    brands: [{ id: B1, tenant_id: T1, name: 'Urinal' }],
    competitor_sets: [
      { id: '40000000-0000-0000-0000-000000000010', tenant_id: T1, brand_id: B1, version: 1, effective_from: '2026-09-01' },
      { id: SET, tenant_id: T1, brand_id: B1, version: 2, effective_from: '2026-10-01' },
      { id: '40000000-0000-0000-0000-000000000012', tenant_id: T1, brand_id: B1, version: 3, effective_from: '2026-12-01' },
    ],
    competitor_set_members: [
      { tenant_id: T1, brand_id: B1, competitor_set_id: SET, name: 'Uronova', sort_order: 1, listening_keywords: [], social_handles: [] },
      { tenant_id: T1, brand_id: B1, competitor_set_id: SET, name: 'Prostamol', sort_order: 0, listening_keywords: [], social_handles: [] },
    ],
    competitor_mentions: [], competitor_trackers: [], competitor_social_daily: [],
  }

  test('cuvintele: atribuit după nume, neatribuit și competitorul fără cuvânt, cu setul în vigoare azi', async () => {
    const { db } = setup({ tables })
    const out = await collectPlanable({
      db,
      fetch: routes({
        '/api/v1/keywords': (url) => (url.searchParams.get('type') === 'competitor'
          ? json({ data: [{ keywordId: 'c1', text: 'prostamol', type: 'competitor' }, { keywordId: 'c2', text: 'Alt brand', type: 'competitor' }] })
          : json({ data: [{ keywordId: 'k1', text: 'Urinal', type: 'brand' }] })),
        '/api/v1/keywords/c1/mentions': json({ data: [], pagination: { nextCursor: null, total: 0 } }),
        '/api/v1/keywords/c2/mentions': json({ data: [], pagination: { nextCursor: null, total: 0 } }),
      }).fetch,
      sleep: noSleep().sleep,
      now: () => NOW,
    })
    const notes = out.find((o) => o.source === 'planable_listening_competitors')!.errors.filter((e) => e.dimension === ATTRIBUTION).map((e) => e.message)
    assert.deepEqual(notes, [
      'Urinal, set v2: cuvântul „prostamol” → C1 Prostamol',
      'Urinal, set v2: cuvântul „Alt brand” nu corespunde niciunui competitor din set; nu apare în Competiție',
      'Urinal, set v2: C2 Uronova nu are niciun cuvânt urmărit; apare N/A',
    ])
  })

  test('profilurile: după numele afișat; fără set, nota spune că datele nu apar', async () => {
    const tracked = json({ data: [{ trackedCompetitorId: 't1', scrapedPageId: 'sp1', handle: 'prostamol.ro', displayName: 'Prostamol', platform: 'instagram', profileImageUrl: null, syncStatus: 'complete', lastSyncedAt: null }] })
    const empty = json({ data: [] })
    const f = routes({ '/api/v1/pages/pg-ig/competitors': tracked, '/api/v1/pages/pg-ig/competitors/metrics': empty, '/api/v1/pages/pg-ig/competitors/comparison': empty })
    const withSet = setup({ tables })
    const out = await collectPlanable({ db: withSet.db, fetch: f.fetch, sleep: noSleep().sleep, now: () => NOW })
    assert.deepEqual(out.find((o) => o.source === 'planable_competitors')!.errors.filter((e) => e.dimension === ATTRIBUTION).map((e) => e.message), [
      'Urinal, set v2: profilul „Prostamol (@prostamol.ro)” → C1 Prostamol',
      'Urinal, set v2: C2 Uronova nu are niciun profil urmărit; apare N/A',
    ])
    const noSet = setup({ tables: { brands: [{ id: B1, tenant_id: T1, name: 'Urinal' }], competitor_social_daily: [], competitor_trackers: [] } })
    const out2 = await collectPlanable({ db: noSet.db, fetch: routes({ '/api/v1/pages/pg-ig/competitors': tracked, '/api/v1/pages/pg-ig/competitors/metrics': empty, '/api/v1/pages/pg-ig/competitors/comparison': empty }).fetch, sleep: noSleep().sleep, now: () => NOW })
    assert.match(out2.find((o) => o.source === 'planable_competitors')!.errors.find((e) => e.dimension === ATTRIBUTION)!.message, /nu are un set de competitori în vigoare/)
  })

  test('regulile de potrivire sunt cele din SQL', () => {
    const m = [
      { label: 'C1', name: 'Minimarțieni', listening_keywords: [], social_handles: [] },
      { label: 'C2', name: 'Uronova', listening_keywords: ['uronova forte'], social_handles: ['uronova.ro'] },
    ]
    assert.deepEqual(keywordOwners(m, ' MINIMARȚIENI ').map((x) => x.label), ['C1'])
    assert.deepEqual(keywordOwners(m, 'Uronova').map((x) => x.label), [], 'cu listă proprie, numele singur nu mai e cuvântul lui')
    assert.deepEqual(profileOwners(m, 'minimartieni_ro', 'Minimartieni').map((x) => x.label), ['C1'], 'fără diacritice, spații și majuscule')
    assert.deepEqual(profileOwners(m, '@Uronova.RO', 'Altceva').map((x) => x.label), ['C2'])
    assert.deepEqual(profileOwners(m, 'uronova', 'Uronova').map((x) => x.label), [], 'cu handle-uri în set, numele nu mai ajunge')
  })
})
