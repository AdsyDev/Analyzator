import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { candidateUrls, collectIndex, inspectionRow, richTypes, sitemapList, urlInProperty, INDEX_MAX_URLS, INDEX_SOURCE, INDEX_TOP_PAGES, RICH_TYPES_MAX, SitemapsListSchema, UrlInspectionSchema } from './index-core.ts'
import type { UrlInspectionClient, UrlInspectionRequest } from './clients.ts'
import { FakeDb } from '../shared/test-helpers.ts'

// Răspunsurile sunt construite după documentația publică urlInspection.index.inspect: derivate din documentație,
// neconfirmate pe un cont real.

const T1 = '10000000-0000-0000-0000-000000000001'
const T2 = '10000000-0000-0000-0000-000000000002'
const B1 = '20000000-0000-0000-0000-000000000011'
const B2 = '20000000-0000-0000-0000-000000000021'
const CRED = '50000000-0000-0000-0000-0000000000a1'
const GSC = '50000000-0000-0000-0000-0000000000a3'
const GSC_T2 = '50000000-0000-0000-0000-0000000000b3'
const NOW = new Date('2026-11-11T07:00:00Z') // 09:00 în București
const SERVICE_ACCOUNT = JSON.stringify({ type: 'service_account', client_email: 'reader@proj.iam.gserviceaccount.com', private_key: 'PRIVATE-KEY-DO-NOT-LOG' })
const md5 = (v: string) => createHash('md5').update(v).digest('hex')

const result = (o: Record<string, unknown> = {}) => ({
  inspectionResult: {
    inspectionResultLink: 'https://search.google.com/search-console/inspect?resource_id=x',
    indexStatusResult: { verdict: 'PASS', coverageState: 'Submitted and indexed', robotsTxtState: 'ALLOWED', indexingState: 'INDEXING_ALLOWED', pageFetchState: 'SUCCESSFUL', crawledAs: 'MOBILE', lastCrawlTime: '2026-11-09T04:12:33Z', googleCanonical: 'https://site.test/a', userCanonical: 'https://site.test/a', ...o },
  },
})
const page = (p: string, clicks: number | null, date = '2026-11-05', brand = B1, tenant = T1, impressions: number | null = null) => ({ tenant_id: tenant, brand_id: brand, date, device: 'MOBILE', query: 'q', page: p, clicks, impressions })

function setup(o: { priority?: string[]; pages?: Array<Record<string, unknown>>; respond?: (req: UrlInspectionRequest, n: number) => unknown; sitemaps?: (siteUrl: string) => unknown; credential?: boolean; site?: string; tables?: Record<string, Array<Record<string, unknown>>> } = {}) {
  const db = new FakeDb({
    source_connections: [
      ...(o.credential === false ? [] : [{ id: CRED, tenant_id: T1, brand_id: null, provider: 'google_service_account', external_account_id: 'sa', status: 'active', credential_status: 'valid' }]),
      { id: GSC, tenant_id: T1, brand_id: B1, provider: 'gsc', external_account_id: o.site ?? 'sc-domain:site.test', status: 'active', credential_status: 'missing' },
    ],
    index_urls: (o.priority ?? []).map((url) => ({ tenant_id: T1, brand_id: B1, url, url_md5: md5(url) })),
    search_queries: o.pages ?? [],
    index_inspections: [],
    sitemap_checks: [],
    sync_runs: [],
    provider_api_calls: [],
    ...o.tables,
  })
  db.rpcs.get_source_token = (a) => {
    if (a.p_connection_id !== CRED) throw new Error('token cerut pentru altă conexiune')
    return SERVICE_ACCOUNT
  }
  const requests: UrlInspectionRequest[] = []
  const sitemapRequests: string[] = []
  const client: UrlInspectionClient = {
    async inspect(req) {
      requests.push(req)
      const r = (o.respond ?? (() => result()))(req, requests.length)
      if (r instanceof Error) throw r
      return r
    },
    async sitemaps(siteUrl) {
      sitemapRequests.push(siteUrl)
      const r = (o.sitemaps ?? (() => ({})))(siteUrl)
      if (r instanceof Error) throw r
      return r
    },
  }
  const delays: number[] = []
  const deps = { db, createInspection: () => client, now: () => NOW, sleep: async (ms: number) => void delays.push(ms) }
  return { db, deps, requests, sitemapRequests, delays }
}
const httpError = (status: number, message = 'refuzat') => Object.assign(new Error(message), { response: { status } })

