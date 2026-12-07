// Conectorul SEOmonitor pe fixtures docs-derived (neconfirmate), cu API simulat și bază în memorie.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { collectSeomonitorConnection, dayWindows } from './collect-core.ts'
import { FIXTURE_FILES, seoFixture, type FixtureName } from './docs-fixtures.ts'
import { parseAioRank, parseRank, sanitizeContent, aiStatus, toNumber, enabledEngines } from './normalize.ts'
import { AI_DAILY_MAX_CALLS, AI_DAILY_REFRESH_DAYS, batches, contentHash, MAX_BATCH_BYTES, refreshAiDaily, upsertOriginals } from './write.ts'
import { AUTO_NOTE, autoMappings, currentMappings, resolveGroups, flattenGroups, type FlatGroup, type MappingRow } from './mapping.ts'
import { FakeDb, noSleep, type FakeResponse } from '../shared/test-helpers.ts'
import { DbError, type Row } from '../shared/supabase-rest.ts'
import type { TenantConnection } from '../shared/connections.ts'
import { CallBudget, type FetchLike } from '../shared/http-budget.ts'
import { SeomonitorClient } from './client.ts'

const T1 = '10000000-0000-0000-0000-000000000001'
const B1A = '20000000-0000-0000-0000-000000000011'
const B1B = '20000000-0000-0000-0000-000000000012'
const CONN = '50000000-0000-0000-0000-000000000010'
const TOKEN = 'seomonitor-raw-jwt-token'
const connection: TenantConnection = {
  id: CONN, tenant_id: T1, brand_id: null, provider: 'seomonitor', external_account_id: '20077', credential_status: 'valid',
}
// Marți 6 oct 2026, 04:00 UTC → ultima zi = 5 oct (Europe/Bucharest), fereastra 1 sep – 5 oct.
const now = () => new Date('2026-10-06T04:00:00Z')

const mapping = (over: Partial<MappingRow>): MappingRow => ({
  id: crypto.randomUUID(), tenant_id: T1, source_id: CONN, campaign_id: '102933', group_id: '0', version: 1,
  effective_from: '2026-09-01', mapping_kind: 'brand', brand_id: B1A, brand_type: 'nonbranded', is_primary_visibility: false, ...over,
})

function defaultMappings(): MappingRow[] {
  return [
    mapping({ group_id: '6001', is_primary_visibility: true }),
    mapping({ group_id: '5002', brand_type: 'branded' }),
    mapping({ group_id: '5001', mapping_kind: 'excluded', brand_id: null, brand_type: null }),
    mapping({ group_id: '7001', mapping_kind: 'multi_brand', brand_id: null, brand_type: null }),
    // 8001 rămâne nemapat → coadă.
  ]
}

function makeDb(mappings = defaultMappings(), callsToday = 0) {
  const db = new FakeDb({
    seomonitor_group_mappings: mappings,
    provider_api_calls: callsToday ? [{ source_connection_id: CONN, call_date_utc: '2026-10-06', calls: callsToday, tenant_id: T1 }] : [],
  })
  db.rpcs.get_source_token = () => TOKEN
  db.rpcs.record_source_validation = (args) => (args.p_ok ? 'valid' : 'invalid')
  db.rpcs.refresh_ai_daily = () => ({ refreshed: 0, remaining: 0 })
  return db
}

type Override = (url: URL, call: number) => FakeResponse | undefined
const PATH_TO_FIXTURE: Record<string, FixtureName> = {
  '/v3/dashboard/v3.0/campaigns/tracked': 'campaigns-tracked',
  '/v3/rank-tracker/v3.0/groups': 'groups',
  '/v3/rank-tracker/v3.0/keywords': 'keywords',
  '/v3/rank-tracker/v3.0/keywords/daily-ranks': 'daily-ranks',
  '/v3/rank-tracker/v3.0/groups/daily-visibility': 'groups-daily-visibility',
  '/v3/rank-tracker/v3.0/keywords/ais': 'keywords-ais',
  '/v3/rank-tracker/v3.0/keywords/daily-ranks/ais': 'keywords-daily-ranks-ais',
  '/v3/rank-tracker/v3.0/keywords/competition/ais': 'keywords-competition-ais',
  '/v3/rank-tracker/v3.0/groups/daily-visibility/ais-mentions': 'groups-daily-visibility-ais-mentions',
  '/v3/rank-tracker/v3.0/groups/daily-visibility/ais-citations': 'groups-daily-visibility-ais-citations',
  '/v3/rank-tracker/v3.0/ais/stats': 'ais-stats',
  '/v3/rank-tracker/v3.0/keywords/aio': 'keywords-aio',
}

function fakeApi(override?: Override) {
  const calls: URL[] = []
  const headers: Array<Record<string, string>> = []
  const fetch: FetchLike = async (input, init) => {
    const url = new URL(input)
    calls.push(url)
    headers.push((init?.headers ?? {}) as Record<string, string>)
    const custom = override?.(url, calls.length)
    const respond = (r: FakeResponse) => {
      if (r instanceof Error) throw r
      return new Response(r.body ?? '', { status: r.status, headers: r.headers })
    }
    if (custom) return respond(custom)
    let name = PATH_TO_FIXTURE[url.pathname]
    if (!name) return respond({ status: 404, body: '{"error":{"message":"Data not found"}}' })
    if (name === 'keywords' && url.searchParams.get('group_id') === '-1') name = 'keywords-branded'
    if (name === 'daily-ranks' && url.searchParams.get('get_archive') === 'true') name = 'daily-ranks-archive'
    // Paginare: doar prima pagină are date.
    if (Number(url.searchParams.get('offset') ?? 0) > 0) return respond({ status: 200, body: '[]' })
    return respond({ status: 200, body: JSON.stringify(seoFixture(name).payload) })
  }
  return { fetch, calls, headers }
}

async function run(db: FakeDb, api = fakeApi(), extra: { dailyQuota?: number; minBudgetToStart?: number } = {}) {
  const s = noSleep()
  const outcome = await collectSeomonitorConnection({ db, fetch: api.fetch, sleep: s.sleep, now, random: () => 0.5, ...extra }, connection)
  return { outcome, api, sleeps: s.delays }
}

const rows = (db: FakeDb, table: string) => db.tables[table] ?? []
const runOf = (db: FakeDb, brand = B1A) => rows(db, 'sync_runs').filter((r) => r.brand_id === brand)

describe('fixtures docs-derived', () => {
  for (const name of FIXTURE_FILES) {
    test(`${name}: marcat „derivat din documentație, neconfirmat" și cu sursă`, () => {
      const f = seoFixture(name)
      assert.equal(f.header, 'derivat din documentație, neconfirmat')
      assert.match(f.source, /^https:\/\/api-docs\.seomonitor\.com\/api-\d+\.md/)
    })
  }
})

