import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { collectSeranking } from './collect-core.ts'
import { SERANKING_SCHEMA_VERSION } from './config.ts'
import {
  CatalogueEngineSchema,
  SiteEngineSchema,
  SiteSchema,
  checkDates,
  chooseEngines,
  historySeries,
  listOf,
  normalizeDomain,
  normalizeKeywords,
  normalizePositions,
  parseList,
  parsePos,
  payloadShape,
  visibilityRows,
  type Provenance,
} from './normalize.ts'
import { FakeDb, fakeFetch, noSleep, type FakeResponse } from '../shared/test-helpers.ts'

// Răspunsurile sunt construite după documentația publică SE Ranking (Project API, citită la 14 dec. 2026):
// derivate din documentație, neconfirmate pe un cont real (decizia CF-15).

const T1 = '10000000-0000-0000-0000-000000000001'
const T2 = '10000000-0000-0000-0000-000000000002'
const DEMO = '10000000-0000-0000-0000-0000000000de'
const B1 = '20000000-0000-0000-0000-000000000011'
const B2 = '20000000-0000-0000-0000-000000000012'
const B3 = '20000000-0000-0000-0000-000000000021'
const CRED = '50000000-0000-0000-0000-0000000000c1'
const CRED_T2 = '50000000-0000-0000-0000-0000000000c4'
const CONN = '50000000-0000-0000-0000-0000000000c2'
const CONN_B2 = '50000000-0000-0000-0000-0000000000c3'
const CONN_T2 = '50000000-0000-0000-0000-0000000000c5'
const OLD = '50000000-0000-0000-0000-0000000000a1' // conexiunea arhivată a sursei vechi
const NOW = new Date('2026-12-20T07:00:00Z') // 09:00 în București; ieri = 2026-12-19
const TOKEN = 'SECRET-SERANKING-KEY-DO-NOT-LOG'
const TOKEN_T2 = 'SECRET-OTHER-TENANT-KEY'
const SITE = '123'