describe('urlInProperty', () => {
  test('sc-domain acoperă domeniul și subdomeniile, nu domenii care doar se termină la fel', () => {
    assert.equal(urlInProperty('https://site.test/a', 'sc-domain:site.test'), true)
    assert.equal(urlInProperty('http://www.site.test/a?x=1', 'sc-domain:site.test'), true)
    assert.equal(urlInProperty('https://altsite.test/a', 'sc-domain:site.test'), false)
    assert.equal(urlInProperty('https://site.test.evil.example/a', 'sc-domain:site.test'), false)
  })
  test('proprietate URL-prefix: doar adresele de sub ea', () => {
    assert.equal(urlInProperty('https://www.site.test/blog/a', 'https://www.site.test/'), true)
    assert.equal(urlInProperty('http://www.site.test/blog/a', 'https://www.site.test/'), false)
    assert.equal(urlInProperty('nu-e-url', 'https://www.site.test/'), false)
  })
})

describe('candidateUrls', () => {
  test('întâi lista agenției, apoi paginile cu cele mai multe clickuri din 28 de zile; fără dubluri și fără pagini nevăzute în search', async () => {
    const { db } = setup({
      priority: ['https://site.test/z', 'https://site.test/a'],
      pages: [page('https://site.test/a', 500), page('https://site.test/b', 3), page('https://site.test/b', 4, '2026-11-06'), page('https://site.test/c', 9), page('https://site.test/zero', 0), page('https://site.test/nul', null), page('https://site.test/vechi', 900, '2026-10-01')],
    })
    assert.deepEqual(await candidateUrls(db, { tenant_id: T1, brand_id: B1 }, '2026-11-11'), [
      { url: 'https://site.test/a', origin: 'priority' },
      { url: 'https://site.test/z', origin: 'priority' },
      { url: 'https://site.test/c', origin: 'top_page' },
      { url: 'https://site.test/b', origin: 'top_page' },
    ])
  })

  test('site mic, fără clickuri pe rândurile query × pagină: paginile se aleg după afișări', async () => {
    const { db } = setup({ pages: [page('https://site.test/rar', 0, '2026-11-05', B1, T1, 4), page('https://site.test/des', null, '2026-11-05', B1, T1, 90), page('https://site.test/click', 1, '2026-11-05', B1, T1, 2), page('https://site.test/nimic', 0, '2026-11-05', B1, T1, 0)] })
    assert.deepEqual((await candidateUrls(db, { tenant_id: T1, brand_id: B1 }, '2026-11-11')).map((c) => c.url), ['https://site.test/click', 'https://site.test/des', 'https://site.test/rar'])
  })

  test(`cel mult ${INDEX_TOP_PAGES} de pagini după clickuri și ${INDEX_MAX_URLS} de URL-uri în total`, async () => {
    const many = setup({ pages: Array.from({ length: 80 }, (_, i) => page(`https://site.test/p${i}`, 100 - i)) })
    const top = await candidateUrls(many.db, { tenant_id: T1, brand_id: B1 }, '2026-11-11')
    assert.equal(top.length, INDEX_TOP_PAGES)
    assert.equal(top[0]!.url, 'https://site.test/p0')
    const full = setup({ priority: Array.from({ length: 190 }, (_, i) => `https://site.test/u${String(i).padStart(3, '0')}`), pages: Array.from({ length: 80 }, (_, i) => page(`https://site.test/p${i}`, 100 - i)) })
    const capped = await candidateUrls(full.db, { tenant_id: T1, brand_id: B1 }, '2026-11-11')
    assert.equal(capped.length, INDEX_MAX_URLS)
    assert.equal(capped.filter((c) => c.origin === 'priority').length, 190, 'lista agenției are prioritate la plafon')
  })

  test('un rând citit pentru alt brand oprește rularea', async () => {
    const { db } = setup({ pages: [page('https://alt.test/a', 5, '2026-11-05', B2, T2)] })
    // FakeDb aplică filtrele; rândul străin se strecoară doar dacă filtrul ar lipsi. Îl forțăm prin scope greșit pe rând.
    db.tables.search_queries!.push({ ...page('https://site.test/x', 5), brand_id: B1, tenant_id: T1 })
    const real = db.select.bind(db)
    db.select = (async (table: string, query: string) => (table === 'search_queries' ? [...(await real(table, query)), page('https://alt.test/a', 5, '2026-11-05', B2, T2)] : real(table, query))) as typeof db.select
    await assert.rejects(candidateUrls(db, { tenant_id: T1, brand_id: B1 }, '2026-11-11'), /alt client sau alt brand/)
  })
})