describe('conectorul SEOmonitor pe fixtures docs-derived', () => {
  test('rulare completă: autentificare brută (fără Bearer), doar GET, sync_run succeeded cu acoperire', async () => {
    const db = makeDb()
    const { outcome, api } = await run(db)
    assert.equal(outcome.access, 'ok')
    assert.ok(api.headers.every((h) => h.Authorization === TOKEN), 'Authorization = tokenul brut')
    assert.ok(api.calls.every((u) => u.origin === 'https://apigw.seomonitor.com'))
    const [r] = outcome.runs
    assert.equal(r!.brand_id, B1A)
    assert.equal(r!.status, 'succeeded', JSON.stringify(r!.errors))
    assert.equal(runOf(db)[0]!.period_start, '2026-09-01')
    assert.equal(runOf(db)[0]!.period_end, '2026-10-05')
    const coverage = runOf(db)[0]!.coverage as Record<string, { covered_days: number; expected_days: number }>
    assert.equal(coverage.ranks!.expected_days, 35)
    assert.equal(coverage.ranks!.covered_days, 2)
    assert.equal(rows(db, 'provider_api_calls').find((c) => c.purpose === 'collect')!.calls, outcome.calls)
  })

  test('paginarea trece de prima pagină: 1.000 + 3 keywords, offset avansat cu limit', async () => {
    const big = Array.from({ length: 1000 }, (_, i) => ({ keyword_id: 20000 + i, keyword: `kw ${i}`, groups: '6001' }))
    const tail = Array.from({ length: 3 }, (_, i) => ({ keyword_id: 30000 + i, keyword: `tail ${i}`, groups: '6001' }))
    const api = fakeApi((url) => {
      if (url.pathname.endsWith('/rank-tracker/v3.0/keywords') && url.searchParams.get('group_id') === '6001') {
        const offset = Number(url.searchParams.get('offset'))
        return { status: 200, body: JSON.stringify(offset === 0 ? big : offset === 1000 ? tail : []) }
      }
      return undefined
    })
    const db = makeDb([mapping({ group_id: '6001', is_primary_visibility: true })])
    await run(db, api)
    const kwCalls = api.calls.filter((u) => u.pathname.endsWith('/keywords') && u.searchParams.get('group_id') === '6001')
    assert.deepEqual(kwCalls.map((u) => u.searchParams.get('offset')), ['0', '1000'])
    assert.ok(kwCalls.every((u) => u.searchParams.get('limit') === '1000'))
    assert.equal(rows(db, 'keywords').filter((k) => k.status === 'active').length, 1003)
    // AI Overview: pagini de 20 (1.000 și 100 cu conținut complet → 422 pe date reale), până la o pagină goală (documentat).
    const aio = api.calls.filter((u) => u.pathname.endsWith('/keywords/aio'))
    // Ferestre de 7 zile care acoperă exact 1 sep – 5 oct; fiecare fereastră: offset 0, apoi 20 (pagină goală).
    const windows = [...new Set(aio.map((u) => `${u.searchParams.get('start_date')}..${u.searchParams.get('end_date')}`))]
    assert.deepEqual(windows, ['2026-09-01..2026-09-07', '2026-09-08..2026-09-14', '2026-09-15..2026-09-21', '2026-09-22..2026-09-28', '2026-09-29..2026-10-05'])
    for (const w of windows) assert.deepEqual(aio.filter((u) => `${u.searchParams.get('start_date')}..${u.searchParams.get('end_date')}` === w).map((u) => u.searchParams.get('offset')), ['0', '20'], w)
    assert.ok(aio.every((u) => u.searchParams.get('limit') === '20'))
    // Fără HTML-ul snapshot-ului la AIO (422 „Request too large” pe date reale); AI Search îl cere în continuare.
    assert.ok(aio.every((u) => !u.searchParams.has('include_raw_content')))
    assert.ok(api.calls.filter((u) => u.pathname.endsWith('/keywords/ais')).every((u) => u.searchParams.get('include_raw_content') === 'true'))
  })

  test('rulare dublă: nimic dublat, aceleași valori', async () => {
    const db = makeDb()
    await run(db)
    const tables = ['keywords', 'keyword_groups', 'rank_observations', 'seomonitor_group_visibility_daily', 'ai_answers',
      'ai_answer_originals', 'ai_citations', 'ai_brand_observations', 'seomonitor_ai_visibility_daily', 'seomonitor_ai_engine_stats',
      'seomonitor_mapping_queue']
    const snap = () => Object.fromEntries(tables.map((t) => [t, rows(db, t).map((r) => {
      const { id: _id, sync_run_id: _s, collected_at: _c, last_seen_at: _l, archived_detected_at: _a, answer_id: _x, ...rest } = r
      return JSON.stringify(rest)
    }).sort()]))
    const first = snap()
    await run(db)
    assert.deepEqual(snap(), first)
    assert.equal(runOf(db).length, 2)
  })

  test('pagină goală: zero rânduri pentru ruta respectivă, run-ul nu e marcat eșuat', async () => {
    const api = fakeApi((url) => (url.pathname.endsWith('/keywords/ais') ? { status: 200, body: '[]' } : undefined))
    const db = makeDb()
    const { outcome } = await run(db, api)
    assert.equal(rows(db, 'ai_answers').filter((a) => a.surface === 'ai_search').length, 0)
    assert.ok(rows(db, 'ai_answers').some((a) => a.surface === 'ai_overview'))
    assert.equal(outcome.runs[0]!.status, 'succeeded')
  })

  test('token expirat (401): un singur apel, fără retry, token marcat invalid, toate run-urile failed', async () => {
    const api = fakeApi(() => ({ status: 401, body: '{"error":{"message":"Invalid authentication"}}' }))
    const db = makeDb()
    const validations: unknown[] = []
    db.rpcs.record_source_validation = (args) => { validations.push(args); return 'invalid' }
    const { outcome, sleeps } = await run(db, api)
    assert.equal(api.calls.length, 1)
    assert.equal(outcome.access, 'denied')
    assert.deepEqual(outcome.runs.map((r) => r.status), ['failed'])
    assert.equal((outcome.runs[0]!.errors[0] as { code: string }).code, 'access_denied')
    assert.deepEqual(validations, [{ p_connection_id: CONN, p_ok: false, p_error: 'HTTP 401' }])
    assert.ok(!sleeps.some((d) => d >= 60_000), 'fără retry')
    assert.doesNotMatch(JSON.stringify(db.tables), new RegExp(TOKEN))
  })

  test('403 la mijlocul rulării: oprire imediată, fără retry, run failed', async () => {
    const api = fakeApi((url) => (url.pathname.endsWith('/keywords/daily-ranks') ? { status: 403 } : undefined))
    const db = makeDb()
    const { outcome } = await run(db, api)
    assert.equal(api.calls.filter((u) => u.pathname.endsWith('/keywords/daily-ranks')).length, 1)
    assert.equal(outcome.runs[0]!.status, 'failed')
  })

  test('zero vs null: visibility 0 rămâne 0, lipsa rămâne NULL; search_volume 0 = 0', async () => {
    const db = makeDb()
    await run(db)
    const vis = (date: string, device: string) =>
      rows(db, 'seomonitor_group_visibility_daily').find((r) => r.date === date && r.device === device && r.group_id === '6001')!
    assert.equal(vis('2026-10-06', 'desktop').visibility, 0)
    assert.equal(vis('2026-10-06', 'mobile').visibility, null)
    assert.equal(vis('2026-10-05', 'desktop').visibility, 0.53)
    const ai = (metric: string, date: string) => rows(db, 'seomonitor_ai_visibility_daily').find((r) => r.metric === metric && r.date === date)!
    assert.equal(ai('brand_mentions', '2026-10-06').value, 0)
    assert.equal(ai('site_citations', '2026-10-06').value, null)
    assert.equal(rows(db, 'keywords').find((k) => k.keyword_id === '1002')!.search_volume, 0)
  })

  test('rank absent: NULL, nu 100; valoarea originală păstrată', async () => {
    const db = makeDb()
    await run(db)
    const rank = (kw: string, device: string, date: string) =>
      rows(db, 'rank_observations').find((r) => r.keyword_id === kw && r.device === device && r.date === date)!
    assert.deepEqual([rank('1002', 'mobile', '2026-10-05').rank, rank('1002', 'mobile', '2026-10-05').rank_status], [null, 'not_ranked'])
    assert.deepEqual([rank('1002', 'mobile', '2026-10-06').rank, rank('1002', 'mobile', '2026-10-06').rank_status], [null, 'not_ranked'])
    const limit = rank('1003', 'desktop', '2026-10-05')
    assert.deepEqual([limit.rank, limit.rank_status, limit.rank_original], [null, 'at_tracking_limit', '100'])
    assert.equal(rank('1001', 'desktop', '2026-10-06').rank, 3)
    assert.ok(!rows(db, 'rank_observations').some((r) => r.rank === 100))
    const aioMobile = rows(db, 'ai_answers').find((a) => a.surface === 'ai_overview' && a.device === 'mobile')!
    assert.deepEqual([aioMobile.rank, aioMobile.rank_original], [null, '100'])
  })

  test('keyword arhivat, rank absent și grup: stări distincte', async () => {
    const db = makeDb()
    await run(db)
    const archived = rows(db, 'keywords').find((k) => k.keyword_id === '1009')!
    assert.equal(archived.status, 'archived')
    assert.ok(archived.archived_detected_at)
    assert.ok(rows(db, 'rank_observations').filter((r) => r.keyword_id === '1009').every((r) => r.keyword_status === 'archived' && r.rank !== null))
    const unranked = rows(db, 'keywords').find((k) => k.keyword_id === '1003')!
    assert.equal(unranked.status, 'active', 'rank absent nu înseamnă arhivat')
    assert.deepEqual(rows(db, 'keywords').find((k) => k.keyword_id === '1002')!.group_ids, ['6001', '7001'])
    assert.ok(rows(db, 'rank_observations').every((r) => r.mapping_version === 1 && ['6001', '5002'].includes(String(r.attributed_group_id))))
  })

  test('brand / non-brand: keywords din Brand folder (group_id = -1) marcate is_branded; tipul grupului din mapare', async () => {
    const db = makeDb()
    const { api } = await run(db)
    assert.ok(api.calls.some((u) => u.searchParams.get('group_id') === '-1'))
    assert.equal(rows(db, 'keywords').find((k) => k.keyword_id === '1001')!.is_branded, true)
    assert.equal(rows(db, 'keywords').find((k) => k.keyword_id === '1003')!.is_branded, false)
    const types = Object.fromEntries(rows(db, 'keyword_groups').map((g) => [g.group_id, g.brand_type]))
    assert.deepEqual(types, { '6001': 'nonbranded', '5002': 'branded' })
  })

  test('grup nemapat și multi-brand: în coadă, nimic atribuit vreunui brand', async () => {
    const db = makeDb()
    const { outcome } = await run(db)
    const queue = rows(db, 'seomonitor_mapping_queue').map((q) => `${q.group_id}:${q.reason}`).sort()
    assert.deepEqual(queue, ['7001:multi_brand', '8001:unmapped'])
    assert.equal(outcome.queue.length, 2)
    for (const t of ['rank_observations', 'ai_answers', 'seomonitor_group_visibility_daily', 'keyword_groups']) {
      assert.ok(!rows(db, t).some((r) => ['7001', '8001'].includes(String(r.attributed_group_id ?? r.group_id))), t)
    }
    assert.ok(!rows(db, 'sync_runs').some((r) => r.brand_id === B1B), 'niciun brand implicit')
  })

  test('grup mapat dispărut din SEOmonitor: coadă + run partial (niciodată succeeded)', async () => {
    const db = makeDb([...defaultMappings(), mapping({ group_id: '9999' })])
    const { outcome } = await run(db)
    assert.ok(rows(db, 'seomonitor_mapping_queue').some((q) => q.group_id === '9999' && q.reason === 'mapped_group_missing'))
    assert.equal(outcome.runs[0]!.status, 'partial')
  })

  test('maparea versionată: versiunea curentă la data rulării; o versiune viitoare nu se aplică încă', () => {
    const rowsM = [
      mapping({ group_id: '6001', version: 1, brand_id: B1A }),
      mapping({ group_id: '6001', version: 2, brand_id: B1B, effective_from: '2026-10-01' }),
      mapping({ group_id: '6001', version: 3, mapping_kind: 'multi_brand', brand_id: null, brand_type: null, effective_from: '2026-12-01' }),
    ]
    const current = currentMappings(rowsM, '2026-10-05')
    assert.equal(current.get('102933|6001')!.version, 2)
    const resolved = resolveGroups(flattenGroups('102933', [{ group_id: 6001, name: 'x', type: 'group' }]), current)
    assert.deepEqual([...resolved.byBrand.keys()], [B1B])
  })

  test('cele trei stări AI: technical_error, brand_absent, brand_present; refusal nu se atribuie automat', async () => {
    const db = makeDb()
    await run(db)
    const search = Object.fromEntries(rows(db, 'ai_answers').filter((a) => a.surface === 'ai_search').map((a) => [a.keyword_id, a.status]))
    assert.deepEqual(search, { '1001': 'brand_present', '1002': 'brand_absent', '1003': 'technical_error' })
    assert.ok(!rows(db, 'ai_answers').some((a) => a.status === 'refusal'))
    assert.equal(rows(db, 'ai_answers').find((a) => a.keyword_id === '1002' && a.surface === 'ai_search')!.rank, null)
    assert.equal(aiStatus(undefined), 'technical_error')
    assert.equal(aiStatus(false), 'brand_absent')
    const competitors = rows(db, 'ai_brand_observations').filter((o) => !o.is_own_brand)
    assert.deepEqual(competitors.map((c) => [c.observed_domain, c.status]).sort(), [['altcompetitor.test', 'brand_absent'], ['competitor.test', 'brand_present']])
  })

  // Decizia AW: ruta concurenților nu dă dată per observație. Prezențele lor se datează după măsurarea brandului, nu după
  // `end_date`; altfel brandul și concurenții cad în zile diferite, iar share of voice pe zi iese 0% sau 100%.
  describe('prezențele concurenților primesc ziua în care a fost măsurat brandul', () => {
    const RANKS = '/v3/rank-tracker/v3.0/keywords/daily-ranks/ais'
    const COMPETITION = '/v3/rank-tracker/v3.0/keywords/competition/ais'
    const first = (url: URL) => Number(url.searchParams.get('offset') ?? 0) === 0
    const rank = (date: string, present = true) => ({ date, rank: present ? 3 : null, any_brand_present: true, my_brand_present: present, sentiment_of_my_brand: null })
    const competitor = (domain: string, present = true) => ({ domain, rank: null, rank_trend: null, any_brand_present: true, competitor_brand_present: present })
    const api = (ranks: unknown, competition: unknown) =>
      fakeApi((url) => {
        if (url.pathname === RANKS) return { status: 200, body: JSON.stringify(first(url) ? ranks : []) }
        if (url.pathname === COMPETITION) return { status: 200, body: JSON.stringify(first(url) ? competition : []) }
        return undefined
      })
    const competitorRows = (db: FakeDb) => rows(db, 'ai_brand_observations').filter((o) => !o.is_own_brand && o.engine === 'openai')

    test('ultima măsurare a brandului pe același cuvânt-cheie, nu sfârșitul intervalului cerut', async () => {
      const db = makeDb()
      // Colectarea cere 1 sep – 5 oct; brandul a fost măsurat ultima dată pe 29 sep (măsurarea din 6 oct vine săptămâna viitoare).
      await run(db, api(
        [{ keyword_id: '1001', keyword: 'brand1a pret', ranking_data: [rank('2026-09-22'), rank('2026-09-29')] }],
        [{ keyword_id: 1001, keyword: 'brand1a pret', competitors: [competitor('competitor.test'), competitor('altcompetitor.test', false)] }],
      ))
      assert.equal(runOf(db)[0]!.period_end, '2026-10-05')
      assert.deepEqual(competitorRows(db).map((c) => [c.observed_domain, c.crawl_at, c.window_days]).sort(), [['altcompetitor.test', '2026-09-29', 35], ['competitor.test', '2026-09-29', 35]])
      // Brandul și concurenții stau în aceeași zi: un raport pe zi între ei are ambele părți.
      const own = rows(db, 'ai_brand_observations').filter((o) => o.is_own_brand && o.engine === 'openai').map((o) => o.crawl_at)
      assert.ok(own.includes('2026-09-29'))
    })

    test('cuvânt-cheie fără rang al brandului: ultima măsurare a brandului pe același motor', async () => {
      const db = makeDb()
      await run(db, api(
        [{ keyword_id: '1001', keyword: 'brand1a pret', ranking_data: [rank('2026-09-29')] }, { keyword_id: '1002', keyword: 'altceva', ranking_data: [rank('2026-09-28', false)] }],
        [{ keyword_id: 1001, keyword: 'brand1a pret', competitors: [competitor('competitor.test')] }, { keyword_id: 1003, keyword: 'fara rang', competitors: [competitor('competitor.test')] }],
      ))
      assert.deepEqual(competitorRows(db).map((c) => [c.keyword_id, c.crawl_at]).sort(), [['1001', '2026-09-29'], ['1003', '2026-09-29']])
    })

    test('a doua colectare, cu aceeași măsurare a brandului, actualizează aceleași rânduri (nu adaugă o zi nouă)', async () => {
      const db = makeDb()
      const ranks = [{ keyword_id: '1001', keyword: 'brand1a pret', ranking_data: [rank('2026-09-29')] }]
      await run(db, api(ranks, [{ keyword_id: 1001, keyword: 'brand1a pret', competitors: [competitor('competitor.test', false)] }]))
      await run(db, api(ranks, [{ keyword_id: 1001, keyword: 'brand1a pret', competitors: [competitor('competitor.test', true)] }]))
      assert.deepEqual(competitorRows(db).map((c) => [c.crawl_at, c.status]), [['2026-09-29', 'brand_present']])
    })

    test('brandul fără nicio măsurare pe motor: prezențele nu se salvează, iar rularea o spune (nu le punem într-o zi inventată)', async () => {
      const db = makeDb()
      const { outcome } = await run(db, api([], [{ keyword_id: 1001, keyword: 'brand1a pret', competitors: [competitor('competitor.test')] }]))
      assert.deepEqual(competitorRows(db), [])
      const errors = outcome.runs[0]!.errors
      // O eroare pe fiecare grup al brandului colectat pe acest motor.
      assert.deepEqual([...new Set(errors.filter((e) => e.code === 'ai_competition_undated').map((e) => e.dimension))], ['keywords/competition/ais:openai'])
      assert.notEqual(outcome.runs[0]!.status, 'succeeded')
    })
  })

  test('doar motoarele AI activate (gemini dezactivat nu e apelat); ai_search_llm cu valori documentate', async () => {
    const db = makeDb()
    const { api } = await run(db)
    const llms = new Set(api.calls.map((u) => u.searchParams.get('ai_search_llm') ?? u.searchParams.get('gpt_provider')).filter(Boolean))
    assert.deepEqual([...llms], ['openai'])
  })

  test('o platformă AI activată la furnizor, dar necunoscută schemei, e sărită și numită; restul se colectează (și AI Overviews)', async () => {
    const db = makeDb()
    const stats = seoFixture('ais-stats').payload as { engines: Array<Record<string, unknown>> }
    const api = fakeApi((url) => {
      if (url.pathname !== '/v3/rank-tracker/v3.0/ais/stats') return undefined
      return { status: 200, body: JSON.stringify({ ...stats, engines: [...stats.engines, { engine: 'perplexity', enabled: true }, { engine: 'platforma_noua', enabled: true }] }) }
    })
    const { outcome } = await run(db, api)
    const llms = new Set(api.calls.map((u) => u.searchParams.get('ai_search_llm') ?? u.searchParams.get('gpt_provider')).filter(Boolean))
    assert.deepEqual([...llms].sort(), ['openai', 'perplexity'])
    const errors = runOf(db).flatMap((r) => r.errors as Array<{ code: string; dimension?: string }>)
    assert.deepEqual([...new Set(errors.filter((e) => e.code === 'ai_engine_unsupported').map((e) => e.dimension))], ['ais/stats:platforma_noua'])
    assert.equal(errors.some((e) => e.code === 'exception'), false)
    assert.equal(outcome.runs.some((r) => r.status === 'failed'), false)
    assert.equal(outcome.runs.every((r) => r.status === 'partial'), true)
    const engines = new Set(rows(db, 'ai_answers').map((r) => r.engine))
    assert.equal(engines.has('platforma_noua'), false)
    assert.equal(engines.has('openai'), true)
    assert.equal(engines.has('google_ai_overview'), true)
  })

  test('conținut AI sanitizat; originalul (cu HTML) separat, doar pentru audit', async () => {
    const db = makeDb()
    await run(db)
    const answer = rows(db, 'ai_answers').find((a) => a.keyword_id === '1001' && a.surface === 'ai_search')!
    assert.doesNotMatch(String(answer.content), /<script|alert/)
    assert.match(String(answer.content), /Brand1A este o opțiune \*\*populară\*\*/)
    const original = rows(db, 'ai_answer_originals').find((o) => o.answer_id === answer.id)!
    assert.match(String(original.raw_content), /<script>/)
    assert.equal(rows(db, 'ai_citations').find((c) => c.url === 'https://www.brand1a.test/produs' && c.engine === 'openai')!.is_own_domain, true)
  })

  test('buget: sub minim nu pornește; epuizat la mijloc → partial, niciodată succeeded', async () => {
    const refused = makeDb(defaultMappings(), 9990)
    const r1 = await run(refused, fakeApi(), { dailyQuota: 10_000, minBudgetToStart: 50 })
    assert.equal(r1.api.calls.length, 0)
    assert.equal(r1.outcome.runs[0]!.status, 'failed')

    const db = makeDb(defaultMappings(), 9980)
    const r2 = await run(db, fakeApi(), { dailyQuota: 10_000, minBudgetToStart: 10 })
    assert.equal(r2.api.calls.length, 20, 'exact bugetul rămas')
    assert.equal(r2.outcome.runs[0]!.status, 'partial')
    assert.ok(r2.outcome.runs[0]!.errors.some((e) => e.code === 'budget_exhausted'))
  })

  test('retry 5xx: 1 minut (cu jitter), fără retry pe 401/403; limita de 10 cereri/secundă respectată', async () => {
    let failed = false
    const api = fakeApi((url) => {
      if (url.pathname.endsWith('/groups') && !failed) { failed = true; return { status: 503 } }
      return undefined
    })
    const db = makeDb()
    const { sleeps, outcome } = await run(db, api)
    assert.ok(sleeps.includes(60_000), `așteptare de 1 minut: ${sleeps.filter((d) => d > 1000)}`)
    assert.ok(sleeps.filter((d) => d < 1000).every((d) => d >= 100), 'pauză între cereri')
    assert.equal(outcome.runs[0]!.status, 'succeeded')
  })

  test('mapare din alt tenant întoarsă de bază: rularea se oprește (verificare explicită)', async () => {
    const db = makeDb([mapping({ group_id: '6001', tenant_id: '10000000-0000-0000-0000-000000000002' })])
    const select = db.select.bind(db)
    db.select = async <T extends Record<string, unknown>>(table: string, query: string) =>
      (table === 'seomonitor_group_mappings' ? (db.tables[table] as T[]) : select<T>(table, query))
    await assert.rejects(collectSeomonitorConnection({ db, fetch: fakeApi().fetch, sleep: noSleep().sleep, now }, connection), /alt tenant/)
  })
})