const doc = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../tests/fixtures/seranking/docs-derived/${name}.json`, import.meta.url), 'utf8'))
const json = (body: unknown, status = 200): FakeResponse => ({ status, body: JSON.stringify(body) })
const P: Provenance = { tenant_id: T1, brand_id: B1, source_id: CONN, campaign_id: SITE, sync_run_id: '00000000-0000-4000-8000-000000000001', collected_at: NOW.toISOString() }
const HASH = 'a'.repeat(64)

const site = (id: number, name: string, o: Record<string, unknown> = {}) => ({ id, title: `Proiect ${id}`, name, group_id: 0, is_active: 1, exact_url: 0, subdomain_match: 0, depth: 100, check_freq: 'check_daily', check_day: null, guest_link: null, keyword_count: 3, ...o })
const engine = (siteEngineId: number, searchEngineId: number, keywordCount = 3) => ({ site_engine_id: siteEngineId, search_engine_id: searchEngineId, region_id: 0, region_name: null, lang_code: 'ro', merge_map: 0, business_name: null, phone: null, paid_results: 0, featured_snippet: 0, keyword_count: keywordCount })
const CATALOGUE = [
  { id: '411', name: 'Google Romania', regionid: '140' },
  { id: '412', name: 'Google Mobile Romania', regionid: '140' },
  { id: '413', name: 'Google Maps Romania', regionid: '140' },
  { id: '339', name: 'Yandex Russia', regionid: '0' },
]
const KEYWORDS = [
  { id: '11', name: 'cremă hidratantă', group_id: '2', link: null, first_check_date: '2026-11-01', tags: [], site_engine_ids: [1, 2] },
  { id: '12', name: 'magazin exemplu', group_id: '2', link: 'https://exemplu.ro/', first_check_date: null, tags: [] },
  { id: '13', name: 'ser vitamina c', group_id: null, link: null },
]
const pos = (date: string, p: unknown) => ({ date, pos: p, change: 0, price: 0, is_map: 0, map_position: 0, paid_position: 0 })
const DAYS = ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']
const positions = (siteEngineId: number, shift = 0) => [
  {
    site_engine_id: siteEngineId,
    keywords: [
      { id: '11', positions: DAYS.map((d, i) => pos(d, 4 + i + shift)), volume: 390, competition: 3, landing_pages: [{ url: 'https://exemplu.ro/crema', date: '2026-12-10' }, { url: 'https://exemplu.ro/crema-noua', date: '2026-12-16' }] },
      { id: '12', positions: DAYS.map((d) => pos(d, 1)), volume: 0, landing_pages: [{ url: 'https://exemplu.ro/', date: '2026-12-19' }] },
      { id: '13', positions: DAYS.map((d) => pos(d, 0)), landing_pages: [] },
    ],
  },
]
const history = (siteEngineId: number, name: string, value: (i: number) => unknown, withAverage = false) => ({
  data: [
    { name, type: 'search_engine', search_engine_id: siteEngineId, data: DAYS.map((date, i) => ({ date, value: value(i) })) },
    ...(withAverage ? [{ name: 'Average for all', type: 'avg', search_engine_id: null, data: DAYS.map((date) => ({ date, value: 1 })) }] : []),
  ],
})

type Route = FakeResponse | ((url: URL) => FakeResponse)
const BASE = '/v1/project-management'
function routes(overrides: Record<string, Route> = {}) {
  const table: Record<string, Route> = {
    [`${BASE}/sites`]: json([site(123, 'https://www.Exemplu.ro/'), site(456, 'alt-site.ro')]),
    [`${BASE}/system/search-engines`]: json(CATALOGUE),
    [`${BASE}/sites/search-engines`]: json([engine(1, 411), engine(2, 412), engine(3, 339), engine(4, 413), engine(5, 411, 1)]),
    [`${BASE}/keywords`]: json(KEYWORDS),
    [`${BASE}/sites/positions`]: (url) => json(positions(Number(url.searchParams.get('site_engine_id')), url.searchParams.get('site_engine_id') === '2' ? 1 : 0)),
    [`${BASE}/sites/positions/history`]: (url) => {
      const id = Number(url.searchParams.get('site_engine_id'))
      return url.searchParams.get('type') === 'visibility_percent'
        ? json(history(id, id === 1 ? 'Google Romania' : 'Google Mobile Romania', (i) => (i % 2 ? 40 + i : String(40 + i)), true))
        : json(history(id, 'x', (i) => String(10 + i)))
    },
    [`${BASE}/sites/check-dates`]: json({ data: DAYS }),
    ...overrides,
  }
  return fakeFetch((raw) => {
    const url = new URL(raw)
    const r = table[url.pathname]
    if (!r) throw new Error(`rută neașteptată ${url.pathname}`)
    return typeof r === 'function' ? r(url) : r
  })
}

const archiveRank = (date: string, o: Record<string, unknown> = {}) => ({ tenant_id: T1, brand_id: B1, source_id: OLD, campaign_id: '77', keyword_id: '900', device: 'desktop', date, domain: 'exemplu.ro', rank: 3, rank_status: 'ranked', ...o })
const brandConn = (id: string, tenant: string, brand: string | null, external = SITE) => ({ id, tenant_id: tenant, brand_id: brand, provider: 'seranking', external_account_id: external, status: 'active', credential_status: 'missing' })

function setup(o: { credential?: 'unverified' | 'missing' | 'invalid' | null; connections?: Array<Record<string, unknown>>; tables?: Record<string, Array<Record<string, unknown>>> } = {}) {
  const cred = o.credential === undefined ? 'unverified' : o.credential
  const db = new FakeDb({
    tenants: [{ id: T1, is_demo: false }, { id: T2, is_demo: false }, { id: DEMO, is_demo: true }],
    source_connections: [
      ...(cred ? [{ id: CRED, tenant_id: T1, brand_id: null, provider: 'seranking_account', external_account_id: 'cont', status: 'active', credential_status: cred }] : []),
      ...(o.connections ?? [brandConn(CONN, T1, B1)]),
    ],
    sync_runs: [],
    provider_api_calls: [],
    keywords: [],
    rank_observations: [archiveRank('2026-12-12'), archiveRank('2026-12-13')],
    seomonitor_group_visibility_daily: [],
    ...o.tables,
  })
  const validations: Array<Record<string, unknown>> = []
  db.rpcs.get_source_token = (a) => {
    if (a.p_connection_id === CRED) return TOKEN
    if (a.p_connection_id === CRED_T2) return TOKEN_T2
    throw new Error('cheie cerută pentru altă conexiune')
  }
  db.rpcs.record_source_validation = (a) => void validations.push(a)
  return { db, validations }
}

const run = (db: FakeDb, f = routes()) => collectSeranking({ db, fetch: f.fetch, sleep: noSleep().sleep, now: () => NOW, random: () => 0.5 }).then((outcomes) => ({ outcomes, calls: f.calls }))
const own = (db: FakeDb, table: string, conn = CONN) => db.tables[table]!.filter((r) => r.source_id === conn)

describe('exemplele din documentația SE Ranking', () => {
  test('lista proiectelor, motoarele proiectului și catalogul trec prin validare', () => {
    const sites = parseList('sites', SiteSchema, doc('sites'))
    assert.deepEqual([sites.ok, sites.items.length, sites.issues.length], [true, 1, 0])
    assert.equal(normalizeDomain(sites.items[0]!.name), 'cronin.info')
    const engines = parseList('site_engines', SiteEngineSchema, doc('site-search-engines'))
    assert.deepEqual([engines.ok, String(engines.items[0]!.site_engine_id), String(engines.items[0]!.search_engine_id)], [true, '1', '339'])
    const catalogue = parseList('search_engines', CatalogueEngineSchema, doc('system-search-engines'))
    assert.deepEqual(catalogue.items.map((e) => e.name), ['Google USA', 'Google Andorra', 'Google United Arab Emirates'])
    // Motorul 339 din exemplu nu e în catalogul din exemplu: sărit, cu notă.
    const chosen = chooseEngines(engines.items, new Map(catalogue.items.map((e) => [String(e.id), e.name])))
    assert.deepEqual(chosen.chosen, [])
    assert.match(chosen.notes[0]!, /nu e în catalogul SE Ranking/)
  })

  test('cuvintele: id și grup ca text, fără semn de brand (SE Ranking nu îl dă)', () => {
    const k = normalizeKeywords(doc('keywords'), P, HASH)
    assert.deepEqual([k.ok, k.issues.length], [true, 0])
    assert.deepEqual(k.rows.map((r) => [r.keyword_id, r.keyword, r.group_ids, r.is_branded, r.status]), [['1', 'key1', ['2'], null, 'active'], ['2', 'key2', ['2'], null, 'active']])
    assert.equal(k.rows[0]!.schema_version, SERANKING_SCHEMA_VERSION)
    assert.ok(!('search_volume' in k.rows[0]!), 'volumul vine din răspunsul de poziții')
  })

  test('pozițiile: o zi, un rând; pagina de destinație a ultimei zile cu poziție e ultima raportată până atunci', () => {
    const n = normalizePositions(doc('positions'), { ...P, domain: 'domain.com', device: 'desktop', engineId: '1', start: '2017-12-01', end: '2017-12-31', groupOf: new Map([['12', '5']]) }, HASH)
    assert.deepEqual([n.ok, n.issues.length, n.rows.length], [true, 0, 1])
    const { rank, rank_status, rank_original, date, url, search_volume, attributed_group_id, keyword_id, device, domain, window_days } = n.rows[0]!
    assert.deepEqual({ rank, rank_status, rank_original, date, url, search_volume, attributed_group_id, keyword_id, device, domain, window_days }, {
      rank: 18, rank_status: 'ranked', rank_original: '18', date: '2017-12-19', url: 'https://domain.com/page.html', search_volume: 390, attributed_group_id: '5', keyword_id: '12', device: 'desktop', domain: 'domain.com', window_days: 1,
    })
    assert.equal(n.volumes.get('12'), 390)
  })

  test('istoricul: valorile vin text sau număr și se citesc ca numere; „Average for all” se ignoră', () => {
    const s = historySeries('history', doc('history-visibility-percent'), '1167043')
    assert.deepEqual([s.ok, s.issues.length, s.points.size], [true, 0, 5])
    const rows = visibilityRows(s.points, null, { ...P, domain: 'domain.com', device: 'desktop', start: '2026-05-11', end: '2026-05-13' }, HASH)
    assert.deepEqual(rows.map((r) => [r.date, r.visibility, r.visibility_original, r.avg_rank, r.is_primary, r.group_id]), [
      ['2026-05-11', 88, '88', null, true, 'all'],
      ['2026-05-12', 88, '88', null, true, 'all'],
      ['2026-05-13', 88, '88', null, true, 'all'],
    ])
    assert.equal(historySeries('history', doc('history-visibility-percent'), '999').points.size, 0, 'alt motor: nicio valoare')
  })

  test('zilele verificate', () => {
    assert.deepEqual(checkDates(doc('check-dates')), { ok: true, dates: ['2026-05-10', '2026-05-11', '2026-05-12'] })
    assert.deepEqual(checkDates({ data: 'x' }), { ok: false, dates: [] })
  })

  // Prima rulare pe contul real (15 dec. 2026): istoricul și zilele verificate nu au venit în forma împachetată din documentație.
  test('istoricul și zilele verificate se citesc și ca listă simplă, nu doar împachetate în `data`', () => {
    const wrapped = doc('history-visibility-percent') as { data: unknown[] }
    const bare = historySeries('history', wrapped.data, '1167043')
    assert.deepEqual([bare.ok, bare.issues.length, [...bare.points]], [true, 0, [...historySeries('history', wrapped, '1167043').points]])
    assert.deepEqual(checkDates(['2026-05-10', 'x', 7, '2026-05-11']), { ok: true, dates: ['2026-05-10', '2026-05-11'] })
    assert.deepEqual([listOf([1]), listOf({ data: [2] }), listOf({ items: [3] }), listOf(null), listOf('x')], [[1], [2], undefined, undefined, undefined])
    for (const other of [null, 'x', 7, {}, { data: {} }, { result: [] }]) {
      assert.equal(historySeries('history', other, '1').ok, false)
      assert.equal(checkDates(other).ok, false)
    }
  })

  test('forma unui răspuns neașteptat: doar tipuri și nume de câmpuri, niciodată valori', () => {
    assert.equal(payloadShape({ data: { '2026-05-10': 'secret', total: 3 } }), 'obiect{data: obiect{2026-05-10: string, total: number}}')
    assert.equal(payloadShape([{ name: 'Brand SRL', data: [{ date: '2026-05-10', value: '94' }] }]), 'listă[1] de obiect{name: string, data: listă[1] de obiect{date: string, value: string}}')
    assert.equal(payloadShape(null), 'null')
    assert.equal(payloadShape('cheie-secreta'), 'string')
    assert.equal(payloadShape([]), 'listă[0]')
    // Un nume de câmp care nu arată a nume (text liber, prea lung) nu se scrie.
    assert.equal(payloadShape({ 'cum aleg un produs?': 1, ok: true }), 'obiect{…, ok: boolean}')
    assert.equal(payloadShape({ ['a'.repeat(41)]: 1 }), 'obiect{…}')
    const wide = payloadShape(Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`k${i}`, 'valoare'])))
    assert.ok(wide.endsWith(', +4}') && !wide.includes('valoare'))
    assert.ok(payloadShape(Array.from({ length: 3 }, () => Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`camp_destul_de_lung_pentru_limita_${i}`, [{ a: { b: { c: 'adanc' } } }]])))).length <= 400)
    assert.ok(!payloadShape({ a: [{ b: [{ c: { d: 'adanc' } }] }] }).includes('adanc'))
  })
})

describe('regulile de normalizare SE Ranking', () => {
  test('poziția: 0 = negăsit (fără poziție, niciodată 100); lipsă, negativ sau text = invalid; valoarea primită se păstrează', () => {
    assert.deepEqual(parsePos(7), { rank: 7, rank_status: 'ranked', rank_original: '7' })
    assert.deepEqual(parsePos('7'), { rank: 7, rank_status: 'ranked', rank_original: '7' })
    assert.deepEqual(parsePos(0), { rank: null, rank_status: 'not_ranked', rank_original: '0' })
    assert.deepEqual(parsePos(undefined), { rank: null, rank_status: 'invalid', rank_original: null })
    assert.deepEqual(parsePos(null), { rank: null, rank_status: 'invalid', rank_original: 'null' })
    assert.deepEqual(parsePos(-1), { rank: null, rank_status: 'invalid', rank_original: '-1' })
    assert.deepEqual(parsePos(2.5), { rank: null, rank_status: 'invalid', rank_original: '2.5' })
    assert.deepEqual(parsePos('n/a'), { rank: null, rank_status: 'invalid', rank_original: 'n/a' })
  })

  test('motoarele: doar Google, unul pe dispozitiv, cel cu mai multe cuvinte; restul sunt note', () => {
    const catalogue = new Map(CATALOGUE.map((e) => [e.id, e.name]))
    const { chosen, notes } = chooseEngines([engine(5, 411, 1), engine(1, 411), engine(2, 412), engine(3, 339), engine(4, 413)], catalogue)
    assert.deepEqual(chosen.map((c) => [c.device, c.site_engine_id]), [['desktop', '1'], ['mobile', '2']])
    assert.equal(notes.length, 3)
    assert.ok(notes.some((n) => /Yandex Russia.*nu e Google/.test(n)))
    assert.ok(notes.some((n) => /Google Maps Romania.*nu e Google/.test(n)))
    assert.ok(notes.some((n) => /motorul 5 .*nu a fost colectat: pentru desktop s-a ales motorul 1/.test(n)))
    // La egalitate de cuvinte rămâne motorul cu id mai mic.
    assert.deepEqual(chooseEngines([engine(9, 411), engine(8, 411)], catalogue).chosen.map((c) => c.site_engine_id), ['8'])
  })

  test('domeniul: fără protocol, fără www, litere mici; ce nu e domeniu rămâne fără valoare', () => {
    assert.equal(normalizeDomain('https://www.Exemplu.ro/pagina'), 'exemplu.ro')
    assert.equal(normalizeDomain('Cronin.info'), 'cronin.info')
    assert.equal(normalizeDomain(''), null)
    assert.equal(normalizeDomain('nu e domeniu'), null)
  })

  test('pozițiile: zilele din afara ferestrei nu se scriu; negăsit nu are URL; volum lipsă rămâne NULL, 0 rămâne 0', () => {
    const n = normalizePositions(positions(1), { ...P, domain: 'exemplu.ro', device: 'desktop', engineId: '1', start: '2026-12-14', end: '2026-12-19', groupOf: new Map([['11', '2']]) }, HASH)
    assert.equal(n.rows.length, 18)
    assert.ok(n.rows.every((r) => String(r.date) >= '2026-12-14'))
    const of = (id: string, date: string) => n.rows.find((r) => r.keyword_id === id && r.date === date)!
    assert.deepEqual([of('11', '2026-12-16').url, of('11', '2026-12-15').url, of('11', '2026-12-19').url], ['https://exemplu.ro/crema-noua', null, 'https://exemplu.ro/crema-noua'])
    assert.deepEqual([of('13', '2026-12-19').rank, of('13', '2026-12-19').rank_status, of('13', '2026-12-19').url, of('13', '2026-12-19').attributed_group_id], [null, 'not_ranked', null, '0'])
    assert.deepEqual([n.volumes.get('11'), n.volumes.get('12'), n.volumes.get('13')], [390, 0, null])
    // Un bloc al altui motor și un cuvânt cu id nenumeric se sar, cu notă.
    const bad = normalizePositions([{ site_engine_id: 2, keywords: [] }, { site_engine_id: 1, keywords: [{ id: 'abc', positions: [] }, 'x'] }], { ...P, domain: 'exemplu.ro', device: 'desktop', engineId: '1', start: '2026-12-14', end: '2026-12-19', groupOf: new Map() }, HASH)
    assert.deepEqual([bad.ok, bad.rows.length, bad.issues.length], [true, 0, 3])
    assert.equal(normalizePositions({ error: 'x' }, { ...P, domain: 'exemplu.ro', device: 'desktop', engineId: '1', start: '2026-12-14', end: '2026-12-19', groupOf: new Map() }, HASH).ok, false)
  })

  test('vizibilitatea: o valoare care nu e număr rămâne NULL, cu textul primit', () => {
    const rows = visibilityRows(new Map<string, unknown>([['2026-12-14', 'n/a'], ['2026-12-15', 0], ['2026-12-16', '12.5']]), new Map<string, unknown>([['2026-12-15', '100'], ['2026-12-16', -1]]), { ...P, domain: 'exemplu.ro', device: 'mobile', start: '2026-12-14', end: '2026-12-19' }, HASH)
    assert.deepEqual(rows.map((r) => [r.date, r.visibility, r.visibility_original, r.avg_rank]), [['2026-12-14', null, 'n/a', null], ['2026-12-15', 0, '0', 100], ['2026-12-16', 12.5, '12.5', null]])
  })
})

describe('colectarea SE Ranking', () => {
  test('un brand: cuvinte, poziții și vizibilitate pe desktop și mobil, doar pentru zile de după arhivă', async () => {
    const { db, validations } = setup()
    const { outcomes, calls } = await run(db)
    assert.equal(outcomes.length, 1)
    const o = outcomes[0]!
    assert.deepEqual([o.status, o.source, o.brand_id, o.connection_id], ['succeeded', 'seranking', B1, CONN])
    assert.deepEqual(o.errors.filter((e) => !e.code.startsWith('parser_')), [])

    // Cererile: cheia în antet, niciodată în URL; 2 ale contului + 2 ale brandului + 4 pe fiecare motor ales.
    assert.equal(calls.length, 12)
    for (const c of calls) {
      assert.equal((c.init?.headers as Record<string, string>).Authorization, `Token ${TOKEN}`)
      assert.ok(!c.url.includes(TOKEN))
    }
    const posCall = new URL(calls.find((c) => c.url.includes('/sites/positions?'))!.url)
    assert.deepEqual([posCall.searchParams.get('site_id'), posCall.searchParams.get('date_from'), posCall.searchParams.get('date_to'), posCall.searchParams.get('with_landing_pages')], [SITE, '2026-12-14', '2026-12-19', '1'])

    // Cuvintele, cu volumul din răspunsul de poziții.
    assert.deepEqual(own(db, 'keywords').map((k) => [k.keyword_id, k.keyword, k.search_volume, k.is_branded, k.campaign_id, k.status]), [
      ['11', 'cremă hidratantă', 390, null, SITE, 'active'], ['12', 'magazin exemplu', 0, null, SITE, 'active'], ['13', 'ser vitamina c', null, null, SITE, 'active'],
    ])

    // Pozițiile: 3 cuvinte × 6 zile × 2 dispozitive, nimic din 12–13 dec. (zilele arhivei), arhiva neatinsă.
    const ranks = own(db, 'rank_observations')
    assert.equal(ranks.length, 36)
    assert.ok(ranks.every((r) => String(r.date) >= '2026-12-14' && r.tenant_id === T1 && r.brand_id === B1 && r.domain === 'exemplu.ro' && r.campaign_id === SITE))
    assert.deepEqual([...new Set(ranks.map((r) => r.device))].sort(), ['desktop', 'mobile'])
    const rank = (device: string, id: string, date: string) => ranks.find((r) => r.device === device && r.keyword_id === id && r.date === date)!.rank
    assert.deepEqual([rank('desktop', '11', '2026-12-14'), rank('mobile', '11', '2026-12-14'), rank('desktop', '13', '2026-12-14')], [6, 7, null])
    assert.equal(db.tables.rank_observations!.filter((r) => r.source_id === OLD).length, 2)

    // Vizibilitatea: un rând pe zi și dispozitiv, la nivel de proiect, cu poziția medie.
    const vis = own(db, 'seomonitor_group_visibility_daily')
    assert.equal(vis.length, 12)
    assert.ok(vis.every((v) => v.is_primary === true && v.group_id === 'all' && String(v.date) >= '2026-12-14'))
    const v14 = vis.find((v) => v.device === 'desktop' && v.date === '2026-12-14')!
    assert.deepEqual([v14.visibility, v14.visibility_original, v14.avg_rank], [42, '42', 12])

    // Rularea: sursa, perioada, acoperirea din zilele verificate efectiv, apelurile numărate.
    const sync = db.tables.sync_runs![0]!
    assert.deepEqual([sync.source, sync.status, sync.period_start, sync.period_end, sync.rows_written, sync.source_connection_id], ['seranking', 'succeeded', '2026-12-14', '2026-12-19', 3 + 36 + 12, CONN])
    assert.deepEqual(sync.coverage, { ranks: { expected_days: 6, covered_days: 6, coverage: 1 } })
    assert.deepEqual(db.tables.provider_api_calls!.map((c) => [c.source_connection_id, c.brand_id, c.calls]), [[CRED, null, 2], [CONN, B1, 10]])
    assert.deepEqual(validations, [{ p_connection_id: CRED, p_ok: true }])
    // Notele spun ce a rămas pe dinafară: motoarele sărite și zilele arhivei.
    const notes = o.errors.filter((e) => e.code === 'parser_note').map((e) => e.message)
    assert.ok(notes.some((n) => /zilele până la 2026-12-13 rămân din arhiva sursei vechi/.test(n)))
    assert.equal(notes.filter((n) => /^motorul /.test(n)).length, 3)
    assert.ok(!JSON.stringify([outcomes, db.tables.sync_runs]).includes(TOKEN), 'cheia nu ajunge în rezultate sau în sync_runs')
  })

  test('a doua rulare nu dublează nimic și cere doar ultimele 35 de zile', async () => {
    const { db } = setup({ tables: { rank_observations: [] } })
    const first = await run(db)
    // Prima rulare, fără arhivă: până la 90 de zile în urmă, în ferestre de 35.
    const firstPos = first.calls.filter((c) => c.url.includes('/sites/positions?') && c.url.includes('site_engine_id=1')).map((c) => new URL(c.url).searchParams.get('date_from'))
    assert.deepEqual(firstPos, ['2026-09-21', '2026-10-11', '2026-11-15'])
    const counts = () => ['keywords', 'rank_observations', 'seomonitor_group_visibility_daily'].map((t) => db.tables[t]!.length)
    const before = counts()
    const second = await run(db)
    assert.deepEqual(counts(), before)
    assert.equal(second.outcomes[0]!.status, 'succeeded')
    const secondPos = second.calls.filter((c) => c.url.includes('/sites/positions?') && c.url.includes('site_engine_id=1')).map((c) => new URL(c.url).searchParams.get('date_from'))
    assert.deepEqual(secondPos, ['2026-11-15'])
    assert.equal(db.tables.sync_runs!.length, 2)
  })

  test('arhiva acoperă deja ziua de ieri: cuvintele se actualizează, nicio poziție nu se scrie', async () => {
    const { db } = setup({ tables: { rank_observations: [archiveRank('2026-12-19')], seomonitor_group_visibility_daily: [] } })
    const { outcomes, calls } = await run(db)
    const o = outcomes[0]!
    assert.equal(o.status, 'succeeded')
    assert.equal(own(db, 'rank_observations').length, 0)
    assert.equal(own(db, 'seomonitor_group_visibility_daily').length, 0)
    assert.deepEqual(own(db, 'keywords').map((k) => k.search_volume), [390, 0, null])
    assert.ok(o.errors.some((e) => /nicio zi nouă de scris încă/.test(e.message)))
    assert.ok(!calls.some((c) => c.url.includes('/history') || c.url.includes('/check-dates')))
    assert.deepEqual([db.tables.sync_runs![0]!.period_start, db.tables.sync_runs![0]!.period_end], ['2026-12-19', '2026-12-19'])
  })

  test('ultima zi a arhivei se ia și din vizibilitate', async () => {
    const { db } = setup({ tables: { rank_observations: [archiveRank('2026-12-13')], seomonitor_group_visibility_daily: [{ tenant_id: T1, brand_id: B1, source_id: OLD, campaign_id: '77', group_id: '5', date: '2026-12-16', device: 'desktop', domain: 'exemplu.ro' }] } })
    await run(db)
    assert.ok(own(db, 'rank_observations').every((r) => String(r.date) >= '2026-12-17'))
    assert.equal(own(db, 'rank_observations').length, 3 * 3 * 2)
  })

  test('arhiva altui brand sau a altui client nu mută ziua de început', async () => {
    const { db } = setup({ tables: { rank_observations: [archiveRank('2026-12-18', { brand_id: B2 }), archiveRank('2026-12-18', { tenant_id: T2, brand_id: B3 })] } })
    await run(db)
    assert.equal(own(db, 'rank_observations').length, 3 * 8 * 2, 'toate cele 8 zile din răspuns')
  })

  test('un cuvânt scos din proiect devine arhivat; cuvintele altei surse nu se ating', async () => {
    const kw = (source: string, id: string) => ({ tenant_id: T1, brand_id: B1, source_id: source, keyword_id: id, keyword: `vechi ${id}`, status: 'active', archived_detected_at: null })
    const { db } = setup({ tables: { keywords: [kw(CONN, '99'), kw(CONN, '11'), kw(OLD, '98')] } })
    const { outcomes } = await run(db)
    const state = (source: string, id: string) => db.tables.keywords!.find((k) => k.source_id === source && k.keyword_id === id)!
    assert.deepEqual([state(CONN, '99').status, state(CONN, '99').archived_detected_at], ['archived', NOW.toISOString()])
    assert.deepEqual([state(CONN, '11').status, state(CONN, '11').keyword], ['active', 'cremă hidratantă'])
    assert.deepEqual([state(OLD, '98').status, state(OLD, '98').archived_detected_at], ['active', null])
    assert.ok(outcomes[0]!.errors.some((e) => /1 cuvânt nu mai e în proiect/.test(e.message)))
  })

  test('fără cheie, cu cheie invalidă sau la un client demonstrativ: not_connected, fără cereri și fără sync_run', async () => {
    for (const [credential, reason] of [[null, /neconfigurată/], ['missing', /fără token configurat/], ['invalid', /invalid la ultima validare/]] as const) {
      const { db } = setup({ credential })
      const { outcomes, calls } = await run(db)
      assert.deepEqual([outcomes[0]!.status, calls.length, db.tables.sync_runs!.length], ['not_connected', 0, 0])
      assert.match(outcomes[0]!.reason!, reason)
    }
    const { db } = setup({ connections: [brandConn(CONN, DEMO, B1), { id: CRED_T2, tenant_id: DEMO, brand_id: null, provider: 'seranking_account', external_account_id: 'demo', status: 'active', credential_status: 'valid' }] })
    const { outcomes, calls } = await run(db)
    assert.deepEqual([outcomes.length, outcomes[0]!.status, calls.length, db.tables.sync_runs!.length], [1, 'not_connected', 0, 0])
    assert.match(outcomes[0]!.reason!, /client demonstrativ/)
  })

  test('conexiuni care nu se colectează: fără brand, id de proiect nenumeric, al doilea proiect al aceluiași brand', async () => {
    const { db } = setup({ connections: [brandConn(CONN, T1, B1), brandConn(CONN_B2, T1, B1, '456'), brandConn('50000000-0000-0000-0000-0000000000d1', T1, null), brandConn('50000000-0000-0000-0000-0000000000d2', T1, B2, 'abc')] })
    const { outcomes } = await run(db)
    const by = (id: string) => outcomes.find((o) => o.connection_id === id)!
    assert.equal(by(CONN).status, 'succeeded')
    assert.match(by(CONN_B2).reason!, /are deja o conexiune SE Ranking activă/)
    assert.match(by('50000000-0000-0000-0000-0000000000d1').reason!, /fără brand/)
    assert.match(by('50000000-0000-0000-0000-0000000000d2').reason!, /nu e un număr/)
    assert.equal(db.tables.sync_runs!.length, 1)
  })

  test('cheie refuzată (403): rulări eșuate, cheia marcată invalidă, nicio altă cerere', async () => {
    const { db, validations } = setup({ connections: [brandConn(CONN, T1, B1), brandConn(CONN_B2, T1, B2, '456')] })
    const { outcomes, calls } = await run(db, routes({ [`${BASE}/sites`]: { status: 403, body: JSON.stringify({ message: 'Incorrect token' }) } }))
    assert.equal(calls.length, 1)
    assert.deepEqual(outcomes.map((o) => [o.status, o.errors[0]!.code, o.errors[0]!.status]), [['failed', 'access_denied', 403], ['failed', 'access_denied', 403]])
    assert.deepEqual(validations, [{ p_connection_id: CRED, p_ok: false, p_error: 'HTTP 403' }])
    assert.deepEqual(db.tables.sync_runs!.map((r) => r.status), ['failed', 'failed'])
    assert.equal(db.tables.keywords!.length, 0)
  })

  test('proiect care nu e în cont: brandul lui eșuează, celălalt se colectează', async () => {
    const { db } = setup({ connections: [brandConn(CONN, T1, B1, '999'), brandConn(CONN_B2, T1, B2, SITE)] })
    const { outcomes } = await run(db)
    const by = (id: string) => outcomes.find((o) => o.connection_id === id)!
    assert.deepEqual([by(CONN).status, by(CONN).errors[0]!.code], ['failed', 'site_not_found'])
    assert.equal(by(CONN_B2).status, 'succeeded')
    assert.ok(own(db, 'rank_observations', CONN_B2).every((r) => r.brand_id === B2 && r.tenant_id === T1))
    assert.equal(own(db, 'rank_observations', CONN).length, 0)
  })

  test('doi clienți: fiecare cu cheia lui, rândurile fiecăruia în clientul lui', async () => {
    const { db } = setup({
      connections: [brandConn(CONN, T1, B1), brandConn(CONN_T2, T2, B3), { id: CRED_T2, tenant_id: T2, brand_id: null, provider: 'seranking_account', external_account_id: 'cont2', status: 'active', credential_status: 'valid' }],
      tables: { rank_observations: [] },
    })
    const { outcomes, calls } = await run(db)
    assert.deepEqual(outcomes.map((o) => o.status), ['succeeded', 'succeeded'])
    const tokens = calls.map((c) => (c.init?.headers as Record<string, string>).Authorization)
    assert.deepEqual([...new Set(tokens)], [`Token ${TOKEN}`, `Token ${TOKEN_T2}`])
    assert.ok(own(db, 'rank_observations', CONN).every((r) => r.tenant_id === T1 && r.brand_id === B1))
    assert.ok(own(db, 'rank_observations', CONN_T2).every((r) => r.tenant_id === T2 && r.brand_id === B3))
    assert.ok(own(db, 'keywords', CONN_T2).every((r) => r.tenant_id === T2 && r.brand_id === B3))
  })

  test('429 se reîncearcă cu pauză; un motor care eșuează de tot lasă rularea parțială, cu datele celuilalt', async () => {
    let mobile = 0
    const f = routes({
      [`${BASE}/sites/positions`]: (url) => {
        if (url.searchParams.get('site_engine_id') === '2') return (mobile++, { status: 429, body: JSON.stringify({ error: { code: 429, message: 'Too many requests' } }) })
        return json(positions(1))
      },
    })
    const { db } = setup()
    const sleeper = noSleep()
    const outcomes = await collectSeranking({ db, fetch: f.fetch, sleep: sleeper.sleep, now: () => NOW, random: () => 0.5 })
    assert.equal(mobile, 4, 'o cerere și trei reîncercări')
    assert.deepEqual(sleeper.delays.filter((d) => d >= 2000), [2000, 10000, 30000])
    const o = outcomes[0]!
    assert.equal(o.status, 'partial')
    assert.deepEqual(o.errors.filter((e) => !e.code.startsWith('parser_')).map((e) => [e.code, e.dimension]), [['rate_limited', 'positions:mobile']])
    assert.deepEqual([...new Set(own(db, 'rank_observations').map((r) => r.device))], ['desktop'])
    assert.equal(own(db, 'seomonitor_group_visibility_daily').length, 12, 'vizibilitatea ambelor motoare a venit')
  })

  test('fără niciun motor Google: cuvintele se scriu, rularea spune ce lipsește', async () => {
    const { db } = setup()
    const { outcomes } = await run(db, routes({ [`${BASE}/sites/search-engines`]: json([engine(3, 339)]) }))
    const o = outcomes[0]!
    assert.equal(o.status, 'partial')
    assert.ok(o.errors.some((e) => e.code === 'no_google_engine'))
    assert.equal(own(db, 'keywords').length, 3)
    assert.ok(!('search_volume' in own(db, 'keywords')[0]!), 'volumul necitit nu se scrie ca NULL peste cel existent')
    assert.equal(own(db, 'rank_observations').length, 0)
  })

  test('răspuns cu altă formă la cuvinte: rulare eșuată, nimic scris, nimic arhivat', async () => {
    const { db } = setup({ tables: { keywords: [{ tenant_id: T1, brand_id: B1, source_id: CONN, keyword_id: '99', keyword: 'vechi', status: 'active', archived_detected_at: null }] } })
    const { outcomes } = await run(db, routes({ [`${BASE}/keywords`]: json({ error: 'x' }) }))
    assert.equal(outcomes[0]!.status, 'failed')
    assert.equal(db.tables.keywords![0]!.status, 'active')
    assert.equal(own(db, 'rank_observations').length, 0)
  })

  test('istoricul și zilele verificate ca listă simplă (forma contului real): aceleași rânduri ca din forma documentată', async () => {
    const documented = setup()
    await run(documented.db)
    const { db } = setup()
    const { outcomes } = await run(db, routes({
      [`${BASE}/sites/positions/history`]: (url) => {
        const id = Number(url.searchParams.get('site_engine_id'))
        return url.searchParams.get('type') === 'visibility_percent'
          ? json(history(id, id === 1 ? 'Google Romania' : 'Google Mobile Romania', (i) => (i % 2 ? 40 + i : String(40 + i)), true).data)
          : json(history(id, 'x', (i) => String(10 + i)).data)
      },
      [`${BASE}/sites/check-dates`]: json(DAYS),
    }))
    assert.equal(outcomes[0]!.status, 'succeeded')
    const pick = (d: FakeDb) => own(d, 'seomonitor_group_visibility_daily').map((r) => [r.date, r.device, r.visibility, r.avg_rank]).sort()
    assert.ok(pick(db).length > 0)
    assert.deepEqual(pick(db), pick(documented.db))
  })

  test('formă necunoscută la istoric: eroarea spune ce formă a venit, fără valori; pozițiile se scriu', async () => {
    const { db } = setup()
    const { outcomes } = await run(db, routes({ [`${BASE}/sites/positions/history`]: json({ result: { '2026-12-14': 'valoare-de-nearatat' }, total: 1 }) }))
    const o = outcomes[0]!
    assert.equal(o.status, 'partial')
    const e = o.errors.find((x) => x.code === 'invalid_payload' && x.dimension === 'visibility:desktop')!
    assert.equal(e.message, 'Forma răspunsului visibility:desktop s-a schimbat. Primit: obiect{result: obiect{2026-12-14: string}, total: number}.')
    assert.ok(!JSON.stringify(o.errors).includes('valoare-de-nearatat'))
    assert.equal(own(db, 'rank_observations').length, 36)
    assert.equal(own(db, 'seomonitor_group_visibility_daily').length, 0)
  })
})
