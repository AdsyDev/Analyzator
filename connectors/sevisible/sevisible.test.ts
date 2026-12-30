import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { collectSevisible } from './collect-core.ts'
import { SEVISIBLE_SCHEMA_VERSION } from './config.ts'
import {
  BrandSchema,
  EngineSchema,
  LocationsSchema,
  ProjectDetailsSchema,
  ProjectSchema,
  PromptSchema,
  ResultDetailSchema,
  ResultSchema,
  answerRows,
  chooseResults,
  needsDetail,
  normalizePrompts,
  normalizeTopics,
  parseObject,
  parsePage,
  resultHash,
  sanitizeContent,
  trackedBrands,
  type AnswerContext,
  type Result,
} from './normalize.ts'
import { batches } from './write.ts'
import { parseList, type Provenance } from '../seranking/normalize.ts'
import { DbError } from '../shared/supabase-rest.ts'
import { FakeDb, fakeFetch, noSleep, type FakeResponse } from '../shared/test-helpers.ts'

// Răspunsurile sunt construite după documentația publică SE Visible (citită la 14 dec. 2026): derivate din
// documentație, neconfirmate pe un cont real (decizia CF-15).

const T1 = '10000000-0000-0000-0000-000000000001'
const T2 = '10000000-0000-0000-0000-000000000002'
const DEMO = '10000000-0000-0000-0000-0000000000de'
const B1 = '20000000-0000-0000-0000-000000000011'
const B2 = '20000000-0000-0000-0000-000000000012'
const B3 = '20000000-0000-0000-0000-000000000021'
const CRED = '50000000-0000-0000-0000-0000000000c1'
const CRED_T2 = '50000000-0000-0000-0000-0000000000c4'
const CONN = '50000000-0000-0000-0000-0000000000d2'
const CONN_B2 = '50000000-0000-0000-0000-0000000000d3'
const CONN_T2 = '50000000-0000-0000-0000-0000000000d5'
const OLD = '50000000-0000-0000-0000-0000000000a1' // conexiunea arhivată a sursei vechi
const NOW = new Date('2026-12-20T07:00:00Z') // 09:00 în București; ieri = 2026-12-19
const TOKEN = 'SECRET-SERANKING-KEY-DO-NOT-LOG'
const TOKEN_T2 = 'SECRET-OTHER-TENANT-KEY'
const PROJECT = '550e8400-e29b-41d4-a716-446655440000'
const PROJECT_2 = '660e8400-e29b-41d4-a716-446655440000'
const LOCATION = '9f8c2b1a-1e2d-4c3b-8a7f-0d1e2c3b4a59'