describe('maparea automată (D-19)', () => {
  const g = (campaign_id: string, group_id: string, name: string, type = 'group'): FlatGroup => ({ campaign_id, group_id, name, type, parent_group_id: null })
  const base = {
    sites: [{ id: 'b1', domain: 'brand1a.test' }],
    campaigns: [{ id: '102933', domain: 'brand1a.test' }, { id: '200', domain: 'altul.test' }],
    discovered: [g('102933', '9001', 'All keywords'), g('102933', '5001', 'Brand', 'folder'), g('200', '9100', 'All keywords')],
    existing: [] as MappingRow[],
    effectiveFrom: '2026-10-05',
  }

  test('site nemapat: „All keywords” din campania cu același domeniu, principal, brand_type null', () => {
    assert.deepEqual(autoMappings(base).rows, [{ campaign_id: '102933', group_id: '9001', version: 1, effective_from: '2026-10-05', mapping_kind: 'brand', brand_id: 'b1', brand_type: null, is_primary_visibility: true, note: AUTO_NOTE }])
  })

  test('orice mapare a site-ului (și o excludere manuală, în istoric) oprește regula: alegerea din aplicație nu se suprascrie', () => {
    assert.equal(autoMappings({ ...base, existing: [mapping({ campaign_id: '102933', group_id: '6001', brand_id: 'b1' })] }).rows.length, 0)
    // Grupul deja mapat (aici exclus) nu se remapează, chiar dacă site-ul nu are alt rând.
    const excluded = mapping({ campaign_id: '102933', group_id: '9001', mapping_kind: 'excluded', brand_id: null, brand_type: null })
    assert.equal(autoMappings({ ...base, existing: [excluded] }).rows.length, 0)
  })

  test('două campanii cu același domeniu sau fără „All keywords”: nimic automat, doar o notă', () => {
    const two = autoMappings({ ...base, campaigns: [...base.campaigns, { id: '300', domain: 'brand1a.test' }] })
    assert.equal(two.rows.length, 0)
    assert.match(two.notes[0]!, /2 campanii/)
    const none = autoMappings({ ...base, discovered: [g('102933', '5001', 'Brand', 'folder')] })
    assert.equal(none.rows.length, 0)
    assert.match(none.notes[0]!, /All keywords/)
  })

  test('un grup smart numit „All keywords” nu e ales (doar grupul obișnuit)', () => {
    assert.equal(autoMappings({ ...base, discovered: [g('102933', '9001', 'All keywords', 'smart')] }).rows.length, 0)
  })

  const withAllKeywords = (): Override => (url) =>
    url.pathname === '/v3/rank-tracker/v3.0/groups'
      ? { status: 200, body: JSON.stringify([...(seoFixture('groups').payload as unknown[]), { group_id: 9001, name: 'All keywords', type: 'group', subgroups: [] }]) }
      : undefined

  test('în conector: site-ul nemapat e mapat automat și colectat în aceeași rulare; a doua rulare nu mai scrie nimic', async () => {
    const db = makeDb([])
    db.tables.brands = [{ id: B1A, tenant_id: T1, domain: 'www.brand1a.test', status: 'active' }, { id: B1B, tenant_id: T1, domain: 'fara-campanie.test', status: 'active' }]
    const { outcome } = await run(db, fakeApi(withAllKeywords()))
    const saved = rows(db, 'seomonitor_group_mappings')
    assert.equal(saved.length, 1)
    assert.deepEqual(
      { group: saved[0]!.group_id, brand: saved[0]!.brand_id, type: saved[0]!.brand_type, primary: saved[0]!.is_primary_visibility, from: saved[0]!.effective_from, by: saved[0]!.created_by, tenant: saved[0]!.tenant_id, source: saved[0]!.source_id },
      { group: '9001', brand: B1A, type: null, primary: true, from: '2026-10-05', by: null, tenant: T1, source: CONN },
    )
    assert.deepEqual(outcome.runs.map((r) => r.brand_id), [B1A])
    assert.ok(outcome.notes.some((n) => n.startsWith('mapare automată: campania 102933')))
    await run(db, fakeApi(withAllKeywords()))
    assert.equal(rows(db, 'seomonitor_group_mappings').length, 1)
  })

  test('în conector: un site cu mapare manuală nu primește nimic automat', async () => {
    const db = makeDb()
    db.tables.brands = [{ id: B1A, tenant_id: T1, domain: 'brand1a.test', status: 'active' }]
    await run(db, fakeApi(withAllKeywords()))
    assert.equal(rows(db, 'seomonitor_group_mappings').length, defaultMappings().length)
  })

  test('campaniile se cer fără company_id: eticheta contului nu e un ID SEOmonitor', async () => {
    const db = makeDb()
    const { api } = await run(db)
    assert.ok(api.calls.filter((u) => u.pathname.endsWith('/campaigns/tracked')).every((u) => !u.searchParams.has('company_id')))
  })
})