describe('inspectionRow', () => {
  const ctx = { tenant_id: T1, brand_id: B1, source_id: GSC, sync_run_id: 'run', inspected_on: '2026-11-11', collected_at: NOW.toISOString() }
  test('câmpurile vin neschimbate; md5 și hash pentru proveniență', () => {
    const r = inspectionRow(UrlInspectionSchema.parse(result()), { url: 'https://site.test/a', origin: 'priority' }, ctx)
    assert.equal(r.verdict, 'PASS')
    assert.equal(r.coverage_state, 'Submitted and indexed')
    assert.equal(r.last_crawl_time, '2026-11-09T04:12:33.000Z')
    assert.equal(r.url_md5, md5('https://site.test/a'))
    assert.match(String(r.payload_hash), /^[0-9a-f]{64}$/)
    assert.equal(r.origin, 'priority')
  })
  test('câmpurile lipsă rămân NULL: fără verdict nu înseamnă neindexat, o dată invalidă nu devine „acum”', () => {
    const r = inspectionRow(UrlInspectionSchema.parse({ inspectionResult: {} }), { url: 'https://site.test/a', origin: 'top_page' }, ctx)
    for (const k of ['verdict', 'coverage_state', 'indexing_state', 'robots_txt_state', 'page_fetch_state', 'crawled_as', 'last_crawl_time', 'google_canonical', 'user_canonical']) assert.equal(r[k], null, k)
    const bad = inspectionRow(UrlInspectionSchema.parse(result({ lastCrawlTime: 'niciodată', verdict: '' })), { url: 'https://site.test/a', origin: 'top_page' }, ctx)
    assert.equal(bad.last_crawl_time, null)
    assert.equal(bad.verdict, null)
  })
})

