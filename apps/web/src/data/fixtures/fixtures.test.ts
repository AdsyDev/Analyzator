import { describe, expect, it } from 'vitest'
import { META_FIELDS, METRIC_FIELDS_V2 } from '@analytics/contracts/metric-response'
import { METRIC_STATUSES, type MetricItem, type MetricStatus, type QueryContext } from '../../contracts'
import { resolvePeriod } from '../../lib/period'
import { createFixtureProviders } from './createFixtureProviders'

const NOW = new Date('2026-10-06T07:00:00Z')
const period = resolvePeriod('28d', NOW)
const ctx = (brandId: string, over: Partial<QueryContext> = {}): QueryContext => ({ brandId, period, comparison: 'previous', filters: {}, ...over })
const make = (role: 'strategist' | 'client_viewer' = 'strategist') => createFixtureProviders({ now: () => NOW, getRole: () => role })
const BRANDS = ['brand-urinal', 'brand-minimartieni', 'brand-proenzi']

// Chei pe ecran. Cheile fără date fictive (restul ai_*, paid_*, listening_*, social_*) nu se inventează:
// primesc `not_connected`, ca providerul real.
const ABSENT = ['ai_owned_citation_rate', 'paid_spend', 'listening_mentions', 'social_reach']
const SCREENS: Record<string, string[]> = {
  overview: ['ai_sov', 'ai_mention_rate', 'seomonitor_visibility_latest', 'gsc_clicks', 'seomonitor_keywords_top10', 'gsc_ctr', 'ga4_sessions', 'mentions_count'],
  seo: ['gsc_clicks', 'gsc_impressions', 'gsc_ctr', 'gsc_average_position', 'seomonitor_keywords_top3', 'seomonitor_keywords_top10', 'seomonitor_visibility', 'seomonitor_visibility_latest'],
  traffic: ['ga4_sessions', 'ga4_engaged_sessions', 'ga4_engagement_rate', 'ga4_key_events', 'ga4_active_users', 'clarity_rage_click_sessions', 'clarity_dead_click_sessions', 'clarity_quickback_sessions', 'clarity_scroll_depth'],
}
const REGISTRY_KEYS = [...new Set(Object.values(SCREENS).flat())].filter((k) => !ABSENT.includes(k))

describe('fixtures: forma contractului', () => {
  it('fiecare metrică are exact câmpurile contractului plus cele trei alipiri UI (diferențe documentate)', async () => {
    const { items } = await make().metrics.metrics(ctx('brand-urinal'), REGISTRY_KEYS)
    for (const m of items) {
      const keys = Object.keys(m).sort()
      expect(keys, m.metric_key).toEqual([...METRIC_FIELDS_V2, 'metric_key', 'source', 'warnings'].sort())
    }
  })

  it('meta are exact câmpurile din contract', async () => {
    const { meta } = await make().metrics.metrics(ctx('brand-urinal'), REGISTRY_KEYS)
    expect(Object.keys(meta ?? {}).sort()).toEqual([...META_FIELDS].sort())
  })

  it('toate metricile trec prin parserul real; statusurile, acoperirea și cheia dovezii respectă contractul', async () => {
    const p = make()
    for (const brand of BRANDS) {
      const { items, meta } = await p.metrics.metrics(ctx(brand), REGISTRY_KEYS)
      expect(items.map((m) => m.metric_key)).toEqual(REGISTRY_KEYS)
      expect(meta?.brand_id).toBe(brand)
      expect(typeof meta?.tenant_id).toBe('string')
      for (const m of items) {
        expect(METRIC_STATUSES).toContain(m.status)
        expect(m.evidence_query.brand_id).toBe(brand)
        expect(m.source).not.toBeNull()
        if (m.coverage !== null) {
          expect(m.coverage).toBeGreaterThanOrEqual(0)
          expect(m.coverage).toBeLessThanOrEqual(1)
        }
      }
    }
  })

  it('e determinist: aceleași cereri dau aceleași valori', async () => {
    const a = await make().metrics.metrics(ctx('brand-urinal'), SCREENS.overview!)
    const b = await make().metrics.metrics(ctx('brand-urinal'), SCREENS.overview!)
    expect(a.items).toEqual(b.items)
  })

  it('valorile diferă între branduri și între perioade', async () => {
    const p = make()
    const u = (await p.metrics.metrics(ctx('brand-urinal'), ['ga4_sessions'])).items[0]!
    const m = (await p.metrics.metrics(ctx('brand-minimartieni'), ['ga4_sessions'])).items[0]!
    const w = (await p.metrics.metrics(ctx('brand-urinal', { period: resolvePeriod('7d', NOW) }), ['ga4_sessions'])).items[0]!
    expect(u.value).not.toBe(m.value)
    expect(u.value).not.toBe(w.value)
  })
})