describe('forme reale ale răspunsurilor (12 oct 2026)', () => {
  test('ais/stats cu `stats: []` (obiect gol din PHP): motoarele activate se citesc, fără eroare', () => {
    const r = enabledEngines({ engines: [{ engine: 'openai', enabled: true }, { engine: 'gemini', enabled: false }], stats: [] })
    assert.deepEqual(r, { engines: ['openai'], issues: [] })
  })

  test('ais/stats cu `stats` listă de obiecte cu motorul în câmp: devine obiect pe motoare', () => {
    const r = enabledEngines({ engines: [{ engine: 'openai', enabled: true }], stats: [{ engine: 'openai', presence_rate: 2 }] })
    assert.deepEqual(r.issues, [])
  })

  test('daily-ranks cu get_archive=true întoarce și keywords active: ele rămân active (keywords și rank_observations)', async () => {
    const db = makeDb()
    const archiveEchoesActive: Override = (url) =>
      url.pathname === '/v3/rank-tracker/v3.0/keywords/daily-ranks' && url.searchParams.get('get_archive') === 'true' && Number(url.searchParams.get('offset') ?? 0) === 0
        ? { status: 200, body: JSON.stringify(seoFixture('daily-ranks').payload) }
        : undefined
    await run(db, fakeApi(archiveEchoesActive))
    const active = new Set(rows(db, 'rank_observations').filter((r) => r.keyword_status === 'active').map((r) => r.keyword_id))
    assert.ok(active.size > 0)
    for (const k of rows(db, 'keywords').filter((k) => active.has(k.keyword_id))) assert.equal(k.status, 'active', `keyword ${k.keyword_id}`)
    for (const r of rows(db, 'rank_observations').filter((r) => active.has(r.keyword_id))) assert.equal(r.keyword_status, 'active')
  })

  test('dayWindows: ferestre consecutive, fără goluri și fără suprapuneri; ultima scurtată la capăt', () => {
    assert.deepEqual(dayWindows('2026-09-01', '2026-09-10', 7), [{ start: '2026-09-01', end: '2026-09-07' }, { start: '2026-09-08', end: '2026-09-10' }])
    assert.deepEqual(dayWindows('2026-09-01', '2026-09-01', 7), [{ start: '2026-09-01', end: '2026-09-01' }])
    assert.deepEqual(dayWindows('2026-09-29', '2026-10-05', 7), [{ start: '2026-09-29', end: '2026-10-05' }])
  })

  test('loturile de scriere: cel mult 500 de rânduri și cel mult ~1 MB; un rând uriaș merge singur', () => {
    const big = (n: number) => ({ answer_id: String(n), raw: 'x'.repeat(300_000) })
    const sizes = batches(Array.from({ length: 10 }, (_, i) => big(i))).map((b) => b.length)
    assert.deepEqual(sizes, [3, 3, 3, 1])
    assert.ok(batches(Array.from({ length: 10 }, (_, i) => big(i))).every((b) => b.length === 1 || JSON.stringify(b).length <= MAX_BATCH_BYTES + 100))
    assert.deepEqual(batches(Array.from({ length: 1200 }, (_, i) => ({ id: i }))).map((b) => b.length), [500, 500, 200])
    assert.deepEqual(batches([{ raw: 'y'.repeat(2_000_000) }]).map((b) => b.length), [1])
  })
})