describe('collectIndex', () => {
  test('rulare completă: un apel pe URL, rânduri pe ziua din București, proveniență și sync_run', async () => {
    const { db, deps, requests, delays } = setup({ priority: ['https://site.test/a'], pages: [page('https://site.test/b', 7)], respond: (req) => (req.inspectionUrl.endsWith('/b') ? result({ verdict: 'NEUTRAL', coverageState: 'Crawled - currently not indexed' }) : result()) })
    const [o] = await collectIndex(deps)
    assert.deepEqual([o!.status, o!.urls, o!.rows_written, o!.errors.length], ['succeeded', 2, 2, 0])
    assert.deepEqual(requests, [
      { siteUrl: 'sc-domain:site.test', inspectionUrl: 'https://site.test/a', languageCode: 'ro' },
      { siteUrl: 'sc-domain:site.test', inspectionUrl: 'https://site.test/b', languageCode: 'ro' },
    ])
    assert.equal(delays.length, 2, 'pauză între apeluri (două inspecții și lista de sitemapuri), nu înaintea primului')
    const rows = db.tables.index_inspections!
    assert.deepEqual(rows.map((r) => [r.url, r.inspected_on, r.origin, r.verdict]), [['https://site.test/a', '2026-11-11', 'priority', 'PASS'], ['https://site.test/b', '2026-11-11', 'top_page', 'NEUTRAL']])
    for (const r of rows) assert.deepEqual([r.tenant_id, r.brand_id, r.source_id], [T1, B1, GSC])
    const run = db.tables.sync_runs![0]!
    assert.deepEqual([run.source, run.status, run.rows_written, run.period_start, run.period_end, run.source_connection_id], [INDEX_SOURCE, 'succeeded', 2, '2026-11-11', '2026-11-11', GSC])
    assert.equal(db.tables.provider_api_calls![0]!.calls, 3, 'două inspecții și un apel pentru lista de sitemapuri')
    assert.ok(!JSON.stringify(db.tables).includes('PRIVATE-KEY'), 'cheia privată nu ajunge în baza de date')
  })

  test('a doua rulare în aceeași zi rescrie rândurile, nu le dublează', async () => {
    const { db, deps } = setup({ priority: ['https://site.test/a'] })
    await collectIndex(deps)
    await collectIndex({ ...deps, createInspection: () => ({ inspect: async () => result({ verdict: 'FAIL' }), sitemaps: async () => ({}) }) })
    assert.deepEqual(db.tables.index_inspections!.map((r) => r.verdict), ['FAIL'])
  })

  test('URL în afara proprietății: fără apel, notat; un URL respins de Google nu oprește restul', async () => {
    const { db, deps, requests } = setup({ priority: ['https://alt.test/x', 'https://site.test/a', 'https://site.test/rau'], respond: (req) => (req.inspectionUrl.endsWith('/rau') ? httpError(400, 'URL invalid') : result()) })
    const [o] = await collectIndex(deps)
    assert.equal(o!.status, 'partial')
    assert.deepEqual(requests.map((r) => r.inspectionUrl), ['https://site.test/a', 'https://site.test/rau'])
    assert.deepEqual(o!.errors.map((e) => [e.code, e.dimension]), [['url_outside_property', 'https://alt.test/x'], ['inspection_rejected', 'https://site.test/rau']])
    assert.equal(db.tables.index_inspections!.length, 1)
  })

  test('acces refuzat: rularea se oprește la primul URL și eșuează, fără rânduri', async () => {
    const { db, deps, requests } = setup({ priority: ['https://site.test/a', 'https://site.test/b'], respond: () => httpError(403, 'fără acces la proprietate') })
    const [o] = await collectIndex(deps)
    assert.equal(o!.status, 'failed')
    assert.equal(requests.length, 1)
    assert.equal(o!.errors[0]!.code, 'access_denied')
    assert.equal(db.tables.index_inspections!.length, 0)
    assert.equal(db.tables.sync_runs![0]!.status, 'failed')
  })

  test('cota epuizată la mijloc: reîncercări, apoi oprire; ce s-a inspectat rămâne scris (parțial)', async () => {
    const { db, deps, requests } = setup({ priority: ['https://site.test/a', 'https://site.test/b', 'https://site.test/c'], respond: (req) => (req.inspectionUrl.endsWith('/a') ? result() : httpError(429, 'cotă')) })
    const [o] = await collectIndex(deps)
    assert.equal(o!.status, 'partial')
    assert.equal(o!.errors[0]!.code, 'rate_limited')
    assert.equal(requests.filter((r) => r.inspectionUrl.endsWith('/b')).length, 3, 'trei încercări pe URL-ul limitat')
    assert.equal(requests.some((r) => r.inspectionUrl.endsWith('/c')), false, 'restul listei nu se mai cere')
    assert.deepEqual(db.tables.index_inspections!.map((r) => r.url), ['https://site.test/a'])
    assert.equal(db.tables.provider_api_calls![0]!.calls, 5, 'o inspecție reușită, trei încercări pe cea limitată și lista de sitemapuri')
  })

  test('răspuns cu altă formă: URL-ul e notat, nu se scrie un rând inventat', async () => {
    const { db, deps } = setup({ priority: ['https://site.test/a'], respond: () => ({ altceva: true }) })
    const [o] = await collectIndex(deps)
    assert.equal(o!.status, 'failed')
    assert.equal(o!.errors[0]!.code, 'invalid_payload')
    assert.equal(db.tables.index_inspections!.length, 0)
  })

  test('fără nimic de inspectat: nicio rulare și niciun apel', async () => {
    const { db, deps, requests } = setup()
    const [o] = await collectIndex(deps)
    assert.equal(o!.status, 'not_connected')
    assert.match(o!.reason!, /niciun URL de inspectat/)
    assert.equal(requests.length, 0)
    assert.equal(db.tables.sync_runs!.length, 0)
  })

  test('fără credential Google al clientului: not_connected, fără rulare', async () => {
    const { db, deps, requests } = setup({ credential: false, priority: ['https://site.test/a'] })
    const [o] = await collectIndex(deps)
    assert.deepEqual([o!.status, requests.length, db.tables.sync_runs!.length], ['not_connected', 0, 0])
  })

  test('izolare: credentialul unui client nu se folosește pentru brandul altui client; --brand restrânge rularea', async () => {
    const { db, deps, requests } = setup({ priority: ['https://site.test/a'] })
    db.tables.source_connections!.push({ id: GSC_T2, tenant_id: T2, brand_id: B2, provider: 'gsc', external_account_id: 'sc-domain:alt.test', status: 'active', credential_status: 'missing' })
    db.tables.index_urls!.push({ tenant_id: T2, brand_id: B2, url: 'https://alt.test/a', url_md5: md5('https://alt.test/a') })
    const out = await collectIndex(deps)
    assert.deepEqual(out.map((o) => [o.brand_id, o.status]), [[B1, 'succeeded'], [B2, 'not_connected']])
    assert.deepEqual(requests.map((r) => r.inspectionUrl), ['https://site.test/a'])
    assert.ok(db.tables.index_inspections!.every((r) => r.tenant_id === T1 && r.brand_id === B1))
    const only = await collectIndex(deps, { brandId: B2 })
    assert.deepEqual(only.map((o) => o.brand_id), [B2])
    await assert.rejects(collectIndex(deps, { brandId: 'nu-e-uuid' }))
  })
})