const doc = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../tests/fixtures/sevisible/docs-derived/${name}.json`, import.meta.url), 'utf8'))
const json = (body: unknown, status = 200): FakeResponse => ({ status, body: JSON.stringify(body) })
const P: Provenance = { tenant_id: T1, brand_id: B1, source_id: CONN, campaign_id: PROJECT, sync_run_id: '00000000-0000-4000-8000-000000000001', collected_at: NOW.toISOString() }
const HASH = 'a'.repeat(64)
const CTX: AnswerContext = { ...P, ownDomain: 'exemplu.ro', competitors: [{ domain: 'rival.ro', ids: new Set(['4', '5']) }], groupOf: new Map([['101', 'sv-2']]) }

const result = (promptId: number, model: string, day: string, o: Record<string, unknown> = {}): Result => ({
  id: `r_${promptId}_${model}_${day}`,
  prompt_id: promptId,
  prompt: 'x',
  request_number: 1,
  avg_position: 1,
  sentiment: 'positive',
  text: `Răspuns ${model} din ${day} pentru întrebarea ${promptId}.`,
  has_urls: true,
  has_mentions: true,
  tops: [],
  created_at: `${day} 10:30:00`,
  model,
  location_id: LOCATION,
  ...o,
})
const pick = (items: Result[], start = '2026-12-01', end = '2026-12-31') => chooseResults('101', items, { start, end })

const DAYS = ['2026-12-17', '2026-12-18', '2026-12-19']
const PROMPTS = [
  { id: 101, topic_id: 2, prompt: 'care e cel mai bun analgezic?', is_branded: false, is_parsed: true },
  { id: 102, topic_id: 1, prompt: 'exemplu forte prospect', is_branded: true, is_parsed: true },
]
/** Întrebarea 101: ChatGPT (brand prezent, cu citări) și Gemini (brand absent, un competitor menționat) în fiecare zi. Întrebarea 102: un răspuns gol. */
const resultsOf = (promptId: number): Result[] =>
  promptId === 101
    ? DAYS.flatMap((d) => [result(101, 'chatgpt', d), result(101, 'google_gemini', d, { avg_position: 0, sentiment: null, has_urls: false })])
    : [result(102, 'chatgpt', '2026-12-19', { text: '', avg_position: 0, has_urls: false, has_mentions: false, sentiment: null })]
const detailOf = (resultId: string) =>
  resultId.includes('chatgpt')
    ? { id: resultId, urls: ['https://exemplu.ro/pagina', 'https://www.rival.ro/x', 'javascript:alert(1)', 'https://exemplu.ro/pagina'], brands: [{ brand_id: 2, brand_name: 'Exemplu Forte' }, { brand_id: 5, brand_name: 'Rival Plus' }] }
    : { id: resultId, urls: [], brands: [{ brand_id: 4, brand_name: 'Rival' }] }
const project = (id: string, domain = 'https://www.Exemplu.ro') => ({ id, domain, brand_names: ['Exemplu'], created_at: '2026-11-01 10:00:00', checked_at: '2026-12-19 11:45:00', status: 'success' })
const DETAILS = {
  project: { ...project(PROJECT), country_code: 'RO' },
  topics: [{ id: 1, title: 'Default', is_default: true, prompts_count: 1 }, { id: 2, title: 'Durere', is_default: false, prompts_count: 1 }],
  check_dates: ['2026-12-16', ...DAYS],
  tracking: { frequency: 'daily', answers_per_prompt: 1 },
}
const BRANDS = [
  { id: 1, title: 'Exemplu', domain: 'https://www.exemplu.ro', is_primary: true, aliases: [{ id: 2, title: 'Exemplu Forte' }] },
  { id: 4, title: 'Rival', domain: 'https://rival.ro', is_primary: false, aliases: [{ id: 5, title: 'Rival Plus' }] },
  { id: 6, title: 'Fără domeniu', domain: null, is_primary: false, aliases: [] },
]

type Route = FakeResponse | ((url: URL, match: RegExpMatchArray) => FakeResponse)
const BASE = '/v1/se-visible'
const UUID_RE = '[0-9a-f-]{36}'
function routes(overrides: Partial<Record<'projects' | 'project' | 'brands' | 'engines' | 'locations' | 'prompts' | 'results' | 'result', Route>> = {}) {
  const table: Array<[RegExp, Route]> = [
    [new RegExp(`^${BASE}/projects$`), overrides.projects ?? json([project(PROJECT), project(PROJECT_2, 'alt-site.ro')])],
    [new RegExp(`^${BASE}/projects/${UUID_RE}$`), overrides.project ?? json(DETAILS)],
    [new RegExp(`^${BASE}/projects/${UUID_RE}/brands$`), overrides.brands ?? json(BRANDS)],
    [new RegExp(`^${BASE}/projects/${UUID_RE}/engines$`), overrides.engines ?? json([{ engine_type: 'chatgpt' }, { engine_type: 'google_gemini' }, { engine_type: 'google_ai_mode' }])],
    [new RegExp(`^${BASE}/projects/${UUID_RE}/locations$`), overrides.locations ?? json({ locations: [{ id: LOCATION, country_code: 'RO', geo_location_id: null, city: null, prompts_count: 2 }], locations_used: 1, max_locations: 1 })],
    [new RegExp(`^${BASE}/projects/${UUID_RE}/prompts$`), overrides.prompts ?? json({ total: PROMPTS.length, items: PROMPTS })],
    [new RegExp(`^${BASE}/projects/${UUID_RE}/prompts/(\\d+)/results$`), overrides.results ?? ((_url, m) => json({ items: resultsOf(Number(m[1])), total: resultsOf(Number(m[1])).length }))],
    [new RegExp(`^${BASE}/projects/${UUID_RE}/prompts/(\\d+)/results/([^/]+)$`), overrides.result ?? ((_url, m) => json(detailOf(decodeURIComponent(m[2]!))))],
  ]
  return fakeFetch((raw) => {
    const url = new URL(raw)
    for (const [re, r] of table) {
      const m = url.pathname.match(re)
      if (m) return typeof r === 'function' ? r(url, m) : r
    }
    throw new Error(`rută neașteptată ${url.pathname}`)
  })
}

const archiveAnswer = (day: string, o: Record<string, unknown> = {}) => ({ tenant_id: T1, brand_id: B1, source_id: OLD, campaign_id: '77', engine: 'openai', keyword_id: '900', device: 'none', crawl_at: day, status: 'brand_present', payload_hash: HASH, ...o })
const brandConn = (id: string, tenant: string, brand: string | null, external = PROJECT) => ({ id, tenant_id: tenant, brand_id: brand, provider: 'sevisible', external_account_id: external, status: 'active', credential_status: 'missing' })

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
    keyword_groups: [],
    ai_answers: [archiveAnswer('2026-12-16'), archiveAnswer('2026-12-17')],
    ai_answer_originals: [],
    ai_citations: [],
    ai_brand_observations: [],
    ...o.tables,
  })
  const validations: Array<Record<string, unknown>> = []
  const refreshes: Array<Record<string, unknown>> = []
  db.rpcs.get_source_token = (a) => {
    if (a.p_connection_id === CRED) return TOKEN
    if (a.p_connection_id === CRED_T2) return TOKEN_T2
    throw new Error('cheie cerută pentru altă conexiune')
  }
  db.rpcs.record_source_validation = (a) => void validations.push(a)
  db.rpcs.refresh_ai_daily = (a) => {
    refreshes.push(a)
    return { refreshed: 2, remaining: 0 }
  }
  return { db, validations, refreshes }
}

const run = (db: FakeDb, f = routes(), maxCalls?: number, includeTodayInProgress = false) =>
  collectSevisible({ db, fetch: f.fetch, sleep: noSleep().sleep, now: () => NOW, random: () => 0.5, includeTodayInProgress, ...(maxCalls ? { maxCalls } : {}) }).then((outcomes) => ({ outcomes, calls: f.calls }))
const own = (db: FakeDb, table: string, conn = CONN) => db.tables[table]!.filter((r) => r.source_id === conn)
const real = <E extends { code: string }>(errors: E[]): E[] => errors.filter((e) => !e.code.startsWith('parser_'))
const notes = (errors: Array<{ code: string; message: string }>) => errors.filter((e) => e.code === 'parser_note').map((e) => e.message)
const detailCalls = (calls: Array<{ url: string }>) => calls.filter((c) => /\/results\/[^/?]+$/.test(new URL(c.url).pathname))

describe('exemplele din documentația SE Visible', () => {
  test('proiectele, proiectul, platformele și locațiile trec prin validare', () => {
    const projects = parseList('projects', ProjectSchema, doc('projects'))
    assert.deepEqual([projects.ok, projects.items.length, projects.issues.length, projects.items[0]!.id], [true, 1, 0, PROJECT])
    const details = parseObject('project', ProjectDetailsSchema, doc('project-details'))
    assert.ok(details.ok)
    assert.deepEqual(details.value.check_dates, ['2023-12-13', '2023-12-14', '2023-12-15'])
    const topics = normalizeTopics(details.value, P, HASH)
    assert.deepEqual(topics.rows.map((r) => [r.group_id, r.name, r.group_type, r.campaign_id]), [['sv-1', 'Default', 'group', PROJECT], ['sv-2', 'Ground Coffee', 'group', PROJECT], ['sv-3', 'Whole Bean Coffee', 'group', PROJECT]])
    assert.deepEqual(parseList('engines', EngineSchema, doc('engines')).items.map((e) => e.engine_type), ['chatgpt', 'google_gemini'])
    const locations = parseObject('locations', LocationsSchema, doc('locations'))
    assert.ok(locations.ok)
    assert.deepEqual(locations.value.locations.map((l) => l.country_code), ['US', 'UK'])
  })

  test('brandurile: brandul principal dă domeniul propriu; aliasurile contează ca brandul lor', () => {
    const parsed = parseList('brands', BrandSchema, doc('brands'))
    assert.deepEqual([parsed.ok, parsed.issues.length], [true, 0])
    const b = trackedBrands(parsed.items, 'https://lavazza.com')
    assert.equal(b.ownDomain, 'nike.com')
    assert.deepEqual(b.competitors.map((c) => [c.domain, [...c.ids]]), [['adidas.com', ['4', '5']]])
    assert.deepEqual(b.notes, [])
  })

  test('întrebările: id ca text, subiectul ca grup cu prefix, semnul de brand al furnizorului, fel „ai_prompt”', () => {
    const page = parsePage('prompts', PromptSchema, doc('prompts'))
    assert.deepEqual([page.ok, page.total, page.items.length, page.issues.length], [true, 194, 1, 0])
    const n = normalizePrompts(page.items, P, HASH)
    assert.deepEqual(n.rows.map((r) => [r.keyword_id, r.kind, r.group_ids, r.is_branded, r.status, r.campaign_id, r.schema_version]), [['477111', 'ai_prompt', ['sv-112593'], false, 'active', PROJECT, SEVISIBLE_SCHEMA_VERSION]])
    assert.match(String(n.rows[0]!.keyword), /document automation/)
    assert.equal(n.groupOf.get('477111'), 'sv-112593')
  })

  test('răspunsurile: câte unul pe platformă și zi; detaliul dă citările și brandurile', () => {
    const page = parsePage('results', ResultSchema, doc('results'))
    assert.deepEqual([page.ok, page.total, page.items.length, page.issues.length], [true, 25, 2, 0])
    const picked = chooseResults('1', page.items, { start: '2023-12-15', end: '2023-12-15' })
    assert.deepEqual(picked.chosen.map((c) => [c.engine, c.surface, c.day, c.resultId]), [
      ['openai', 'ai_search', '2023-12-15', '0199f3a2-7c1e-7d4a-9b2e-5f0c8a1d2e3f_48213_1'],
      ['gemini', 'ai_search', '2023-12-15', '0199f3a2-7c1e-7d4a-9b2e-5f0c8a1d2e3f_48213_2'],
    ])
    assert.deepEqual([picked.extra, picked.issues.length], [0, 0])
    const detail = parseObject('result', ResultDetailSchema, doc('result-detail'))
    assert.ok(detail.ok)
    const rows = answerRows(picked.chosen[0]!, detail.value, { ...CTX, ownDomain: 'lavazza.com', competitors: [{ domain: 'illy.com', ids: new Set(['2']) }, { domain: 'folgers.com', ids: new Set(['4']) }], groupOf: new Map() })
    const a = rows.answer
    // Poziția documentată e 1.5: nu e un loc întreg, deci nu se scrie; valoarea primită rămâne.
    assert.deepEqual([a.status, a.my_brand_present, a.any_brand_present, a.rank, a.rank_original, a.sentiment, a.crawl_at, a.keyword_id, a.engine, a.device, a.era, a.content_format, a.window_days], ['brand_present', true, true, null, '1.5', 'positive', '2023-12-15', '1', 'openai', 'none', 'question', 'markdown', 1])
    assert.deepEqual(a.citations, ['https://example.com/coffee-review', 'https://coffeeblog.com/best-brands'])
    assert.deepEqual(rows.citations.map((c) => [c.url, c.position, c.is_own_domain, 'campaign_id' in c]), [['https://example.com/coffee-review', 1, false, false], ['https://coffeeblog.com/best-brands', 2, false, false]])
    assert.deepEqual(rows.observations.map((o) => [o.observed_domain, o.is_own_brand, o.present, o.status]), [['lavazza.com', true, true, 'brand_present'], ['illy.com', false, true, 'brand_present'], ['folgers.com', false, false, 'brand_absent']])
  })
})

describe('regulile de normalizare SE Visible', () => {
  const one = (o: Record<string, unknown>, detail: Parameters<typeof answerRows>[1] = { urls: [], brands: [] }) => answerRows(pick([result(101, 'chatgpt', '2026-12-19', o)]).chosen[0]!, detail, CTX)

  test('prezența brandului: poziția 0 = absent (documentat); lipsă, negativă sau text = necunoscut, niciodată „absent”', () => {
    const state = (o: Record<string, unknown>) => {
      const { status, my_brand_present, rank, rank_original } = one(o).answer
      return [status, my_brand_present, rank, rank_original]
    }
    assert.deepEqual(state({ avg_position: 2 }), ['brand_present', true, 2, '2'])
    assert.deepEqual(state({ avg_position: '3' }), ['brand_present', true, 3, '3'])
    assert.deepEqual(state({ avg_position: 2.5 }), ['brand_present', true, null, '2.5'])
    assert.deepEqual(state({ avg_position: 0 }), ['brand_absent', false, null, '0'])
    assert.deepEqual(state({ avg_position: undefined }), ['technical_error', null, null, null])
    assert.deepEqual(state({ avg_position: null }), ['technical_error', null, null, 'null'])
    assert.deepEqual(state({ avg_position: -1 }), ['technical_error', null, null, '-1'])
    assert.deepEqual(state({ avg_position: 'n/a' }), ['technical_error', null, null, 'n/a'])
  })

  test('un răspuns fără text e o eroare tehnică: fără citări, fără prezențe, fără sentiment', () => {
    for (const text of ['', '   ', null, '<script>x()</script>']) {
      const r = one({ text }, { urls: ['https://exemplu.ro/a'], brands: [{ brand_id: 4 }] })
      assert.deepEqual([r.answer.status, r.answer.content, r.answer.my_brand_present, r.answer.any_brand_present, r.answer.sentiment, r.answer.citations, r.citations.length, r.observations.length], ['technical_error', null, null, null, null, [], 0, 0])
      assert.equal(needsDetail(result(101, 'chatgpt', '2026-12-19', { text })), false)
    }
  })

  test('textul afișat nu are HTML sau linkuri javascript:; originalul rămâne cum a venit', () => {
    const text = 'Bun <b>venit</b><script>alert(1)</script> [aici](javascript:alert(1)) și [acolo](https://exemplu.ro).'
    const r = one({ text })
    assert.equal(r.answer.content, 'Bun venit [aici](#) și [acolo](https://exemplu.ro).')
    assert.deepEqual(r.original, { raw_content: text, raw_format: 'markdown' })
    assert.equal(sanitizeContent('a'.repeat(10), 4), 'aaaa')
  })

  test('citările: doar adrese http(s), o dată fiecare, în ordinea primită; domeniul propriu include subdomeniile', () => {
    const r = one({}, { urls: ['https://blog.exemplu.ro/a', 'ftp://x.ro/a', 42, 'https://rival.ro/b', 'https://blog.exemplu.ro/a', 'https://nuexemplu.ro/c'], brands: [] })
    assert.deepEqual(r.citations.map((c) => [c.position, c.url, c.is_own_domain]), [[1, 'https://blog.exemplu.ro/a', true], [2, 'https://rival.ro/b', false], [3, 'https://nuexemplu.ro/c', false]])
    assert.deepEqual(r.citations.map((c) => [c.tenant_id, c.brand_id, c.source_id, c.engine, c.keyword_id, c.crawl_at, c.device]), Array(3).fill([T1, B1, CONN, 'openai', '101', '2026-12-19', 'none']))
  })

  test('competitorii: prezenți după brand sau alias; fără poziție și fără sentiment (nu sunt date)', () => {
    const r = one({ avg_position: 0 }, { urls: [], brands: [{ brand_id: 5 }] })
    assert.deepEqual(r.observations.map((o) => [o.observed_domain, o.is_own_brand, o.present, o.status, o.rank, o.rank_original, o.sentiment, o.attributed_group_id, o.any_brand_present]), [
      ['exemplu.ro', true, false, 'brand_absent', null, '0', 'positive', 'sv-2', true],
      ['rival.ro', false, true, 'brand_present', null, null, null, 'sv-2', true],
    ])
    // Fără branduri în răspuns, competitorul e absent (nu necunoscut): răspunsul a fost citit.
    assert.deepEqual(one({ has_mentions: false, has_urls: false }, null).observations.map((o) => o.present), [true, false])
    assert.equal(one({ sentiment: 'mixed' }).answer.sentiment, null)
  })

  test('brandurile fără domeniu sau cu domeniul altui brand nu se pot lega: se raportează', () => {
    const b = trackedBrands([
      { id: 1, title: 'Exemplu', domain: null, is_primary: true },
      { id: 4, title: 'Rival', domain: 'WWW.Rival.ro' },
      { id: 6, title: 'Fără domeniu', domain: null },
      { id: 7, title: 'Rival 2', domain: 'https://rival.ro/' },
      { id: 8, title: 'Tot noi', domain: 'exemplu.ro' },
    ], 'https://www.exemplu.ro/')
    assert.equal(b.ownDomain, 'exemplu.ro', 'fără domeniu la brandul principal, rămâne cel al proiectului')
    assert.deepEqual(b.competitors.map((c) => c.domain), ['rival.ro'])
    assert.equal(b.notes.length, 3)
    assert.equal(trackedBrands([], 'nu e domeniu').ownDomain, null)
  })

  test('un răspuns pe întrebare, platformă și zi: prima rulare a zilei; restul se numără', () => {
    const p = pick([
      result(101, 'chatgpt', '2026-12-19', { id: 'c', request_number: 3 }),
      result(101, 'chatgpt', '2026-12-19', { id: 'a', request_number: 1, created_at: '2026-12-19 12:00:00' }),
      result(101, 'chatgpt', '2026-12-19', { id: 'b', request_number: 1, created_at: '2026-12-19 09:00:00' }),
      result(101, 'google_ai_overview', '2026-12-19', { id: 'd' }),
      result(101, 'copilot', '2026-12-19', { id: 'e' }),
      result(101, 'google_ai_mode', '2026-12-19', { id: 'f' }),
      result(101, 'chatgpt', '2026-11-30', { id: 'g' }),
      result(101, 'chatgpt', '2026-12-19', { id: 'rău/id' }),
      result(101, 'chatgpt', '2026-12-19', { id: 'h', created_at: 'ieri' }),
    ])
    assert.deepEqual(p.chosen.map((c) => [c.resultId, c.engine, c.surface]), [['b', 'openai', 'ai_search'], ['d', 'google_ai_overview', 'ai_overview']])
    assert.deepEqual([p.extra, [...p.unsupported], p.issues.length], [2, [['copilot', 1], ['google_ai_mode', 1]], 2])
  })

  test('amprenta unui răspuns se schimbă doar cu câmpurile folosite', () => {
    const base = result(101, 'chatgpt', '2026-12-19')
    assert.equal(resultHash(base), resultHash({ ...base, tops: [{ brand_id: 1 }], sources_count: 3 }))
    assert.notEqual(resultHash(base), resultHash({ ...base, sentiment: 'negative' }))
    assert.notEqual(resultHash(base), resultHash({ ...base, text: 'alt text' }))
    assert.match(resultHash(base), /^[0-9a-f]{64}$/)
  })

  test('subiectele și întrebările invalide se sar, cu motiv; pagina fără `items` e respinsă', () => {
    assert.deepEqual(normalizeTopics({ project: { id: PROJECT }, topics: [{ id: 'x', title: 'A' }, { id: 3, title: ' ' }, { id: 4, title: ' Tuse ' }] }, P, HASH).rows.map((r) => [r.group_id, r.name]), [['sv-4', 'Tuse']])
    const n = normalizePrompts([{ id: 'abc', prompt: 'x' }, { id: 5, prompt: '  ' }, { id: 6, prompt: 'fără subiect', topic_id: null }], P, HASH)
    assert.deepEqual([n.rows.map((r) => [r.keyword_id, r.group_ids, r.is_branded]), n.issues.length], [[['6', [], null]], 2])
    assert.equal(parsePage('prompts', PromptSchema, []).ok, false)
    assert.equal(parsePage('prompts', PromptSchema, { items: 'x' }).ok, false)
  })

  test('loturile de scriere se împart după mărime', () => {
    const rows = [{ a: 'x'.repeat(60) }, { a: 'y'.repeat(60) }, { a: 'z'.repeat(300) }, { a: 'w' }]
    assert.deepEqual(batches(rows, 500, 160).map((b) => b.length), [2, 1, 1])
    assert.deepEqual(batches(rows, 1, 10_000).map((b) => b.length), [1, 1, 1, 1])
  })
})

describe('colectarea SE Visible', () => {
  test('un brand: întrebări, răspunsuri, citări și prezențe, doar pentru zile de după arhivă', async () => {
    const { db, validations, refreshes } = setup()
    const { outcomes, calls } = await run(db)
    assert.equal(outcomes.length, 1)
    const o = outcomes[0]!
    assert.deepEqual([o.status, o.source, o.brand_id, o.connection_id], ['succeeded', 'sevisible', B1, CONN])
    assert.deepEqual(real(o.errors), [])

    // Cererile: cheia în antet, niciodată în URL. 1 a contului + 5 ale proiectului + 2 liste de răspunsuri + 4 detalii.
    assert.equal(calls.length, 12)
    for (const c of calls) {
      assert.equal((c.init?.headers as Record<string, string>).Authorization, `Token ${TOKEN}`)
      assert.ok(!c.url.includes(TOKEN))
      assert.ok(c.url.startsWith('https://api.seranking.com/v1/se-visible/'))
    }
    const list = new URL(calls.find((c) => c.url.includes('/prompts/101/results?'))!.url)
    assert.deepEqual([list.searchParams.get('date_range[0][from]'), list.searchParams.get('date_range[0][to]'), list.searchParams.getAll('model_types[]'), list.searchParams.get('location_ids[]')], ['2026-12-18', '2026-12-19', ['chatgpt', 'google_gemini'], null])
    // Lista platformelor se trimite cu paranteze; cheia repetată fără paranteze e respinsă de SE Visible cu 422 (30 dec. 2026).
    assert.deepEqual([list.searchParams.getAll('model_types'), list.search.includes('model_types%5B%5D=chatgpt&model_types%5B%5D=google_gemini')], [[], true])
    // Detaliul se cere doar unde există citări sau branduri: nu și pentru răspunsul gol al întrebării 102.
    assert.deepEqual(detailCalls(calls).map((c) => decodeURIComponent(new URL(c.url).pathname.split('/').pop()!)), [
      'r_101_google_gemini_2026-12-18', 'r_101_chatgpt_2026-12-18', 'r_101_google_gemini_2026-12-19', 'r_101_chatgpt_2026-12-19',
    ])

    // Subiectele ca grupuri și întrebările ca „ai_prompt”.
    assert.deepEqual(own(db, 'keyword_groups').map((g) => [g.group_id, g.name, g.campaign_id]), [['sv-1', 'Default', PROJECT], ['sv-2', 'Durere', PROJECT]])
    assert.deepEqual(own(db, 'keywords').map((k) => [k.keyword_id, k.keyword, k.kind, k.group_ids, k.is_branded, k.status]), [
      ['101', 'care e cel mai bun analgezic?', 'ai_prompt', ['sv-2'], false, 'active'], ['102', 'exemplu forte prospect', 'ai_prompt', ['sv-1'], true, 'active'],
    ])

    // Răspunsurile: 2 zile × 2 platforme pentru întrebarea 101, plus răspunsul gol al întrebării 102. Nimic din 17 dec. (arhiva).
    const answers = own(db, 'ai_answers')
    assert.equal(answers.length, 5)
    assert.ok(answers.every((a) => String(a.crawl_at) >= '2026-12-18' && a.tenant_id === T1 && a.brand_id === B1 && a.campaign_id === PROJECT && a.device === 'none'))
    const answer = (engine: string, id: string, day: string) => answers.find((a) => a.engine === engine && a.keyword_id === id && a.crawl_at === day)!
    const gpt = answer('openai', '101', '2026-12-19')
    assert.deepEqual([gpt.status, gpt.my_brand_present, gpt.rank, gpt.sentiment, gpt.surface, gpt.attributed_group_id, gpt.citations], ['brand_present', true, 1, 'positive', 'ai_search', 'sv-2', ['https://exemplu.ro/pagina', 'https://www.rival.ro/x']])
    const gemini = answer('gemini', '101', '2026-12-19')
    assert.deepEqual([gemini.status, gemini.my_brand_present, gemini.rank, gemini.sentiment, gemini.citations], ['brand_absent', false, null, null, []])
    const empty = answer('openai', '102', '2026-12-19')
    assert.deepEqual([empty.status, empty.content, empty.my_brand_present, empty.attributed_group_id], ['technical_error', null, null, 'sv-1'])
    assert.equal(db.tables.ai_answers!.filter((a) => a.source_id === OLD).length, 2, 'arhiva rămâne neatinsă')

    // Citările: două pe răspunsul ChatGPT (dublura și linkul javascript: nu intră).
    assert.deepEqual(own(db, 'ai_citations').filter((c) => c.crawl_at === '2026-12-19').map((c) => [c.engine, c.url, c.position, c.is_own_domain]), [
      ['openai', 'https://exemplu.ro/pagina', 1, true], ['openai', 'https://www.rival.ro/x', 2, false],
    ])
    // Prezențele: brandul și competitorul cu domeniu, pe fiecare răspuns valid (4), nu și pe cel gol.
    const obs = own(db, 'ai_brand_observations')
    assert.equal(obs.length, 8)
    assert.deepEqual(obs.filter((x) => x.crawl_at === '2026-12-19').map((x) => [x.engine, x.observed_domain, x.is_own_brand, x.present]), [
      ['gemini', 'exemplu.ro', true, false], ['gemini', 'rival.ro', false, true], ['openai', 'exemplu.ro', true, true], ['openai', 'rival.ro', false, true],
    ])
    // Originalele: textul primit, legat de răspunsul lui; răspunsul gol nu are original.
    assert.equal(db.tables.ai_answer_originals!.length, 4)
    assert.ok(db.tables.ai_answer_originals!.every((x) => x.tenant_id === T1 && x.brand_id === B1 && answers.some((a) => a.id === x.answer_id)))

    // Rularea: sursa, perioada, acoperirea din zilele verificate de furnizor, totalurile zilnice pregătite.
    const sync = db.tables.sync_runs![0]!
    assert.deepEqual([sync.source, sync.status, sync.period_start, sync.period_end, sync.rows_written, sync.source_connection_id], ['sevisible', 'succeeded', '2026-12-18', '2026-12-19', 2 + 2 + 4 + 8 + 5, CONN])
    assert.deepEqual(sync.coverage, { ai_answers: { expected_days: 2, covered_days: 2, coverage: 1 } })
    assert.deepEqual(refreshes, [{ p_tenant_id: T1, p_brand_id: B1, p_max_days: 7 }])
    assert.deepEqual(db.tables.provider_api_calls!.map((c) => [c.source_connection_id, c.brand_id, c.calls]), [[CRED, null, 1], [CONN, B1, 11]])
    assert.deepEqual(validations, [{ p_connection_id: CRED, p_ok: true }])
    const n = notes(o.errors)
    assert.ok(n.some((x) => /zilele până la 2026-12-17 rămân din arhiva sursei vechi/.test(x)))
    assert.ok(n.some((x) => /platforme din afara produsului, necolectate: google_ai_mode/.test(x)))
    assert.ok(n.some((x) => /„Fără domeniu” nu are domeniu/.test(x)))
    assert.ok(!JSON.stringify([outcomes, db.tables.sync_runs]).includes(TOKEN), 'cheia nu ajunge în rezultate sau în sync_runs')
  })

  test('a doua rulare nu cere niciun detaliu și nu rescrie răspunsurile; fereastra scade de la 30 la 14 zile', async () => {
    const { db, refreshes } = setup({ tables: { ai_answers: [] } })
    const first = await run(db)
    const from = (calls: Array<{ url: string }>) => new URL(calls.find((c) => c.url.includes('/prompts/101/results?'))!.url).searchParams.get('date_range[0][from]')
    assert.equal(from(first.calls), '2026-11-20')
    assert.equal(detailCalls(first.calls).length, 6)
    const counts = () => ['keywords', 'keyword_groups', 'ai_answers', 'ai_citations', 'ai_brand_observations', 'ai_answer_originals'].map((t) => db.tables[t]!.length)
    const before = counts()
    assert.deepEqual(before, [2, 2, 7, 6, 12, 6])
    const upsertsBefore = db.log.filter((l) => l.op === 'upsert' && l.table === 'ai_answers').length
    const second = await run(db)
    assert.equal(from(second.calls), '2026-12-06')
    assert.equal(detailCalls(second.calls).length, 0)
    assert.deepEqual(counts(), before)
    assert.equal(db.log.filter((l) => l.op === 'upsert' && l.table === 'ai_answers').length, upsertsBefore, 'niciun răspuns nu se rescrie')
    assert.equal(second.outcomes[0]!.status, 'succeeded')
    assert.equal(second.outcomes[0]!.rows_written, 4, 'doar subiectele și întrebările')
    assert.deepEqual(db.tables.sync_runs![1]!.coverage, { ai_answers: { expected_days: 4, covered_days: 3, coverage: 0.75 } })
    assert.equal(refreshes.length, 1, 'totalurile se pregătesc doar când s-au scris răspunsuri')
  })

  test('un răspuns schimbat de furnizor (sentimentul vine mai târziu) se recitește, doar el', async () => {
    const { db } = setup()
    await run(db)
    const later = routes({ results: (_u, m) => json({ items: resultsOf(Number(m[1])).map((r) => (r.id === 'r_101_google_gemini_2026-12-19' ? { ...r, avg_position: 2, sentiment: 'negative' } : r)), total: 6 }) })
    const second = await run(db, later)
    assert.deepEqual(detailCalls(second.calls).map((c) => new URL(c.url).pathname.split('/').pop()), ['r_101_google_gemini_2026-12-19'])
    const a = own(db, 'ai_answers').find((x) => x.engine === 'gemini' && x.crawl_at === '2026-12-19')!
    assert.deepEqual([a.status, a.rank, a.sentiment], ['brand_present', 2, 'negative'])
    assert.equal(own(db, 'ai_answers').length, 5)
    assert.equal(own(db, 'ai_brand_observations').length, 8)
  })

  test('arhiva acoperă deja ziua de ieri: întrebările se actualizează, niciun răspuns nu se cere', async () => {
    const { db } = setup({ tables: { ai_answers: [archiveAnswer('2026-12-19')] } })
    const { outcomes, calls } = await run(db)
    assert.equal(outcomes[0]!.status, 'succeeded')
    assert.equal(calls.filter((c) => c.url.includes('/results')).length, 0)
    assert.deepEqual([own(db, 'keywords').length, own(db, 'ai_answers').length], [2, 0])
    assert.ok(notes(outcomes[0]!.errors).some((n) => /nicio zi nouă de scris încă/.test(n)))
    assert.equal(db.tables.sync_runs![0]!.coverage ?? null, null)
  })

  test('ultima zi a arhivei se ia și din citări și prezențe; arhiva altui brand sau client nu contează', async () => {
    const foreign = [archiveAnswer('2026-12-19', { brand_id: B2 }), archiveAnswer('2026-12-19', { tenant_id: T2, brand_id: B3 })]
    const { db } = setup({ tables: { ai_answers: foreign, ai_brand_observations: [archiveAnswer('2026-12-18', { observed_domain: 'x.ro' })] } })
    const { calls } = await run(db)
    assert.equal(new URL(calls.find((c) => c.url.includes('/prompts/101/results?'))!.url).searchParams.get('date_range[0][from]'), '2026-12-19')
    assert.deepEqual([...new Set(own(db, 'ai_answers').map((a) => a.crawl_at))], ['2026-12-19'])
  })

  test('o întrebare scoasă din proiect devine arhivată; cuvintele altei surse nu se ating', async () => {
    const other = { tenant_id: T1, brand_id: B1, source_id: OLD, keyword_id: '900', keyword: 'vechi', status: 'active' }
    const gone = { tenant_id: T1, brand_id: B1, source_id: CONN, keyword_id: '555', keyword: 'scoasă', kind: 'ai_prompt', status: 'active' }
    const { db } = setup({ tables: { keywords: [other, gone] } })
    const { outcomes } = await run(db)
    const status = (id: string) => db.tables.keywords!.find((k) => k.keyword_id === id)!.status
    assert.deepEqual([status('555'), status('900'), status('101')], ['archived', 'active', 'active'])
    assert.ok(notes(outcomes[0]!.errors).some((n) => /1 întrebare nu mai e în proiect/.test(n)))
  })

  test('proiect săptămânal: trei răspunsuri în aceeași zi, se ține primul și se spune câte au rămas', async () => {
    const weekly = routes({
      results: (_u, m) => {
        const items = Number(m[1]) === 101 ? [3, 1, 2].map((n) => result(101, 'chatgpt', '2026-12-19', { id: `w${n}`, request_number: n, avg_position: n })) : []
        return json({ items, total: items.length })
      },
    })
    const { db } = setup()
    const { outcomes } = await run(db, weekly)
    assert.deepEqual(own(db, 'ai_answers').map((a) => [a.keyword_id, a.rank]), [['101', 1]])
    assert.ok(notes(outcomes[0]!.errors).some((n) => /2 răspunsuri în plus nu au fost salvate/.test(n)))
  })

  // Rularea reală din 30 dec. 2026: proiecte abia adăugate, prima verificare în ziua rulării; lista de răspunsuri a fost
  // refuzată cu 400, „No checks found for the given date range”.
  test('proiect fără verificări în fereastră: nicio cerere de răspunsuri, nicio eroare, o notă; întrebările se scriu', async () => {
    const refused = () => json({ message: 'No checks found for the given date range' }, 400)
    for (const [check_dates, check, expected] of [
      [[], undefined, /nu are verificări între 2026-12-18 și 2026-12-19; proiectul nu a fost verificat încă/],
      [['2026-11-02'], undefined, /nu are verificări între 2026-12-18 și 2026-12-19; ultima zi verificată: 2026-11-02$/],
      [['2026-12-20'], { processed_percent: 40 }, /ultima zi verificată: 2026-12-20 \(verificarea de azi: 40% procesat; se colectează după ce se încheie\)/],
    ] as const) {
      const { db } = setup()
      const { outcomes, calls } = await run(db, routes({ project: json({ ...DETAILS, check_dates, check }), results: refused }))
      const o = outcomes[0]!
      assert.deepEqual([o.status, o.errors.filter((e) => e.code !== 'parser_note')], ['succeeded', []])
      assert.equal(calls.filter((c) => c.url.includes('/results')).length, 0)
      assert.ok(notes(o.errors).some((n) => expected.test(n)), notes(o.errors).join(' | '))
      assert.deepEqual([own(db, 'keywords').filter((k) => k.kind === 'ai_prompt').length, own(db, 'ai_answers').length], [2, 0])
    }
    // Zilele verificate lipsesc din răspuns: nu se știe, deci răspunsurile se cer ca înainte, iar refuzul rămâne eroare.
    const unknown = setup()
    const r = await run(unknown.db, routes({ project: json({ ...DETAILS, check_dates: null }), results: refused }))
    assert.deepEqual([r.outcomes[0]!.status, r.outcomes[0]!.errors.filter((e) => e.code !== 'parser_note').map((e) => e.code)], ['partial', ['bad_request']])
  })

  test('ziua de azi intră doar când SE Visible o declară încheiată (zi verificată, proiect `success`, 100%)', async () => {
    const TODAY = '2026-12-20'
    const withToday = (o: Record<string, unknown>) =>
      routes({
        project: json({ ...DETAILS, check_dates: [...DETAILS.check_dates, TODAY], ...o }),
        results: (_u, m) => {
          const items = Number(m[1]) === 101 ? [result(101, 'chatgpt', '2026-12-19'), result(101, 'chatgpt', TODAY)] : []
          return json({ items, total: items.length })
        },
      })
    const to = (calls: Array<{ url: string }>) => new URL(calls.find((c) => c.url.includes('/prompts/101/results?'))!.url).searchParams.get('date_range[0][to]')

    const done = setup()
    const finished = await run(done.db, withToday({ check: { processed_percent: 100 } }))
    assert.equal(to(finished.calls), TODAY)
    assert.deepEqual(own(done.db, 'ai_answers').map((a) => a.crawl_at).sort(), ['2026-12-19', TODAY])
    assert.equal(done.db.tables.sync_runs![0]!.period_end, TODAY)
    assert.ok(notes(finished.outcomes[0]!.errors).some((n) => /verificarea de azi \(2026-12-20\) e încheiată/.test(n)))

    for (const o of [{ check: { processed_percent: 99 } }, { check: undefined }, { check: { processed_percent: 100 }, project: { ...DETAILS.project, status: 'processing' } }, { check: { processed_percent: 100 }, check_dates: DETAILS.check_dates }]) {
      const { db } = setup()
      const r = await run(db, withToday(o))
      assert.equal(to(r.calls), '2026-12-19', JSON.stringify(o))
      assert.deepEqual(own(db, 'ai_answers').map((a) => a.crawl_at), ['2026-12-19'], 'răspunsul de azi nu se scrie cât verificarea nu e încheiată')
      assert.equal(db.tables.sync_runs![0]!.period_end, '2026-12-19')
    }
  })

  // Decizia CF-31 (30 dec. 2026): patru proiecte noi au rămas ore întregi la 95–97% procesat; la cerere, ziua se ia așa cum e.
  test('la cerere, ziua de azi intră și cu verificarea în curs: notă, zi neacoperită, completată la rularea următoare', async () => {
    const TODAY = '2026-12-20'
    const todays = [result(101, 'chatgpt', TODAY)]
    const inProgress = (check_dates: string[], percent = 95) =>
      routes({
        project: json({ ...DETAILS, check_dates, check: { processed_percent: percent } }),
        results: (_u, m) => {
          const items = Number(m[1]) === 101 ? todays : []
          return json({ items, total: items.length })
        },
      })
    const to = (calls: Array<{ url: string }>) => new URL(calls.find((c) => c.url.includes('/prompts/101/results?'))!.url).searchParams.get('date_range[0][to]')

    // Proiect nou: singura zi verificată e cea de azi, în curs.
    const { db } = setup()
    const first = await run(db, inProgress([TODAY]), undefined, true)
    const o = first.outcomes[0]!
    assert.deepEqual([o.status, real(o.errors)], ['succeeded', []])
    assert.equal(to(first.calls), TODAY)
    assert.deepEqual(own(db, 'ai_answers').map((a) => [a.crawl_at, a.engine]), [[TODAY, 'openai']])
    assert.ok(notes(o.errors).some((n) => /ziua de azi \(2026-12-20\) e colectată parțial, la cerere: 95% procesat în SE Visible; se completează la rulările următoare/.test(n)), notes(o.errors).join(' | '))
    const runs = db.tables.sync_runs!
    assert.equal(runs[runs.length - 1]!.period_end, TODAY)
    assert.deepEqual(runs[runs.length - 1]!.coverage, { ai_answers: { expected_days: 1, covered_days: 0, coverage: 0 } }, 'ziua parțială nu se numără ca acoperită')

    // Rularea următoare, cu verificarea încheiată: apare și răspunsul care lipsea, fără dubluri.
    todays.push(result(101, 'google_gemini', TODAY, { avg_position: 0, sentiment: null, has_urls: false }))
    await run(db, inProgress([TODAY], 100))
    assert.deepEqual(own(db, 'ai_answers').map((a) => [a.crawl_at, a.engine]).sort(), [[TODAY, 'gemini'], [TODAY, 'openai']])
    assert.deepEqual(runs[runs.length - 1]!.coverage, { ai_answers: { expected_days: 1, covered_days: 1, coverage: 1 } })

    // Fără cerere, aceeași zi în curs nu se atinge; cu cerere, dar cu ziua neîncepută, la fel.
    for (const [dates, ask] of [[[TODAY], false], [[], true]] as const) {
      const other = setup()
      const r = await run(other.db, inProgress([...dates]), undefined, ask)
      assert.equal(r.calls.filter((c) => c.url.includes('/results')).length, 0)
      assert.equal(own(other.db, 'ai_answers').length, 0)
      assert.equal(other.db.tables.sync_runs![0]!.period_end, '2026-12-19')
    }
  })

  test('fluxul zilnic: ziua în curs se poate cere doar la o rulare manuală', () => {
    const workflow = readFileSync(new URL('../../.github/workflows/sevisible-daily.yml', import.meta.url), 'utf8')
    assert.match(workflow, /include_today:\n\s+description: 'Doar manual[^\n]+\n\s+type: boolean\n\s+default: false/)
    assert.ok(workflow.includes("SEVISIBLE_INCLUDE_TODAY_IN_PROGRESS: ${{ github.event_name == 'workflow_dispatch' && format('{0}', inputs.scheduled) != 'true' && format('{0}', inputs.include_today) == 'true' }}"))
  })

  test('mai multe locații: se colectează doar prima, cu notă', async () => {
    const second = '1b2c3d4e-5f60-4718-9a2b-3c4d5e6f7081'
    const f = routes({ locations: json({ locations: [{ id: LOCATION, country_code: 'RO' }, { id: second, country_code: 'MD' }] }) })
    const { db } = setup()
    const { outcomes, calls } = await run(db, f)
    assert.deepEqual(new URL(calls.find((c) => c.url.includes('/prompts/101/results?'))!.url).searchParams.getAll('location_ids[]'), [LOCATION])
    assert.ok(notes(outcomes[0]!.errors).some((n) => /proiectul are 2 locații; se colectează doar prima \(RO\)/.test(n)))
  })

  test('fără cheie, cu cheie invalidă sau la un client demonstrativ: not_connected, fără cereri și fără sync_run', async () => {
    for (const credential of [null, 'missing', 'invalid'] as const) {
      const { db } = setup({ credential })
      const { outcomes, calls } = await run(db)
      assert.deepEqual([outcomes.map((o) => o.status), calls.length, db.tables.sync_runs!.length], [['not_connected'], 0, 0])
      assert.match(outcomes[0]!.reason!, /cheie SE Ranking/)
    }
    const { db } = setup({ connections: [brandConn(CONN, DEMO, B1), { id: CRED_T2, tenant_id: DEMO, brand_id: null, provider: 'seranking_account', external_account_id: 'demo', status: 'active', credential_status: 'valid' }] })
    const { outcomes, calls } = await run(db)
    assert.deepEqual([outcomes.map((o) => o.status), calls.length, db.tables.sync_runs!.length, db.tables.ai_answers!.length], [['not_connected'], 0, 0, 2])
  })

  test('conexiuni care nu se colectează: fără brand, id de proiect care nu e UUID, al doilea proiect al aceluiași brand', async () => {
    const { db } = setup({ connections: [brandConn(CONN, T1, B1), brandConn(CONN_B2, T1, B1, PROJECT_2), brandConn('50000000-0000-0000-0000-0000000000d7', T1, null), brandConn('50000000-0000-0000-0000-0000000000d8', T1, B2, '123')] })
    const { outcomes } = await run(db)
    assert.deepEqual(outcomes.map((o) => [o.connection_id.slice(-2), o.status]).sort(), [['d2', 'succeeded'], ['d3', 'not_connected'], ['d7', 'not_connected'], ['d8', 'not_connected']])
    assert.deepEqual(outcomes.filter((o) => o.status === 'not_connected').map((o) => o.reason).sort(), ['brandul are deja o conexiune SE Visible activă; doar prima se colectează', 'conexiune SE Visible fără brand', 'id-ul proiectului SE Visible nu e un UUID'])
  })

  test('cheie greșită (401): rulare eșuată, cheia marcată invalidă; 403 (fără drept pe SE Visible) nu atinge cheia', async () => {
    const denied = setup()
    const r401 = await run(denied.db, routes({ projects: json({ message: 'Unauthenticated.', error_code: 'unauthenticated' }, 401) }))
    assert.deepEqual([r401.outcomes[0]!.status, r401.outcomes[0]!.errors.map((e) => e.code), r401.calls.length], ['failed', ['access_denied'], 1])
    assert.deepEqual(denied.validations, [{ p_connection_id: CRED, p_ok: false, p_error: 'HTTP 401' }])

    const forbidden = setup()
    const r403 = await run(forbidden.db, routes({ projects: json({ message: 'This action is unauthorized.' }, 403) }))
    assert.deepEqual([r403.outcomes[0]!.status, r403.outcomes[0]!.errors.map((e) => e.code), r403.calls.length], ['failed', ['access_denied'], 1])
    assert.deepEqual(forbidden.validations, [], 'cheia rămâne bună pentru SE Ranking')
    assert.equal(own(forbidden.db, 'ai_answers').length, 0)
  })

  test('lista proiectelor împachetată se citește la fel; o formă necunoscută oprește rularea și spune ce a venit, fără valori', async () => {
    const plain = setup()
    const base = await run(plain.db)
    for (const key of ['items', 'data', 'projects']) {
      const wrapped = setup()
      const r = await run(wrapped.db, routes({ projects: json({ [key]: [project(PROJECT), project(PROJECT_2, 'alt-site.ro')] }) }))
      assert.deepEqual([r.outcomes[0]!.status, own(wrapped.db, 'ai_answers').length], [base.outcomes[0]!.status, own(plain.db, 'ai_answers').length], key)
    }
    const odd = setup()
    const r = await run(odd.db, routes({ projects: json({ result: 'valoare-de-nearatat', count: 2 }) }))
    assert.deepEqual([r.outcomes[0]!.status, r.calls.length], ['failed', 1])
    assert.equal(r.outcomes[0]!.errors[0]!.message, 'Forma răspunsului projects s-a schimbat. Primit: obiect{result: string, count: number}.')
    assert.deepEqual(odd.validations, [])
  })

  test('proiect care nu e în cont: brandul lui eșuează, celălalt se colectează', async () => {
    const missing = '770e8400-e29b-41d4-a716-446655440000'
    const { db } = setup({ connections: [brandConn(CONN, T1, B1, missing), brandConn(CONN_B2, T1, B2, PROJECT_2.toUpperCase())] })
    const { outcomes, calls } = await run(db)
    assert.deepEqual(outcomes.map((o) => [o.brand_id, o.status, real(o.errors).map((e) => e.code)]), [[B1, 'failed', ['project_not_found']], [B2, 'succeeded', []]])
    assert.ok(calls.every((c) => !c.url.includes(missing)))
    assert.ok(calls.some((c) => c.url.includes(`/projects/${PROJECT_2}/prompts`)), 'UUID-ul se trimite cu litere mici')
    assert.ok(own(db, 'ai_answers', CONN_B2).every((a) => a.brand_id === B2 && a.campaign_id === PROJECT_2))
  })

  test('doi clienți: fiecare cu cheia lui, rândurile fiecăruia în clientul lui', async () => {
    const { db } = setup({
      connections: [brandConn(CONN, T1, B1), brandConn(CONN_T2, T2, B3, PROJECT_2), { id: CRED_T2, tenant_id: T2, brand_id: null, provider: 'seranking_account', external_account_id: 'cont2', status: 'active', credential_status: 'valid' }],
      tables: { ai_answers: [] },
    })
    const { outcomes, calls } = await run(db)
    assert.deepEqual(outcomes.map((o) => [o.tenant_id, o.brand_id, o.status]), [[T1, B1, 'succeeded'], [T2, B3, 'succeeded']])
    for (const c of calls) {
      const token = (c.init?.headers as Record<string, string>).Authorization
      assert.equal(token, c.url.includes(PROJECT_2) ? `Token ${TOKEN_T2}` : c.url.includes(PROJECT) ? `Token ${TOKEN}` : token)
    }
    assert.deepEqual([...new Set(calls.map((c) => (c.init?.headers as Record<string, string>).Authorization))], [`Token ${TOKEN}`, `Token ${TOKEN_T2}`])
    for (const table of ['keywords', 'keyword_groups', 'ai_answers', 'ai_citations', 'ai_brand_observations', 'ai_answer_originals']) {
      assert.ok(db.tables[table]!.length > 0, table)
      assert.ok(db.tables[table]!.every((r) => (r.tenant_id === T1 && r.brand_id === B1) || (r.tenant_id === T2 && r.brand_id === B3)), table)
    }
    assert.ok(own(db, 'ai_answers', CONN_T2).every((a) => a.tenant_id === T2 && a.brand_id === B3))
  })

  test('un detaliu care eșuează: răspunsul lui nu se scrie deloc, rularea e parțială și rularea următoare îl ia', async () => {
    const broken = routes({ result: (_u, m) => (decodeURIComponent(m[2]!) === 'r_101_chatgpt_2026-12-19' ? json({ message: 'boom' }, 404) : json(detailOf(decodeURIComponent(m[2]!)))) })
    const { db } = setup()
    const first = await run(db, broken)
    assert.deepEqual([first.outcomes[0]!.status, real(first.outcomes[0]!.errors).map((e) => [e.code, e.dimension])], ['partial', [['unexpected_status', 'result']]])
    assert.equal(own(db, 'ai_answers').length, 4)
    assert.equal(own(db, 'ai_citations').filter((c) => c.crawl_at === '2026-12-19').length, 0)
    assert.deepEqual(db.tables.sync_runs![0]!.coverage, { ai_answers: { expected_days: 2, covered_days: 1, coverage: 0.5 } })
    const second = await run(db)
    assert.equal(second.outcomes[0]!.status, 'succeeded')
    assert.equal(detailCalls(second.calls).length, 1)
    assert.equal(own(db, 'ai_answers').length, 5)
  })

  test('plafonul de cereri: zilele vechi întâi, restul rămâne pentru rularea următoare', async () => {
    const { db } = setup()
    // 1 + 5 + 2 liste + 2 detalii = 10 cereri: încap doar detaliile zilei de 18 dec.
    const first = await run(db, routes(), 10)
    assert.deepEqual([first.outcomes[0]!.status, real(first.outcomes[0]!.errors).map((e) => e.code)], ['partial', ['budget_exhausted']])
    assert.deepEqual([...new Set(own(db, 'ai_answers').map((a) => a.crawl_at))], ['2026-12-18'])
    assert.deepEqual(db.tables.sync_runs![0]!.coverage, { ai_answers: { expected_days: 2, covered_days: 1, coverage: 0.5 } })
    const second = await run(db)
    assert.equal(second.outcomes[0]!.status, 'succeeded')
    assert.equal(own(db, 'ai_answers').length, 5)
    assert.equal(detailCalls(second.calls).length, 2)
  })

  test('aceeași eroare pe mai multe întrebări se raportează o dată, cu numărul de apariții', async () => {
    const { db } = setup()
    const { outcomes } = await run(db, routes({ results: json({ message: 'nu' }, 400) }))
    const errors = real(outcomes[0]!.errors)
    assert.equal(errors.length, 1)
    assert.match(errors[0]!.message, /\(de 2 ori\)$/)
    // Întrebările s-au scris, deci rularea e parțială; acoperirea nu se poate spune.
    assert.equal(outcomes[0]!.status, 'partial')
    assert.equal(db.tables.sync_runs![0]!.coverage ?? null, null)
  })

  test('nicio platformă a produsului în proiect: întrebările se scriu, rularea spune ce lipsește', async () => {
    const { db } = setup()
    const { outcomes, calls } = await run(db, routes({ engines: json([{ engine_type: 'copilot' }, { engine_type: 'google_ai_mode' }]) }))
    assert.deepEqual([outcomes[0]!.status, real(outcomes[0]!.errors).map((e) => e.code)], ['partial', ['no_supported_engine']])
    assert.equal(calls.filter((c) => c.url.includes('/results')).length, 0)
    assert.deepEqual([own(db, 'keywords').length, own(db, 'ai_answers').length], [2, 0])
  })

  test('răspuns cu altă formă la întrebări sau fără domeniu valid: rulare eșuată, nimic scris, nimic arhivat', async () => {
    const existing = { tenant_id: T1, brand_id: B1, source_id: CONN, keyword_id: '555', keyword: 'veche', kind: 'ai_prompt', status: 'active' }
    for (const [override, code] of [[{ prompts: json([{ id: 1 }]) }, 'invalid_payload'], [{ brands: json([]), project: json({ ...DETAILS, project: { ...DETAILS.project, domain: 'fără domeniu' } }) }, 'invalid_domain']] as const) {
      const { db } = setup({ tables: { keywords: [{ ...existing }] } })
      const { outcomes } = await run(db, routes(override))
      assert.deepEqual([outcomes[0]!.status, real(outcomes[0]!.errors).map((e) => e.code)], ['failed', [code]])
      assert.deepEqual([db.tables.keywords!.map((k) => k.status), own(db, 'ai_answers').length, own(db, 'keyword_groups').length], [['active'], 0, 0])
    }
  })

  test('originalele care nu se pot scrie nu opresc rularea: răspunsurile rămân, eroarea se raportează', async () => {
    const { db } = setup()
    const upsert = db.upsert.bind(db)
    db.upsert = (async (table: string, rows: Array<Record<string, unknown>>, key: string[]) => {
      if (table === 'ai_answer_originals') throw new DbError('57014 statement timeout', 500)
      return upsert(table, rows, key)
    }) as typeof db.upsert
    const { outcomes } = await run(db)
    assert.deepEqual([outcomes[0]!.status, real(outcomes[0]!.errors).map((e) => e.code)], ['partial', ['ai_originals_not_saved']])
    assert.equal(own(db, 'ai_answers').length, 5)
  })
})