describe('reguli de valori', () => {
  test('toNumber: 0 rămâne 0, "" și null → NULL, string numeric → număr', () => {
    assert.equal(toNumber(0), 0)
    assert.equal(toNumber('0'), 0)
    assert.equal(toNumber(''), null)
    assert.equal(toNumber(null), null)
    assert.equal(toNumber('18.5059'), 18.5059)
    assert.equal(toNumber('N/A'), null)
  })
  test('parseRank / parseAioRank', () => {
    assert.deepEqual(parseRank(undefined, 100), { rank: null, rank_status: 'not_ranked', rank_original: null })
    assert.deepEqual(parseRank('', 100), { rank: null, rank_status: 'not_ranked', rank_original: '' })
    assert.deepEqual(parseRank(100, 100), { rank: null, rank_status: 'at_tracking_limit', rank_original: '100' })
    assert.deepEqual(parseRank(0, 100), { rank: null, rank_status: 'invalid', rank_original: '0' })
    assert.deepEqual(parseRank(7, 100), { rank: 7, rank_status: 'ranked', rank_original: '7' })
    assert.deepEqual(parseAioRank(100), { rank: null, rank_original: '100' })
    assert.deepEqual(parseAioRank(3), { rank: 3, rank_original: '3' })
  })
  test('sanitizeContent', () => {
    assert.equal(sanitizeContent('a<script>x()</script>b <b>c</b> [l](javascript:alert(1))'), 'ab c [l](#)')
    assert.equal(sanitizeContent('   '), null)
    assert.equal(sanitizeContent(null), null)
  })
})