describe('fixtures: cheile din afara registrului', () => {
  it.each(ABSENT)('%s: not_connected, fără valori, variații sau acoperire (nu 0, nu inventat)', async (key) => {
    for (const brand of BRANDS) {
      const m = (await make().metrics.metrics(ctx(brand), [key])).items[0]!
      expect(m.status).toBe('not_connected')
      expect(m.value).toBeNull()
      expect(m.comparison_value).toBeNull()
      expect(m.absolute_change).toBeNull()
      expect(m.relative_change).toBeNull()
      expect(m.coverage).toBeNull()
      expect(m.source).toBeNull()
    }
  })

  it('nu au definiție în registru și nici seria nu are puncte', async () => {
    const p = make()
    const defs = await p.metrics.definitions(ABSENT)
    expect(defs.kind === 'ready' && defs.data).toEqual([])
    for (const s of await p.metrics.trends(ctx('brand-urinal'), ABSENT)) {
      expect(s.points).toEqual([])
      expect(s.status).toBe('not_connected')
    }
  })

  it('dovada lor e not_connected, nu o listă goală', async () => {
    const p = make()
    const { items } = await p.metrics.metrics(ctx('brand-urinal'), ['paid_spend'])
    expect((await p.metrics.evidence('brand-urinal', items[0]!.evidence_query)).kind).toBe('not_connected')
  })
})

describe('fixtures: acoperirea stărilor', () => {
  it('Urinal are partial, stale și not_connected pe Overview, SEO și Trafic', async () => {
    const p = make()
    for (const [screen, keys] of Object.entries(SCREENS)) {
      const { items } = await p.metrics.metrics(ctx('brand-urinal'), keys)
      const statuses = new Set(items.map((m) => m.status))
      for (const s of ['partial', 'stale', 'not_connected'] as const) expect(statuses, `ecranul ${screen}, ${s}`).toContain(s)
    }
  })

  it('toate cele opt statusuri apar undeva în previzualizare', async () => {
    const p = make()
    const seen = new Set<MetricStatus>()
    for (const brand of BRANDS) for (const m of (await p.metrics.metrics(ctx(brand), REGISTRY_KEYS)).items) seen.add(m.status)
    expect([...METRIC_STATUSES].filter((s) => !seen.has(s))).toEqual([])
  })

  it('variațiile merg în ambele direcții', async () => {
    const p = make()
    const all: MetricItem[] = []
    for (const brand of BRANDS) all.push(...(await p.metrics.metrics(ctx(brand), REGISTRY_KEYS)).items)
    const changes = all.map((m) => m.relative_change).filter((c): c is number => c !== null)
    expect(changes.some((c) => c > 0)).toBe(true)
    expect(changes.some((c) => c < 0)).toBe(true)
  })

  it('partial cu zero neconfirmat: value null, nu 0', async () => {
    const m = (await make().metrics.metrics(ctx('brand-minimartieni'), ['clarity_dead_click_sessions'])).items[0]!
    expect(m.status).toBe('partial')
    expect(m.value).toBeNull()
    expect(m.warnings.map((w) => w.code)).toContain('zero_not_confirmed')
  })

  it('stale: data_as_of rămâne în urma perioadei, cu condiția secundară „partial"', async () => {
    const m = (await make().metrics.metrics(ctx('brand-urinal'), ['ga4_key_events'])).items[0]!
    expect(m.status).toBe('stale')
    expect(m.data_as_of).toBe('2026-10-02')
    expect(m.warnings.map((w) => w.code)).toContain('partial')
  })

  it('base_zero: bază de comparație 0, fără variație relativă', async () => {
    const m = (await make().metrics.metrics(ctx('brand-proenzi'), ['seomonitor_keywords_top3'])).items[0]!
    expect(m.status).toBe('base_zero')
    expect(m.comparison_value).toBe(0)
    expect(m.relative_change).toBeNull()
    expect(m.value).not.toBeNull()
  })

  it('insufficient_sample: valoare prezentă, marcată', async () => {
    const m = (await make().metrics.metrics(ctx('brand-proenzi'), ['ga4_key_events'])).items[0]!
    expect(m.status).toBe('insufficient_sample')
    expect(m.value).not.toBeNull()
  })

  it('cannot_compute și unavailable nu au valoare și au avertismentul serverului', async () => {
    const p = make()
    const c = (await p.metrics.metrics(ctx('brand-proenzi'), ['gsc_ctr'])).items[0]!
    expect(c.status).toBe('cannot_compute')
    expect(c.value).toBeNull()
    expect(c.warnings.map((w) => w.code)).toContain('zero_denominator')
    const u = (await p.metrics.metrics(ctx('brand-minimartieni'), ['gsc_average_position'])).items[0]!
    expect(u.status).toBe('unavailable')
    expect(u.warnings.map((w) => w.code)).toContain('query_failed')
  })

  it('luna curentă (MTD) are comparația ca la server și nota „perioadă incompletă"', async () => {
    const { items, meta } = await make().metrics.metrics(ctx('brand-urinal', { period: resolvePeriod('month', NOW) }), ['ga4_sessions'])
    expect(meta?.comparison_period).toEqual({ start: '2026-09-01', end: '2026-09-05' })
    expect(items[0]?.warnings.map((w) => w.code)).toContain('incomplete_period')
  })
})