// Răspunsurile de mai jos urmează documentația publică (richResultsResult din urlInspection.index.inspect și resursa
// WmxSitemap din sitemaps.list): derivate din documentație, neconfirmate pe un cont real.
const rich = (verdict: string | null, types: Array<string | null>) => ({
  inspectionResult: { indexStatusResult: { verdict: 'PASS' }, richResultsResult: { verdict, detectedItems: types.map((t) => ({ richResultType: t, items: [{ name: 'x', issues: [] }] })) } },
})
const sitemap = (o: Record<string, unknown> = {}) => ({
  path: 'https://site.test/sitemap.xml', lastSubmitted: '2026-10-01T08:00:00.000Z', isPending: false, isSitemapsIndex: false, type: 'sitemap', lastDownloaded: '2026-11-10T04:10:00.000Z', warnings: '0', errors: '0',
  contents: [{ type: 'web', submitted: '120', indexed: '0' }], ...o,
})

describe('date structurate (decizia BC)', () => {
  const ctx = { tenant_id: T1, brand_id: B1, source_id: GSC, sync_run_id: 'run', inspected_on: '2026-11-11', collected_at: NOW.toISOString() }
  const row = (payload: unknown) => inspectionRow(UrlInspectionSchema.parse(payload), { url: 'https://site.test/a', origin: 'priority' }, ctx)

  test('tipurile detectate: fără dubluri, în ordine alfabetică; verdictul sursei, neschimbat', () => {
    const r = row(rich('PASS', ['Product snippets', 'Breadcrumbs', 'Breadcrumbs', ' FAQ ']))
    assert.deepEqual([r.rich_results_checked, r.rich_results_verdict, r.rich_results_types], [true, 'PASS', ['Breadcrumbs', 'FAQ', 'Product snippets']])
  })

  test('fără richResultsResult: citit, nimic detectat; nu un verdict inventat', () => {
    const r = row(result())
    assert.deepEqual([r.rich_results_checked, r.rich_results_verdict, r.rich_results_types], [true, null, []])
  })

  test('tipurile goale sau lipsă sunt lăsate afară; lista e plafonată', () => {
    assert.deepEqual(richTypes(UrlInspectionSchema.parse(rich('FAIL', [null, '', '  ', 'Event']))), ['Event'])
    assert.deepEqual(richTypes(UrlInspectionSchema.parse({ inspectionResult: { richResultsResult: { verdict: 'PASS', detectedItems: null } } })), [])
    const many = Array.from({ length: RICH_TYPES_MAX + 5 }, (_, i) => `Tip ${String(i).padStart(2, '0')}`)
    assert.equal(richTypes(UrlInspectionSchema.parse(rich('PASS', many))).length, RICH_TYPES_MAX)
  })

  test('rularea scrie câmpurile pe fiecare inspecție', async () => {
    const { db, deps } = setup({ priority: ['https://site.test/a', 'https://site.test/b'], respond: (req) => (req.inspectionUrl.endsWith('/a') ? rich('PASS', ['Organization']) : result()) })
    await collectIndex(deps)
    assert.deepEqual(db.tables.index_inspections!.map((r) => [r.url, r.rich_results_checked, r.rich_results_verdict, r.rich_results_types]), [
      ['https://site.test/a', true, 'PASS', ['Organization']],
      ['https://site.test/b', true, null, []],
    ])
  })
})