describe('rezistența rulării pe date reale (20 oct 2026, D-26)', () => {
  const TIMEOUT = 'POST ai_answer_originals: HTTP 500 57014 canceling statement due to statement timeout'
  /** Două site-uri: B1A pe grupul 6001 (principal), B1B pe grupul 5002. */
  const twoBrands = () => [
    mapping({ group_id: '6001', is_primary_visibility: true }),
    mapping({ group_id: '5002', brand_id: B1B, brand_type: 'branded', is_primary_visibility: true }),
  ]
  /** Baza în memorie, cu o eroare la upsert când `fail` o cere (tabel + rânduri). */
  class FailingDb extends FakeDb {
    fail: (table: string, rows: Row[]) => Error | null = () => null
    override async upsert<T extends Row>(table: string, rows: Row[], onConflict: string[]): Promise<T[]> {
      const err = this.fail(table, rows)
      if (err) throw err
      return super.upsert<T>(table, rows, onConflict)
    }
  }
  const failingDb = (mappings: MappingRow[]) => {
    const db = new FailingDb({ seomonitor_group_mappings: mappings, provider_api_calls: [] })
    db.rpcs.get_source_token = () => TOKEN
    db.rpcs.record_source_validation = (args) => (args.p_ok ? 'valid' : 'invalid')
    db.rpcs.refresh_ai_daily = () => ({ refreshed: 0, remaining: 0 })
    return db
  }

  test('o eroare neașteptată pe un site îl oprește doar pe el; celălalt site se colectează', async () => {
    const db = failingDb(twoBrands())
    db.fail = (table, rows) => (table === 'rank_observations' && rows.some((r) => r.brand_id === B1A) ? new Error('POST rank_observations: HTTP 500 boom') : null)
    await run(db)
    const a = runOf(db, B1A)[0]!
    const b = runOf(db, B1B)[0]!
    assert.equal(a.status, 'failed')
    assert.ok((a.errors as Array<{ code: string }>).some((e) => e.code === 'exception'))
    assert.notEqual(b.status, 'failed')
    assert.ok(Number(b.rows_written) > 0)
    assert.ok(!(b.errors as Array<{ code: string }>).some((e) => e.code === 'exception'), 'eroarea lui B1A nu apare la B1B')
    assert.ok(rows(db, 'rank_observations').some((r) => r.brand_id === B1B))
  })

  test('timeout la originalele AI: răspunsurile rămân, rularea e partial cu o singură eroare ai_originals_not_saved, nu failed', async () => {
    const db = failingDb(defaultMappings())
    db.fail = (table) => (table === 'ai_answer_originals' ? new DbError(TIMEOUT, 500) : null)
    await run(db)
    const r = runOf(db)[0]!
    assert.equal(r.status, 'partial')
    const errs = (r.errors as Array<{ code: string; message: string }>).filter((e) => e.code === 'ai_originals_not_saved')
    assert.equal(errs.length, 1)
    assert.match(errs[0]!.message, /57014/)
    assert.ok(rows(db, 'ai_answers').length > 0)
    assert.equal(rows(db, 'ai_answer_originals').length, 0)
  })

  test('a doua rulare nu rescrie originalele neschimbate; fiecare original are hash-ul conținutului', async () => {
    const db = makeDb()
    await run(db)
    const originals = rows(db, 'ai_answer_originals')
    assert.ok(originals.length > 0)
    assert.ok(originals.every((o) => o.content_sha256 === contentHash((o.raw_content as string | null) ?? null)))
    const before = db.log.length
    await run(db)
    assert.equal(db.log.slice(before).filter((l) => l.op === 'upsert' && l.table === 'ai_answer_originals').length, 0)
  })

  test('upsertOriginals: doar rândurile noi sau schimbate; la timeout lotul se împarte până trece; alt tenant oprește', async () => {
    const scope = { tenant_id: T1, brand_id: B1A }
    const row = (id: number, raw: string) => ({ answer_id: id, tenant_id: T1, brand_id: B1A, raw_content: raw, raw_format: 'html', collected_at: '2026-10-05T04:00:00Z', payload_hash: 'a'.repeat(64) })
    const db = new FailingDb({ ai_answer_originals: [{ ...row(1, 'vechi'), content_sha256: contentHash('vechi') }, { ...row(2, 'vechi'), content_sha256: contentHash('vechi') }] })
    const sizes: number[] = []
    db.fail = (_t, rows) => (sizes.push(rows.length), rows.length > 2 ? new DbError(TIMEOUT, 500) : null)
    const written = await upsertOriginals(db, [row(1, 'vechi'), row(2, 'schimbat'), row(3, 'nou'), row(4, 'nou'), row(5, 'nou'), row(6, 'nou')], scope)
    assert.equal(written, 5, 'rândul 1 e neschimbat și nu se trimite')
    assert.deepEqual(sizes, [5, 3, 2, 1, 2])
    assert.equal(db.tables.ai_answer_originals!.find((r) => r.answer_id === 2)!.raw_content, 'schimbat')
    await assert.rejects(() => upsertOriginals(db, [{ ...row(9, 'x'), tenant_id: '10000000-0000-0000-0000-000000000002' }], scope), /alt tenant/)
    db.fail = () => new DbError('POST ai_answer_originals: HTTP 500 altceva', 500)
    await assert.rejects(() => upsertOriginals(db, [row(7, 'a'), row(8, 'b')], scope), /altceva/, 'altă eroare decât timeout nu se reîncearcă')
  })
})