describe('fixtures: serii și dovezi', () => {
  it('zilele fără date sunt null în serie, nu zero', async () => {
    const [partial] = await make().metrics.trends(ctx('brand-urinal'), ['gsc_clicks'])
    expect(partial?.points).toHaveLength(28)
    expect(partial?.points.some((p) => p.value === null)).toBe(true)
    expect(partial?.points.every((p) => p.value === null || p.value > 0)).toBe(true)
  })

  it('seria are comparație aliniată pe aceeași lungime', async () => {
    const [s] = await make().metrics.trends(ctx('brand-urinal'), ['ga4_sessions'])
    expect(s?.comparison_points).toHaveLength(28)
  })

  it('dovada se rezolvă din cheia metricii și poartă importul și hash-ul', async () => {
    const p = make()
    const { items } = await p.metrics.metrics(ctx('brand-urinal'), ['ga4_sessions'])
    const r = await p.metrics.evidence('brand-urinal', items[0]!.evidence_query)
    expect(r.kind).toBe('ready')
    if (r.kind === 'ready') {
      expect(r.data.records).toHaveLength(10)
      expect(r.data.total_records).toBe(28)
      expect(r.data.payload_hash).toMatch(/^[0-9a-f]{32}$/)
      expect(r.data.imported_at).not.toBeNull()
    }
  })

  it('definițiile includ calificativul și starea draft ale metricilor din registru', async () => {
    const r = await make().metrics.definitions(['seomonitor_visibility', 'ga4_sessions'])
    expect(r.kind).toBe('ready')
    if (r.kind === 'ready') {
      const v = r.data.find((d) => d.metric_key === 'seomonitor_visibility')!
      expect(v.lifecycle).toBe('draft')
      expect(v.aggregation_label).toBe('medie în perioadă')
      expect(r.data.find((d) => d.metric_key === 'gsc_average_position')).toBeUndefined()
    }
  })
})