describe('sitemapuri (decizia BC)', () => {
  test('sitemapList: câmpurile sursei, cu int64 ca numere și momentele ca ISO; adresele de pagini din rândul `web`', () => {
    const list = sitemapList(SitemapsListSchema.parse({ sitemap: [sitemap({ path: 'https://site.test/z.xml', warnings: '3', errors: 2, isSitemapsIndex: true, contents: [{ type: 'image', submitted: '900' }, { type: 'web', submitted: '40' }] }), sitemap()] }))
    assert.deepEqual(list, [
      { path: 'https://site.test/sitemap.xml', is_index: false, is_pending: false, type: 'sitemap', last_submitted: '2026-10-01T08:00:00.000Z', last_downloaded: '2026-11-10T04:10:00.000Z', errors: 0, warnings: 0, urls_submitted: 120 },
      { path: 'https://site.test/z.xml', is_index: true, is_pending: false, type: 'sitemap', last_submitted: '2026-10-01T08:00:00.000Z', last_downloaded: '2026-11-10T04:10:00.000Z', errors: 2, warnings: 3, urls_submitted: 40 },
    ])
  })

  test('câmpurile absente sau cu altă formă rămân null, nu zero; fără cale sau cu cale repetată, sitemapul nu intră', () => {
    const list = sitemapList(SitemapsListSchema.parse({ sitemap: [
      { path: 'https://site.test/nou.xml', isPending: true },
      { path: 'https://site.test/ciudat.xml', lastDownloaded: 'ieri', errors: '-1', warnings: 'multe', contents: [{ type: 'image', submitted: '5' }] },
      { path: 'https://site.test/nou.xml', errors: '9' },
      { path: '   ' },
      {},
    ] }))
    assert.deepEqual(list, [
      { path: 'https://site.test/ciudat.xml', is_index: null, is_pending: null, type: null, last_submitted: null, last_downloaded: null, errors: null, warnings: null, urls_submitted: null },
      { path: 'https://site.test/nou.xml', is_index: null, is_pending: true, type: null, last_submitted: null, last_downloaded: null, errors: null, warnings: null, urls_submitted: null },
    ])
    assert.deepEqual(sitemapList(SitemapsListSchema.parse({})), [], 'proprietate fără niciun sitemap: listă goală')
  })

  test('rularea citește lista o dată pe proprietate și o scrie pe ziua din București, cu proveniență', async () => {
    const { db, deps, sitemapRequests } = setup({ priority: ['https://site.test/a'], sitemaps: () => ({ sitemap: [sitemap()] }) })
    const [o] = await collectIndex(deps)
    assert.deepEqual([o!.status, o!.sitemaps, o!.errors.length], ['succeeded', 1, 0])
    assert.deepEqual(sitemapRequests, ['sc-domain:site.test'])
    const rows = db.tables.sitemap_checks!
    assert.equal(rows.length, 1)
    const r = rows[0]!
    assert.deepEqual([r.tenant_id, r.brand_id, r.checked_on, r.source_id, r.sync_run_id], [T1, B1, '2026-11-11', GSC, db.tables.sync_runs![0]!.id])
    assert.deepEqual((r.sitemaps as Array<Record<string, unknown>>).map((s) => [s.path, s.urls_submitted]), [['https://site.test/sitemap.xml', 120]])
    assert.match(String(r.payload_hash), /^[0-9a-f]{64}$/)
  })

  test('proprietate fără sitemapuri: se scrie o citire cu lista goală (o constatare), nu se sare peste ea', async () => {
    const { db, deps } = setup({ priority: ['https://site.test/a'] })
    const [o] = await collectIndex(deps)
    assert.equal(o!.sitemaps, 0)
    assert.deepEqual(db.tables.sitemap_checks!.map((r) => r.sitemaps), [[]])
  })

  test('a doua rulare în aceeași zi rescrie citirea, nu o dublează', async () => {
    const { db, deps } = setup({ priority: ['https://site.test/a'], sitemaps: () => ({ sitemap: [sitemap()] }) })
    await collectIndex(deps)
    await collectIndex({ ...deps, createInspection: () => ({ inspect: async () => result(), sitemaps: async () => ({ sitemap: [sitemap({ errors: '4' })] }) }) })
    assert.equal(db.tables.sitemap_checks!.length, 1)
    assert.equal((db.tables.sitemap_checks![0]!.sitemaps as Array<Record<string, unknown>>)[0]!.errors, 4)
  })

  test('lista nu poate fi citită: inspecțiile rămân scrise, rularea e parțială și nu se scrie o citire goală', async () => {
    const { db, deps } = setup({ priority: ['https://site.test/a'], sitemaps: () => httpError(500, 'cădere') })
    const [o] = await collectIndex(deps)
    assert.deepEqual([o!.status, o!.rows_written, o!.sitemaps], ['partial', 1, null])
    assert.equal(o!.errors.at(-1)!.code, 'sitemaps_failed')
    assert.equal(db.tables.sitemap_checks!.length, 0)
    assert.equal(db.tables.index_inspections!.length, 1)
  })

  test('răspuns cu altă formă: notat, fără citire inventată', async () => {
    const { db, deps } = setup({ priority: ['https://site.test/a'], sitemaps: () => ({ sitemap: 'nu e o listă' }) })
    const [o] = await collectIndex(deps)
    assert.deepEqual([o!.status, o!.sitemaps], ['partial', null])
    assert.equal(o!.errors.at(-1)!.code, 'invalid_sitemaps_payload')
    assert.equal(db.tables.sitemap_checks!.length, 0)
  })

  test('acces refuzat la inspecții: lista de sitemapuri nu se mai cere', async () => {
    const { db, deps, sitemapRequests } = setup({ priority: ['https://site.test/a'], respond: () => httpError(403) })
    await collectIndex(deps)
    assert.deepEqual(sitemapRequests, [])
    assert.equal(db.tables.sitemap_checks!.length, 0)
  })
})