describe('totalurile zilnice AI după colectare (7 dec. 2026, decizia BM)', () => {
  const TIMEOUT = 'POST rpc/refresh_ai_daily: HTTP 500 57014 canceling statement due to statement timeout'
  const twoBrands = () => [
    mapping({ group_id: '6001', is_primary_visibility: true }),
    mapping({ group_id: '5002', brand_id: B1B, brand_type: 'branded', is_primary_visibility: true }),
  ]
  const refreshCalls = (db: FakeDb) => db.log.filter((l) => l.op === 'rpc' && l.table === 'refresh_ai_daily').map((l) => l.row as Row)

  test('fiecare brand își pregătește totalurile, după ce i s-au scris răspunsurile, cu tenantul și brandul lui', async () => {
    const db = makeDb(twoBrands())
    await run(db)
    const calls = refreshCalls(db)
    assert.deepEqual(calls.map((c) => c.p_brand_id).sort(), [B1A, B1B])
    assert.ok(calls.every((c) => c.p_tenant_id === T1 && c.p_max_days === AI_DAILY_REFRESH_DAYS))
    for (const brand of [B1A, B1B]) {
      const lastWrite = db.log.findLastIndex((l) => l.op === 'upsert' && (l.table === 'ai_answers' || l.table === 'ai_citations') && (l.row as Row).brand_id === brand)
      const refresh = db.log.findIndex((l) => l.op === 'rpc' && l.table === 'refresh_ai_daily' && (l.row as Row).p_brand_id === brand)
      assert.ok(refresh > lastWrite, 'pregătirea vine după scrierea răspunsurilor și a citărilor')
    }
    assert.equal(runOf(db)[0]!.status, 'succeeded', JSON.stringify(runOf(db)[0]!.errors))
  })

  test('pregătirea se reia cât mai sunt zile marcate', async () => {
    const db = makeDb()
    let left = 20
    db.rpcs.refresh_ai_daily = (a) => {
      const n = Math.min(left, Number(a.p_max_days))
      left -= n
      return { refreshed: n, remaining: left }
    }
    const r = await refreshAiDaily(db, { tenant_id: T1, brand_id: B1A })
    assert.deepEqual(r, { days: 20, remaining: 0, error: null })
    assert.equal(refreshCalls(db).length, 3)
  })

  test('la timeout cere mai puține zile pe cerere, până la una', async () => {
    const db = makeDb()
    let left = 3
    db.rpcs.refresh_ai_daily = (a) => {
      if (Number(a.p_max_days) > 1) throw new DbError(TIMEOUT, 500)
      left -= 1
      return { refreshed: 1, remaining: left }
    }
    const r = await refreshAiDaily(db, { tenant_id: T1, brand_id: B1A })
    assert.deepEqual(r, { days: 3, remaining: 0, error: null })
    assert.deepEqual(refreshCalls(db).map((c) => c.p_max_days), [7, 4, 2, 1, 1, 1])
  })

  test('pregătire eșuată: rularea e partial cu ai_daily_not_refreshed, iar răspunsurile rămân scrise', async () => {
    const db = makeDb()
    db.rpcs.refresh_ai_daily = () => { throw new DbError(TIMEOUT, 500) }
    await run(db)
    const r = runOf(db)[0]!
    assert.equal(r.status, 'partial')
    const errs = (r.errors as Array<{ code: string; message: string }>).filter((e) => e.code === 'ai_daily_not_refreshed')
    assert.equal(errs.length, 1)
    assert.match(errs[0]!.message, /57014/)
    assert.ok(rows(db, 'ai_answers').length > 0)
    // 7, 4, 2, 1: la o zi pe cerere nu mai are ce micșora.
    assert.deepEqual(refreshCalls(db).map((c) => c.p_max_days), [7, 4, 2, 1])
  })

  test('un răspuns neașteptat sau o pregătire care nu mai înaintează se raportează, fără buclă', async () => {
    const db = makeDb()
    db.rpcs.refresh_ai_daily = () => ({ refreshed: '3' })
    assert.match((await refreshAiDaily(db, { tenant_id: T1, brand_id: B1A })).error ?? '', /răspuns neașteptat/)
    db.rpcs.refresh_ai_daily = () => ({ refreshed: 0, remaining: 5 })
    const stuck = await refreshAiDaily(db, { tenant_id: T1, brand_id: B1A })
    assert.match(stuck.error ?? '', /au rămas 5 zile/)
    db.log.length = 0
    db.rpcs.refresh_ai_daily = () => ({ refreshed: 1, remaining: 5 })
    const capped = await refreshAiDaily(db, { tenant_id: T1, brand_id: B1A })
    assert.match(capped.error ?? '', /au rămas 5 zile/)
    assert.equal(refreshCalls(db).length, AI_DAILY_MAX_CALLS)
  })

  test('un tenant sau un brand care nu e UUID oprește apelul înainte de bază', async () => {
    const db = makeDb()
    await assert.rejects(() => refreshAiDaily(db, { tenant_id: T1, brand_id: 'x' }))
    assert.equal(refreshCalls(db).length, 0)
  })
})