describe('fixtures: interogări și distribuția pozițiilor (previzualizare)', () => {
  it('interogările sunt deterministe, ordonate după clickuri, cu totalul mai mare decât lista', async () => {
    const a = await make().search.queries(ctx('brand-urinal'))
    const b = await make().search.queries(ctx('brand-urinal'))
    expect(a).toEqual(b)
    expect(a.kind).toBe('ready')
    if (a.kind !== 'ready') return
    const clicks = a.data.rows.map((r) => r.clicks ?? 0)
    expect(clicks).toEqual([...clicks].sort((x, y) => y - x))
    expect(a.data.total_queries).toBeGreaterThan(a.data.rows.length)
    // Cuvântul fără poziție nu primește o poziție sau clickuri inventate.
    expect(a.data.rows.filter((r) => r.position === null).every((r) => r.clicks === 0)).toBe(true)
  })

  it('distribuția: o săptămână începe luni, e tăiată la capetele perioadei, iar intervalele se adună la total', async () => {
    const r = await make().search.rankDistribution(ctx('brand-urinal'))
    expect(r.kind).toBe('ready')
    if (r.kind !== 'ready') return
    expect(r.data.device).toBe('desktop')
    expect(r.data.weeks[0]!.week_start).toBe(period.from)
    expect(r.data.weeks.at(-1)!.week_end).toBe(period.to)
    for (const w of r.data.weeks) {
      if (!w.counts) {
        expect(w.observed_on).toBeNull()
        continue
      }
      const c = w.counts
      expect(c.top3 + c.top10 + c.top20 + c.beyond + c.unranked + c.unreadable).toBe(c.total)
    }
    expect(r.data.weeks.some((w) => w.counts)).toBe(true)
    const mobile = await make().search.rankDistribution(ctx('brand-urinal', { filters: { device: 'mobile' } }))
    expect(mobile.kind === 'ready' && mobile.data.device).toBe('mobile')
  })

  it('vizitele din AI pe săptămâni: săptămâni de luni până duminică tăiate la perioadă, trei surse și restul adunat', async () => {
    const p = make()
    const a = await p.traffic.aiReferralWeeks(ctx('brand-minimartieni'))
    const b = await p.traffic.aiReferralWeeks(ctx('brand-minimartieni'))
    expect(a).toEqual(b)
    if (a.kind !== 'ready') throw new Error('previzualizarea nu a răspuns')
    const c = ctx('brand-minimartieni')
    expect(a.data.weeks[0]!.week_start).toBe(c.period.from)
    expect(a.data.weeks.at(-1)!.week_end).toBe(c.period.to)
    for (const w of a.data.weeks.slice(1)) expect(new Date(`${w.week_start}T12:00:00Z`).getUTCDay()).toBe(1)
    expect(a.data.series).toHaveLength(3)
    for (const s of [...a.data.series, a.data.other!]) expect(s.values).toHaveLength(a.data.weeks.length)
    expect(a.data.series.map((s) => s.sessions)).toEqual([...a.data.series.map((s) => s.sessions)].sort((x, y) => y - x))
    expect((await p.traffic.aiReferralWeeks(ctx('brand-strain'))).kind).toBe('error')
  })

  it('semnele de frustrare: săptămâni tăiate la perioadă, pagini peste prag în ordinea serverului, fără valori unde registrul nu are', async () => {
    const p = make()
    const c = ctx('brand-urinal')
    const t = await p.traffic.uxTrend(c)
    expect(t).toEqual(await p.traffic.uxTrend(c))
    if (t.kind !== 'ready') throw new Error('previzualizarea nu a răspuns')
    expect(t.data.weeks[0]!.week_start).toBe(c.period.from)
    expect(t.data.weeks.at(-1)!.week_end).toBe(c.period.to)
    for (const w of t.data.weeks.slice(1)) expect(new Date(`${w.week_start}T12:00:00Z`).getUTCDay()).toBe(1)
    for (const w of t.data.weeks) for (const v of [w.dead_click_pct, w.rage_click_pct]) expect(v !== null && v >= 0 && v <= 100).toBe(true)

    const pg = await p.traffic.uxPages(c)
    if (pg.kind !== 'ready') throw new Error('previzualizarea nu a răspuns')
    expect(pg.data.pages.length).toBeGreaterThan(0)
    expect(pg.data.eligible_pages).toBe(pg.data.pages.length)
    expect(pg.data.total_pages).toBeGreaterThanOrEqual(pg.data.eligible_pages)
    for (const row of pg.data.pages) expect(row.sessions).toBeGreaterThanOrEqual(pg.data.min_sessions)
    const dead = pg.data.pages.map((r) => r.dead_click_pct ?? -1)
    expect(dead).toEqual([...dead].sort((x, y) => y - x))

    // Minimartieni: registrul nu are valoare pentru clickurile fără efect, deci nici previzualizarea nu inventează una.
    const m = await p.traffic.uxTrend(ctx('brand-minimartieni'))
    expect(m.kind === 'ready' && m.data.weeks.every((w) => w.dead_click_pct === null && w.rage_click_pct !== null)).toBe(true)
    const mp = await p.traffic.uxPages(ctx('brand-minimartieni'))
    expect(mp.kind === 'ready' && mp.data.pages.every((r) => r.dead_click_pct === null)).toBe(true)

    expect((await p.traffic.uxTrend(ctx('brand-proenzi'))).kind).toBe('not_connected')
    expect((await p.traffic.uxPages(ctx('brand-proenzi'))).kind).toBe('not_connected')
    expect((await p.traffic.uxTrend(ctx('brand-strain'))).kind).toBe('error')
    expect((await p.traffic.uxPages(ctx('brand-strain'))).kind).toBe('error')
  })

  it('social: urmăritorii pe săptămâni, momentele de publicare și cardul pe postare, deterministe și în limitele contractului', async () => {
    const p = make()
    const c = ctx('brand-minimartieni')
    const none = { platform: null, format: null }
    const fo = await p.social.followers(c, none)
    expect(fo).toEqual(await p.social.followers(c, none))
    if (fo.kind !== 'ready') throw new Error('previzualizarea nu a răspuns')
    expect(fo.data.weeks[0]!.week_start).toBe(c.period.from)
    expect(fo.data.weeks.at(-1)!.week_end).toBe(c.period.to)
    expect(fo.data.series.map((s) => s.platform).sort()).toEqual(['facebook', 'instagram'])
    for (const s of fo.data.series) expect(s.values).toHaveLength(fo.data.weeks.length)
    expect(fo.data.series.map((s) => s.latest)).toEqual([...fo.data.series.map((s) => s.latest)].sort((x, y) => (y ?? 0) - (x ?? 0)))
    const only = await p.social.followers(c, { platform: 'instagram', format: null })
    expect(only.kind === 'ready' && only.data.series.map((s) => s.platform)).toEqual(['instagram'])

    const ti = await p.social.timing(c, none)
    expect(ti).toEqual(await p.social.timing(c, none))
    if (ti.kind !== 'ready') throw new Error('previzualizarea nu a răspuns')
    expect(ti.data.cells.length).toBeGreaterThan(5)
    for (const cell of ti.data.cells) {
      expect(cell.weekday >= 1 && cell.weekday <= 7 && cell.slot >= 0 && cell.slot <= 4 && cell.posts >= 1).toBe(true)
      expect(cell.interactions_per_post === null).toBe(cell.posts < ti.data.min_posts)
    }
    expect(ti.data.posts).toBe(ti.data.cells.reduce((a, x) => a + x.posts, 0) + ti.data.outside_posts)

    const s = await p.social.summary(c, none)
    if (s.kind !== 'ready') throw new Error('previzualizarea nu a răspuns')
    expect(s.data.kpis.map((k) => k.key)).toEqual(['posts', 'followers', 'net_growth', 'interactions', 'interactions_per_post', 'reach'])
    expect(s.data.kpis.find((k) => k.key === 'interactions_per_post')!.value).toBeGreaterThan(0)

    expect((await p.social.followers(ctx('brand-urinal'), none)).kind).toBe('not_connected')
    expect((await p.social.timing(ctx('brand-urinal'), none)).kind).toBe('not_connected')
    expect((await p.social.followers(ctx('brand-strain'), none)).kind).toBe('error')
    expect((await p.social.timing(ctx('brand-strain'), none)).kind).toBe('error')
  })

  it('indexarea: intervalele de prospețime se adună la totalul inspectat, iar „recent” e primele două', async () => {
    const r = await make().search.indexStatus('brand-urinal')
    if (r.kind !== 'ready') throw new Error('previzualizarea nu a răspuns')
    const { crawl, summary, urls } = r.data
    expect(crawl.within_7 + crawl.within_14 + crawl.within_30 + crawl.older + crawl.unknown).toBe(summary.total)
    expect(crawl.recent).toBe(crawl.within_7 + crawl.within_14)
    for (const u of urls) expect(u.crawl_bucket === 'unknown').toBe(u.last_crawl_time === null && u.crawl_age_days === null)
  })

  it('accesul roboților AI: previzualizarea respectă contractul serverului și arată toate cele patru stări (decizia BG)', async () => {
    const seen = new Set<string>()
    for (const id of ['brand-urinal', 'brand-minimartieni', 'brand-proenzi']) {
      const r = await make().search.aiCrawlerAccess(id)
      if (r.kind !== 'ready') continue
      expect(r.data.file_found).toBe(true)
      expect(r.data.robots.map((x) => x.robot)).toEqual(['GPTBot', 'OAI-SearchBot', 'Google-Extended', 'ClaudeBot', 'PerplexityBot'])
      for (const x of r.data.robots) {
        seen.add(x.status)
        expect(x.status === 'unspecified').toBe(x.general_effect !== null)
        expect(x.rules_total).toBeGreaterThanOrEqual(x.rules.length)
        if (x.status === 'blocked') expect(x.rules).toContainEqual({ type: 'disallow', path: '/' })
        if (x.previous) expect(x.previous.changed_on <= r.data.checked_on).toBe(true)
      }
    }
    expect([...seen].sort()).toEqual(['allowed', 'blocked', 'partial', 'unspecified'])
    expect((await make().search.aiCrawlerAccess('brand-strain')).kind).toBe('error')
  })

  it('indexarea: datele structurate și sitemapurile previzualizării respectă aceleași reguli ca serverul (decizia BC)', async () => {
    for (const id of ['brand-urinal', 'brand-minimartieni']) {
      const r = await make().search.indexStatus(id)
      if (r.kind !== 'ready') continue
      const { structured_data: s, sitemaps, urls } = r.data
      const checked = urls.filter((u) => u.rich_checked)
      expect(s.checked).toBe(checked.length)
      expect(s.detected).toBe(checked.filter((u) => u.rich_types.length > 0).length)
      expect(s.valid).toBe(checked.filter((u) => u.rich_valid === true).length)
      expect(s.types.reduce((n, t) => n + t.urls, 0)).toBe(checked.reduce((n, u) => n + u.rich_types.length, 0))
      for (const u of urls) {
        if (!u.rich_checked) expect([u.rich_verdict, u.rich_valid, u.rich_types]).toEqual([null, null, []])
        expect(u.rich_valid === null).toBe(u.rich_verdict === null)
      }
      expect(sitemaps.checked_on === null).toBe(urls.length === 0)
      for (const m of sitemaps.items) {
        if (m.state === 'pending' || m.state === 'not_read') expect(m.last_downloaded === null || m.state === 'pending').toBe(true)
        if (m.state === 'ok') expect([m.errors, m.warnings]).toEqual([0, 0])
        if (m.state === 'errors') expect(m.errors).toBeGreaterThan(0)
      }
    }
  })

  it('un brand străin e refuzat și la blocurile noi', async () => {
    expect((await make().search.queries(ctx('brand-strain'))).kind).toBe('error')
    expect((await make().search.rankDistribution(ctx('brand-strain'))).kind).toBe('error')
  })
})