describe('răspunsuri AI prea mari (4 dec. 2026, decizia BK)', () => {
  // Pe date reale, keywords/ais pentru `openai` cu 1.000 de keywords pe pagină a depășit lungimea maximă a unui șir în
  // Node: `res.text()` aruncă eroarea de mai jos. Înainte era tratată ca eroare de rețea și reîncercată 1, 5 și 15 minute.
  const tooLarge = () => {
    const res = new Response('', { status: 200 })
    Object.defineProperty(res, 'text', {
      value: async () => { throw Object.assign(new Error('Cannot create a string longer than 0x1fffffe8 characters'), { code: 'ERR_STRING_TOO_LONG' }) },
    })
    return res
  }
  const isAis = (url: URL, engine = 'openai') => url.pathname.endsWith('/keywords/ais') && url.searchParams.get('ai_search_llm') === engine
  const pos = (url: URL) => `${url.searchParams.get('offset')}/${url.searchParams.get('limit')}`
  /** API-ul de test, cu răspuns prea mare acolo unde `when` o cere. */
  const apiWith = (when: (url: URL) => boolean, override?: Override) => {
    const api = fakeApi(override)
    const fetch: FetchLike = async (input, init) => {
      const url = new URL(input)
      if (!when(url)) return api.fetch(input, init)
      api.calls.push(url)
      return tooLarge()
    }
    return { ...api, fetch }
  }
  const aisCalls = (api: { calls: URL[] }) => api.calls.filter((u) => isAis(u)).map(pos)
  const openaiAnswers = (db: FakeDb) => rows(db, 'ai_answers').filter((a) => a.engine === 'openai' && a.surface === 'ai_search')

  test('se cer 20 de keywords pe pagină, până la o pagină goală', async () => {
    const db = makeDb()
    const { api, outcome } = await run(db)
    assert.deepEqual([...new Set(aisCalls(api))], ['0/20', '20/20'])
    assert.ok(openaiAnswers(db).length > 0)
    assert.equal(outcome.runs[0]!.status, 'succeeded')
  })

  test('o pagină prea mare se cere din nou cu 5, fără așteptare; rularea reușește', async () => {
    const db = makeDb()
    const api = apiWith((url) => isAis(url) && url.searchParams.get('limit') === '20' && url.searchParams.get('offset') === '0')
    const { outcome, sleeps } = await run(db, api)
    // 0/20 e prea mare; 0/5 aduce răspunsurile; 5/5 e goală și încheie.
    assert.deepEqual([...new Set(aisCalls(api))], ['0/20', '0/5', '5/5'])
    assert.ok(openaiAnswers(db).length > 0)
    assert.ok(sleeps.every((ms) => ms < 1000), 'nicio așteptare de reîncercare (1, 5, 15 minute)')
    assert.equal(outcome.runs.every((r) => r.status === 'succeeded'), true)
    assert.equal(runOf(db).flatMap((r) => r.errors as Array<{ code: string }>).some((e) => e.code === 'response_too_large' || e.code === 'network_error'), false)
  })

  test('prea mare și la un singur keyword: motorul e numit, rularea e parțială, restul se colectează', async () => {
    const db = makeDb()
    const api = apiWith((url) => isAis(url))
    const { outcome, sleeps } = await run(db, api)
    assert.deepEqual([...new Set(aisCalls(api))], ['0/20', '0/5', '0/1'])
    assert.equal(openaiAnswers(db).length, 0)
    assert.ok(rows(db, 'ai_answers').some((a) => a.surface === 'ai_overview'), 'AI Overviews se colectează în continuare')
    assert.ok(rows(db, 'ai_brand_observations').length > 0, 'prezențele pe același motor se colectează în continuare')
    const errors = runOf(db).flatMap((r) => r.errors as Array<{ code: string; dimension?: string }>)
    assert.deepEqual([...new Set(errors.filter((e) => e.code === 'response_too_large').map((e) => e.dimension))], ['keywords/ais:openai'])
    assert.equal(outcome.runs.every((r) => r.status === 'partial'), true)
    assert.ok(sleeps.every((ms) => ms < 1000))
  })

  test('paginile dinaintea celei eșuate rămân scrise', async () => {
    const db = makeDb()
    const api = apiWith((url) => isAis(url) && url.searchParams.get('offset') !== '0')
    const { outcome } = await run(db, api)
    assert.deepEqual([...new Set(aisCalls(api))], ['0/20', '20/20', '20/5', '20/1'])
    assert.ok(openaiAnswers(db).length > 0)
    assert.ok(rows(db, 'ai_citations').length > 0)
    assert.equal(outcome.runs.every((r) => r.status === 'partial'), true)
  })

  describe('eachPage', () => {
    const KEYWORDS = Array.from({ length: 47 }, (_, i) => ({ keyword_id: i + 1 }))
    const client = (respond: (offset: number, limit: number) => Response) => {
      const calls: string[] = []
      const s = noSleep()
      const c = new SeomonitorClient({
        token: TOKEN, budget: new CallBudget(100), sleep: s.sleep, now: () => 0, random: () => 0.5,
        fetch: async (input) => {
          const url = new URL(input)
          const offset = Number(url.searchParams.get('offset'))
          const limit = Number(url.searchParams.get('limit'))
          calls.push(`${offset}/${limit}`)
          return respond(offset, limit)
        },
      })
      return { c, calls, sleeps: s.delays }
    }
    const slice = (offset: number, limit: number) => new Response(JSON.stringify(KEYWORDS.slice(offset, offset + limit)), { status: 200 })
    const collect = async (c: SeomonitorClient) => {
      const seen: number[] = []
      const r = await c.eachPage('keywordsAis', {}, [20, 5, 1], async (page) => { seen.push(...(page.payload as Array<{ keyword_id: number }>).map((k) => k.keyword_id)) })
      return { r, seen }
    }

    test('doar fereastra prea mare se cere mărunt; apoi se revine la 20 și nu se pierde niciun keyword', async () => {
      const { c, calls, sleeps } = client((offset, limit) => (offset === 20 && limit === 20 ? tooLarge() : slice(offset, limit)))
      const { r, seen } = await collect(c)
      assert.deepEqual(calls, ['0/20', '20/20', '20/5', '25/5', '30/5', '35/5', '40/20', '60/20'])
      assert.deepEqual(seen, KEYWORDS.map((k) => k.keyword_id))
      assert.deepEqual(r, { ok: true, pages: 6, rows: 47 })
      assert.ok(sleeps.every((ms) => ms < 1000))
    })

    test('un refuz „cerere prea mare” al furnizorului (422) micșorează pagina la fel', async () => {
      const { c, calls } = client((offset, limit) => (limit === 20 ? new Response('{"error":{"message":"Request too large"}}', { status: 422 }) : slice(offset, limit)))
      const { r, seen } = await collect(c)
      assert.equal(r.ok, true)
      assert.equal(seen.length, 47)
      // Fiecare fereastră de 20 încearcă întâi mărimea normală.
      assert.deepEqual(calls.slice(0, 6), ['0/20', '0/5', '5/5', '10/5', '15/5', '20/20'])
    })

    test('la cea mai mică mărime eșecul se întoarce, cu paginile deja predate numărate', async () => {
      const { c, calls } = client((offset, limit) => (offset >= 20 ? tooLarge() : slice(offset, limit)))
      const { r, seen } = await collect(c)
      assert.deepEqual(calls, ['0/20', '20/20', '20/5', '20/1'])
      assert.equal(seen.length, 20)
      assert.equal(!r.ok && r.kind, 'response_too_large')
      assert.equal(!r.ok && r.pagesFetched, 1)
    })

    test('o pagină identică cu precedenta oprește paginarea (offset ignorat)', async () => {
      const { c } = client(() => slice(0, 20))
      const { r, seen } = await collect(c)
      assert.equal(!r.ok && r.kind, 'pagination_stalled')
      assert.equal(seen.length, 20)
    })

    test('mărimi de pagină care nu se împart exact sunt respinse', async () => {
      const { c } = client(slice)
      await assert.rejects(() => c.eachPage('keywordsAis', {}, [20, 3], async () => undefined), /Mărimi de pagină invalide/)
    })
  })
})