describe('fixtures: acces și roluri', () => {
  it('un brand din afara listei e refuzat, nu ghicit', async () => {
    const p = make()
    expect((await p.sources.statuses('brand-strain')).kind).toBe('error')
    expect((await p.brands.competitorSet('brand-strain')).kind).toBe('error')
    expect((await p.insights.list(ctx('brand-strain'))).kind).toBe('error')
    const { items } = await p.metrics.metrics(ctx('brand-urinal'), ['ga4_sessions'])
    expect((await p.metrics.evidence('brand-strain', items[0]!.evidence_query)).kind).toBe('error')
  })

  it('agenția vede toate statusurile analizelor, clientul doar pe cele publicate', async () => {
    const agency = await make('strategist').insights.list(ctx('brand-urinal'))
    const client = await make('client_viewer').insights.list(ctx('brand-urinal'))
    expect(agency.kind === 'ready' && new Set(agency.data.map((i) => i.status))).toEqual(new Set(['published', 'in_review', 'draft', 'superseded']))
    expect(client.kind === 'ready' && client.data.every((i) => i.status === 'published')).toBe(true)
    expect(client.kind === 'ready' && client.data.length).toBe(1)
  })

  it('clientul nu vede conexiunile, credențialele sau jurnalul PV', async () => {
    const p = make('client_viewer')
    expect((await p.sources.connections('brand-urinal')).kind).toBe('error')
    expect((await p.mentions.pvLog(ctx('brand-urinal'))).kind).toBe('error')
  })

  it('agenția vede conexiunile cu bugetul zilnic de 10 apeluri și tokenul niciodată', async () => {
    const r = await make().sources.connections('brand-urinal')
    expect(r.kind).toBe('ready')
    if (r.kind === 'ready') {
      expect(r.data.every((c) => c.daily_call_budget === 10)).toBe(true)
      expect(JSON.stringify(r.data)).not.toMatch(/token":/i)
    }
  })

  it('lista de branduri conține cele trei branduri ale pilotului, cu domenii .example', async () => {
    const r = await make().brands.list()
    expect(r.kind === 'ready' && r.data.map((b) => b.name)).toEqual(['Urinal', 'Minimartieni', 'Proenzi'])
    expect(r.kind === 'ready' && r.data.every((b) => b.domain?.endsWith('.example'))).toBe(true)
  })
})

describe('fixtures: surse și mențiuni', () => {
  it('Urinal: SourceStatus acoperă conectat, parțial, învechit, eroare și neconectat', async () => {
    const r = await make().sources.statuses('brand-urinal')
    expect(r.kind === 'ready' && new Set(r.data.map((s) => s.state))).toEqual(new Set(['connected', 'partial', 'stale', 'error', 'not_connected']))
  })

  it('sursa neconectată nu are date, importul sau notă', async () => {
    const r = await make().sources.statuses('brand-urinal')
    const planable = r.kind === 'ready' ? r.data.find((s) => s.provider === 'planable') : null
    expect(planable).toMatchObject({ state: 'not_connected', data_as_of: null, imported_at: null })
  })

  it('mențiunile se filtrează pe sentiment, pe „nerevizuit" și pe sursă, și se paginează', async () => {
    const p = make()
    const neg = await p.mentions.list(ctx('brand-urinal'), { sentiment: 'negative', source: null, author: null, page: 1, page_size: 10 })
    expect(neg.kind === 'ready' && neg.data.items.every((m) => m.sentiment === 'negative')).toBe(true)
    const un = await p.mentions.list(ctx('brand-urinal'), { sentiment: 'unreviewed', source: null, author: null, page: 1, page_size: 10 })
    expect(un.kind === 'ready' && un.data.items.length).toBe(2)
    expect(un.kind === 'ready' && un.data.items.every((m) => m.sentiment === null && m.reviewed_by === null)).toBe(true)
    const src = await p.mentions.list(ctx('brand-urinal'), { sentiment: null, source: 'Reddit', author: null, page: 1, page_size: 10 })
    expect(src.kind === 'ready' && src.data.items.every((m) => m.source_name === 'Reddit')).toBe(true)
    const page = await p.mentions.list(ctx('brand-urinal'), { sentiment: null, source: null, author: null, page: 3, page_size: 4 })
    expect(page.kind === 'ready' && page.data.items.length).toBe(2)
    expect(page.kind === 'ready' && page.data.total).toBe(10)
  })

  it('„De unde vin mențiunile” din previzualizare (decizia BF): tipurile se adună la mențiunile perioadei', async () => {
    const p = make()
    for (const brand of BRANDS) {
      const r = await p.mentions.sourceTypes(ctx(brand))
      const all = await p.mentions.list(ctx(brand), { sentiment: null, source: null, author: null, page: 1, page_size: 100 })
      if (r.kind !== 'ready' || all.kind !== 'ready') throw new Error(brand)
      expect(r.data.types.reduce((n, t) => n + t.mentions, 0), brand).toBe(r.data.total)
      expect(r.data.total, brand).toBe(all.data.total)
      expect(new Set(r.data.types.map((t) => t.type)).size, brand).toBe(r.data.types.length)
      expect(r.data.types.every((t) => t.mentions > 0), brand).toBe(true)
    }
    const u = await p.mentions.sourceTypes(ctx('brand-urinal'))
    expect(u.kind === 'ready' && u.data.types.map((t) => t.type)).toEqual(expect.arrayContaining(['social', 'forum']))
  })

  it('revizuirea din previzualizare (decizia BE): eticheta rămâne pe mențiune, iar numărătorile o urmează', async () => {
    const p = make()
    const q = { sentiment: 'unreviewed' as const, source: null, author: null, page: 1, page_size: 10 }
    const before = await p.mentions.list(ctx('brand-urinal'), q)
    if (before.kind !== 'ready') throw new Error('list')
    const id = before.data.items[0]!.id
    const s0 = await p.mentions.reviewSummary(ctx('brand-urinal'))
    expect(s0.kind === 'ready' && s0.data).toMatchObject({ can_review: true, unmeasured: 0 })
    expect(await p.mentions.review('brand-urinal', id, 'negative')).toEqual({ kind: 'ready', data: null })
    const after = await p.mentions.list(ctx('brand-urinal'), q)
    expect(after.kind === 'ready' && after.data.items.map((m) => m.id)).not.toContain(id)
    const all = await p.mentions.list(ctx('brand-urinal'), { ...q, sentiment: 'negative' })
    expect(all.kind === 'ready' && all.data.items.find((m) => m.id === id)).toMatchObject({ sentiment: 'negative', reviewed_by: 'Ioana Popescu' })
    const s1 = await p.mentions.reviewSummary(ctx('brand-urinal'))
    expect(s1.kind === 'ready' && s0.kind === 'ready' && s1.data.reviewed - s0.data.reviewed).toBe(1)
    // Aceeași etichetă a doua oară, o mențiune care nu există și rolurile care nu revizuiesc: refuz, ca pe server.
    expect((await p.mentions.review('brand-urinal', id, 'negative')).kind).toBe('error')
    expect((await p.mentions.review('brand-urinal', 'nu-exista', 'negative')).kind).toBe('error')
    for (const role of ['account', 'client_viewer'] as const) {
      const other = createFixtureProviders({ now: () => NOW, getRole: () => role })
      const s = await other.mentions.reviewSummary(ctx('brand-urinal'))
      expect(s.kind === 'ready' && s.data.can_review, role).toBe(false)
      expect((await other.mentions.review('brand-urinal', id, 'positive')).kind, role).toBe('error')
    }
  })

  it('sentimentul rămâne null până la revizuirea umană: etichetă și revizor merg împreună', async () => {
    const r = await make().mentions.list(ctx('brand-urinal'), { sentiment: null, source: null, author: null, page: 1, page_size: 50 })
    if (r.kind !== 'ready') throw new Error('list')
    expect(r.data.items.every((m) => (m.sentiment === null) === (m.reviewed_by === null))).toBe(true)
    expect(r.data.items.some((m) => m.sentiment === null)).toBe(true)
  })

  it('distribuția: doar mențiunile revizuite intră în total și în procente; nerevizuitele se numără separat', async () => {
    const r = await make().mentions.sentiment(ctx('brand-urinal'))
    if (r.kind !== 'ready') throw new Error('sentiment')
    const d = r.data
    expect(d.total + d.unreviewed).toBe(10)
    expect(d.unreviewed).toBe(2)
    expect(d.positive + d.neutral + d.negative).toBe(d.total)
    expect((d.shares.positive ?? 0) + (d.shares.neutral ?? 0) + (d.shares.negative ?? 0)).toBeCloseTo(100, 0)
    expect(d.shares.negative).toBeCloseTo((100 * d.negative) / d.total, 0)
  })

  it('sursele distincte pentru filtru', async () => {
    const r = await make().mentions.sources('brand-urinal')
    expect(r.kind === 'ready' && r.data).toEqual(['Facebook (public)', 'Forum Sănătatea Ta', 'Instagram (public)', 'Reddit', 'Review farmacie online', 'Știri online'])
  })

  it('farmacovigilență: marcaj preexistent, previzualizare exactă, marcare nouă și jurnal (doar agency_admin)', async () => {
    const p = createFixtureProviders({ now: () => NOW, getRole: () => 'agency_admin' })
    const list0 = await p.mentions.list(ctx('brand-urinal'), { sentiment: null, source: null, author: null, page: 1, page_size: 50 })
    expect(list0.kind === 'ready' && list0.data.items.find((m) => m.id === 'm-u-5')?.pv_flag).not.toBeNull()
    expect(list0.kind === 'ready' && list0.data.items.find((m) => m.id === 'm-u-1')?.pv_flag).toBeNull()

    const item = { kind: 'mention' as const, id: 'm-u-1' }
    const prev = await p.mentions.pvPreview('brand-urinal', item)
    expect(prev.kind === 'ready' && prev.data.text).toMatch(/greață/)
    expect(prev.kind === 'ready' && prev.data.notify.length).toBeGreaterThan(0)
    const flagged = await p.mentions.pvFlag('brand-urinal', item)
    expect(flagged.kind).toBe('ready')
    const again = await p.mentions.pvFlag('brand-urinal', item)
    expect(again.kind === 'ready' && flagged.kind === 'ready' && again.data.id).toBe(flagged.kind === 'ready' ? flagged.data.id : '')

    const log = await p.mentions.pvLog(ctx('brand-urinal'))
    if (log.kind !== 'ready') throw new Error('log')
    expect(log.data.map((e) => e.item.id).sort()).toEqual(['m-u-1', 'm-u-5'])
    const mine = log.data.find((e) => e.item.id === 'm-u-1')!
    expect(mine.user).toBe('Ioana Popescu, AdSymphony')
    expect(mine.excerpt).toMatch(/greață/)
    expect(mine.notified).toBe(true)
    expect(mine.notified_to.length).toBeGreaterThan(0)
    expect(log.data[0]!.flagged_at >= log.data[1]!.flagged_at).toBe(true) // cele mai recente întâi
  })

  it('jurnalul PV: refuzat pentru orice rol în afară de agency_admin', async () => {
    for (const role of ['strategist', 'account', 'client_viewer'] as const) {
      const r = await createFixtureProviders({ now: () => NOW, getRole: () => role }).mentions.pvLog(ctx('brand-urinal'))
      expect(r.kind, role).toBe('error')
    }
  })

  it('jurnalul se limitează la brandul cerut', async () => {
    const p = createFixtureProviders({ now: () => NOW, getRole: () => 'agency_admin' })
    const r = await p.mentions.pvLog(ctx('brand-minimartieni'))
    expect(r.kind === 'ready' && r.data).toEqual([])
  })

  it('o mențiune inexistentă nu poate fi marcată', async () => {
    const r = await make().mentions.pvPreview('brand-urinal', { kind: 'mention', id: 'nu-exista' })
    expect(r.kind).toBe('error')
  })
})
