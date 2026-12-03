import { describe, expect, it } from 'vitest'
import type { QueryContext } from '../../contracts'
import { fakeDataClient } from '../../test/fakeDataClient'
import { createSupabaseSearch, createSupabaseTraffic } from './trafficSearchProvider'

const ctx: QueryContext = { brandId: 'b1', period: { preset: '28d', from: '2026-09-10', to: '2026-10-07' }, comparison: 'previous', filters: {} }

describe('createSupabaseTraffic', () => {
  it('canalele vin din brand_traffic_channels; key events lipsă rămân null', async () => {
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: { connected: true, data_as_of: '2026-10-07', channels: [{ channel: 'Organic Search', sessions: 90, share_pct: 75, change_pct: 0, engagement_rate: 50, key_events: null }] } }) })
    const r = await createSupabaseTraffic(client).channels(ctx, null)
    expect(rpcs[0]!.fn).toBe('brand_traffic_channels')
    expect(r.kind === 'ready' && r.data.channels[0]).toEqual({ channel: 'Organic Search', sessions: 90, share_pct: 75, change_pct: 0, engagement_rate: 50, key_events: null })
  })

  it('cu un device ales nu arătăm canale nefiltrate (GA4 nu e pe device)', async () => {
    const { client, rpcs } = fakeDataClient()
    expect((await createSupabaseTraffic(client).channels(ctx, 'mobile')).kind).toBe('not_connected')
    expect(rpcs).toHaveLength(0)
  })

  it('Clarity pe device: un status necunoscut încalcă contractul', async () => {
    const cells = { desktop: { value: null, status: 'unavailable' }, mobile: { value: 3, status: 'ok' }, tablet: { value: null, status: 'inventat' } }
    const { client } = fakeDataClient({ rpc: () => ({ data: { connected: true, rows: [{ metric_key: 'clarity_rage_click_sessions', cells }] } }) })
    expect((await createSupabaseTraffic(client).clarityDevices(ctx)).kind).toBe('error')
  })

  it('AI referrals: sursele și versiunea regulilor vin de la server; valorile lipsă rămân null', async () => {
    const data = { connected: true, rules_version: 'v1', rules_effective_from: '2026-11-11', data_as_of: '2026-10-05', sources: [{ domain: 'chatgpt.com', sessions: '13', key_events: 3, conversion_rate: null }, { domain: 'perplexity.ai', sessions: 10, key_events: null, conversion_rate: null }] }
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data }) })
    const r = await createSupabaseTraffic(client).aiReferrals(ctx)
    expect(rpcs[0]).toEqual({ fn: 'brand_ai_referrals', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07' } })
    expect(r.kind === 'ready' && r.data).toEqual({ rules_version: 'v1', rules_effective_from: '2026-11-11', data_as_of: '2026-10-05', sources: [{ domain: 'chatgpt.com', sessions: 13, key_events: 3, conversion_rate: null }, { domain: 'perplexity.ai', sessions: 10, key_events: null, conversion_rate: null }] })
  })

  it('AI referrals: GA4 neconectat = „Sursă neconectată”; fără versiunea regulilor, contractul e încălcat', async () => {
    const off = fakeDataClient({ rpc: () => ({ data: { connected: false } }) })
    expect((await createSupabaseTraffic(off.client).aiReferrals(ctx)).kind).toBe('not_connected')
    const bad = fakeDataClient({ rpc: () => ({ data: { connected: true, sources: [] } }) })
    expect((await createSupabaseTraffic(bad.client).aiReferrals(ctx)).kind).toBe('error')
  })

  it('AI pe săptămâni: primele trei surse, restul adunat de server; null rămâne null, zero rămâne zero', async () => {
    const weeks = [{ week_start: '2026-09-10', week_end: '2026-09-13', collected_days: 4 }, { week_start: '2026-09-14', week_end: '2026-09-20', collected_days: 0 }, { week_start: '2026-09-21', week_end: '2026-09-27', collected_days: '7' }]
    const data = { connected: true, rules_version: 'v1', weeks, series: [{ domain: 'chatgpt.com', sessions: '5', values: [2, null, '3'] }, { domain: 'perplexity.ai', sessions: 1, values: [0, null, 1] }], other: { domains: 2, sessions: 3, values: [3, null, 0] } }
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data }) })
    const r = await createSupabaseTraffic(client).aiReferralWeeks(ctx)
    expect(rpcs[0]).toEqual({ fn: 'brand_ai_referral_weeks', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07', p_top: 3 } })
    expect(r.kind === 'ready' && r.data).toEqual({
      rules_version: 'v1',
      weeks: [{ week_start: '2026-09-10', week_end: '2026-09-13', collected_days: 4 }, { week_start: '2026-09-14', week_end: '2026-09-20', collected_days: 0 }, { week_start: '2026-09-21', week_end: '2026-09-27', collected_days: 7 }],
      series: [{ domain: 'chatgpt.com', sessions: 5, values: [2, null, 3] }, { domain: 'perplexity.ai', sessions: 1, values: [0, null, 1] }],
      other: { domains: 2, sessions: 3, values: [3, null, 0] },
    })
    const none = fakeDataClient({ rpc: () => ({ data: { ...data, series: [], other: null } }) })
    const empty = await createSupabaseTraffic(none.client).aiReferralWeeks(ctx)
    expect(empty.kind === 'ready' && empty.data.other).toBeNull()
  })

  it('AI pe săptămâni: sursă neconectată, eroare de server și răspuns care încalcă contractul sunt stări diferite', async () => {
    const run = (rpc: Parameters<typeof fakeDataClient>[0]) => createSupabaseTraffic(fakeDataClient(rpc).client).aiReferralWeeks(ctx)
    const weeks = [{ week_start: '2026-09-10', week_end: '2026-09-13', collected_days: 4 }]
    expect((await run({ rpc: () => ({ data: { connected: false } }) })).kind).toBe('not_connected')
    expect((await run({ rpc: () => ({ data: null, error: { code: '42501', message: 'Nu ai acces la acest spațiu de brand' } }) })).kind).toBe('error')
    // O serie cu alt număr de valori decât săptămâni nu se completează cu zero: răspunsul e respins.
    expect((await run({ rpc: () => ({ data: { connected: true, rules_version: 'v1', weeks, series: [{ domain: 'chatgpt.com', sessions: 2, values: [1, 1] }], other: null } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { connected: true, rules_version: 'v1', weeks, series: [{ domain: 'chatgpt.com', sessions: 2, values: ['multe'] }], other: null } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { connected: true, weeks, series: [], other: null } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { connected: true, rules_version: 'v1', weeks, series: [], other: { domains: 1, sessions: 2, values: [] } } }) })).kind).toBe('error')
  })

  it('semnele de frustrare pe săptămâni: valorile vin de la server; null rămâne null, zero rămâne zero', async () => {
    const weeks = [
      { week_start: '2026-09-10', week_end: '2026-09-13', collected_days: 4, sessions: 1200, dead_click_pct: '15.0', rage_click_pct: 2 },
      { week_start: '2026-09-14', week_end: '2026-09-20', collected_days: 0, sessions: null, dead_click_pct: null, rage_click_pct: null },
      { week_start: '2026-09-21', week_end: '2026-09-27', collected_days: 7, sessions: 500, dead_click_pct: 0, rage_click_pct: null },
    ]
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: { connected: true, weeks } }) })
    const r = await createSupabaseTraffic(client).uxTrend(ctx)
    expect(rpcs[0]).toEqual({ fn: 'brand_ux_trend', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07' } })
    expect(r.kind === 'ready' && r.data.weeks).toEqual([
      { week_start: '2026-09-10', week_end: '2026-09-13', collected_days: 4, sessions: 1200, dead_click_pct: 15, rage_click_pct: 2 },
      { week_start: '2026-09-14', week_end: '2026-09-20', collected_days: 0, sessions: null, dead_click_pct: null, rage_click_pct: null },
      { week_start: '2026-09-21', week_end: '2026-09-27', collected_days: 7, sessions: 500, dead_click_pct: 0, rage_click_pct: null },
    ])
  })

  it('semnele de frustrare pe săptămâni: sursă neconectată, eroare de server și răspuns care încalcă contractul sunt stări diferite', async () => {
    const run = (rpc: Parameters<typeof fakeDataClient>[0]) => createSupabaseTraffic(fakeDataClient(rpc).client).uxTrend(ctx)
    const w = { week_start: '2026-09-10', week_end: '2026-09-13', collected_days: 4, sessions: 10, dead_click_pct: 1, rage_click_pct: 1 }
    expect((await run({ rpc: () => ({ data: { connected: false } }) })).kind).toBe('not_connected')
    expect((await run({ rpc: () => ({ data: null, error: { code: '42501', message: 'Nu ai acces la acest spațiu de brand' } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { connected: true } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { connected: true, weeks: [{ ...w, collected_days: null }] } }) })).kind).toBe('error')
    // Un câmp absent sau un text în locul numărului nu devine „fără date”: răspunsul e respins.
    expect((await run({ rpc: () => ({ data: { connected: true, weeks: [{ ...w, dead_click_pct: undefined }] } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { connected: true, weeks: [{ ...w, rage_click_pct: 'mult' }] } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { connected: true, weeks: [w] } }) })).kind).toBe('ready')
  })

  it('paginile cu semne de frustrare: pragul, numărătorile și ordinea vin de la server, neschimbate', async () => {
    const pages = [
      { url: 'https://site.test/b', sessions: '300', dead_click_pct: 5, rage_click_pct: 10, scroll_depth: null },
      { url: 'https://site.test/a', sessions: 100, dead_click_pct: 20, rage_click_pct: 5, scroll_depth: '48.0' },
      { url: 'https://site.test/d', sessions: 50, dead_click_pct: null, rage_click_pct: 0, scroll_depth: 0 },
    ]
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: { connected: true, min_sessions: 50, total_pages: 5, eligible_pages: 4, pages, data_as_of: '2026-10-06' } }) })
    const r = await createSupabaseTraffic(client).uxPages(ctx)
    expect(rpcs[0]).toEqual({ fn: 'brand_ux_pages', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07' } })
    expect(r.kind === 'ready' && r.data).toEqual({
      min_sessions: 50, total_pages: 5, eligible_pages: 4, data_as_of: '2026-10-06',
      pages: [
        { url: 'https://site.test/b', sessions: 300, dead_click_pct: 5, rage_click_pct: 10, scroll_depth: null },
        { url: 'https://site.test/a', sessions: 100, dead_click_pct: 20, rage_click_pct: 5, scroll_depth: 48 },
        { url: 'https://site.test/d', sessions: 50, dead_click_pct: null, rage_click_pct: 0, scroll_depth: 0 },
      ],
    })
    const none = await createSupabaseTraffic(fakeDataClient({ rpc: () => ({ data: { connected: true, min_sessions: 50, total_pages: 0, eligible_pages: 0, pages: [], data_as_of: null } }) }).client).uxPages(ctx)
    expect(none.kind === 'ready' && none.data).toEqual({ min_sessions: 50, total_pages: 0, eligible_pages: 0, pages: [], data_as_of: null })
  })

  it('paginile cu semne de frustrare: sursă neconectată, eroare de server și răspuns care încalcă contractul sunt stări diferite', async () => {
    const run = (rpc: Parameters<typeof fakeDataClient>[0]) => createSupabaseTraffic(fakeDataClient(rpc).client).uxPages(ctx)
    const ok = { connected: true, min_sessions: 50, total_pages: 1, eligible_pages: 1, data_as_of: null, pages: [{ url: 'https://site.test/a', sessions: 100, dead_click_pct: 20, rage_click_pct: 5, scroll_depth: 48 }] }
    expect((await run({ rpc: () => ({ data: { connected: false } }) })).kind).toBe('not_connected')
    expect((await run({ rpc: () => ({ data: null, error: { code: '42501', message: 'Nu ai acces la acest spațiu de brand' } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { ...ok, min_sessions: undefined } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { ...ok, pages: null } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { ...ok, pages: [{ ...ok.pages[0], sessions: null }] } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { ...ok, pages: [{ ...ok.pages[0], url: '' }] } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { ...ok, pages: [{ ...ok.pages[0], scroll_depth: undefined }] } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { ...ok, pages: [{ ...ok.pages[0], dead_click_pct: {} }] } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: { ...ok, data_as_of: 20261006 } }) })).kind).toBe('error')
    expect((await run({ rpc: () => ({ data: ok }) })).kind).toBe('ready')
  })

  it('calitatea trackingului: starea vine de la server, textul explică cifra', async () => {
    const checks = [
      { id: 'key_events', status: 'warning', event_names: 0 },
      { id: 'daily_coverage', status: 'warning', covered_days: 4, expected_days: 5 },
      { id: 'reconciliation', status: 'warning', difference_pct: -1.7, tolerance_pct: 1, period_start: '2026-09-28', period_end: '2026-10-04' },
      { id: 'unassigned', status: 'ok', share_pct: 3.1, threshold_pct: 10 },
      { id: 'landing_not_set', status: 'unknown', share_pct: null, threshold_pct: 10 },
    ]
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: { connected: true, checked_at: '2026-10-06T05:00:00Z', checks } }) })
    const r = await createSupabaseTraffic(client).trackingQuality(ctx)
    expect(rpcs[0]!.fn).toBe('brand_tracking_quality')
    if (r.kind !== 'ready') throw new Error('așteptam date')
    expect(r.data.checked_at).toBe('2026-10-06T05:00:00Z')
    expect(r.data.checks.map((c) => [c.id, c.status])).toEqual([['key_events', 'warning'], ['daily_coverage', 'warning'], ['reconciliation', 'warning'], ['unassigned', 'ok'], ['landing_not_set', 'unknown']])
    expect(r.data.checks[0]!.note).toMatch(/Niciun eveniment cheie/)
    expect(r.data.checks[1]!.note).toMatch(/^1 zi din 5 fără nicio sesiune/)
    expect(r.data.checks[2]!.note).toMatch(/diferă cu 1,7/)
    expect(r.data.checks[3]!.note).toMatch(/3,1/)
    expect(r.data.checks[4]!.note).toBe('Fără sesiuni în perioadă.')
  })

  it('calitatea trackingului: fără colectare nu există verificări; o verificare sau o stare necunoscută încalcă contractul', async () => {
    const none = fakeDataClient({ rpc: () => ({ data: { connected: true, checked_at: null, checks: [] } }) })
    expect((await createSupabaseTraffic(none.client).trackingQuality(ctx)).kind).toBe('not_connected')
    const off = fakeDataClient({ rpc: () => ({ data: { connected: false } }) })
    expect((await createSupabaseTraffic(off.client).trackingQuality(ctx)).kind).toBe('not_connected')
    for (const check of [{ id: 'inventat', status: 'ok' }, { id: 'key_events', status: 'excelent' }]) {
      const bad = fakeDataClient({ rpc: () => ({ data: { connected: true, checked_at: '2026-10-06T05:00:00Z', checks: [check] } }) })
      expect((await createSupabaseTraffic(bad.client).trackingQuality(ctx)).kind).toBe('error')
    }
  })
})

describe('createSupabaseSearch', () => {
  it('keywords: filtrul trece la server; poziția lipsă rămâne null', async () => {
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: { connected: true, keywords: [{ id: '102', keyword: 'urinal', url: '', volume: 2400, volume_as_of: '2026-10-07', rank_mobile: null, rank_desktop: null, change_mobile: null, is_brand: true, competitor: null, shared: false }] } }) })
    const r = await createSupabaseSearch(client).keywords(ctx, { keywordType: 'brand' })
    expect(rpcs[0]!.args).toMatchObject({ p_keyword_type: 'brand' })
    expect(r.kind === 'ready' && r.data[0]!.rank_mobile).toBeNull()
  })

  it('fără conexiune: „Sursă neconectată”; golurile de conținut nu se inventează', async () => {
    const { client } = fakeDataClient({ rpc: () => ({ data: { connected: false } }) })
    expect((await createSupabaseSearch(client).landingPages(ctx)).kind).toBe('not_connected')
    expect((await createSupabaseSearch(client).contentGaps(ctx)).kind).toBe('not_connected')
  })

  it('interogările: brandul, perioada și limita trec la server; valorile vin neschimbate, lipsa rămâne null', async () => {
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: { connected: true, total_queries: 310, queries: [{ query: 'urinal', clicks: 20, impressions: 500, ctr: 4, position: 4.8 }, { query: 'fara clickuri', clicks: 0, impressions: 40, ctr: 0, position: null }] } }) })
    const r = await createSupabaseSearch(client).queries(ctx)
    expect(rpcs[0]).toEqual({ fn: 'brand_search_queries', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07', p_limit: 50 } })
    expect(r).toEqual({ kind: 'ready', data: { total_queries: 310, rows: [{ query: 'urinal', clicks: 20, impressions: 500, ctr: 4, position: 4.8 }, { query: 'fara clickuri', clicks: 0, impressions: 40, ctr: 0, position: null }] } })
  })

  it('interogările: neconectat, acces refuzat și răspuns în afara contractului sunt stări diferite', async () => {
    const off = await createSupabaseSearch(fakeDataClient({ rpc: () => ({ data: { connected: false } }) }).client).queries(ctx)
    expect(off).toEqual({ kind: 'not_connected', reason: 'Căutările Google nu sunt încă colectate pentru acest brand.' })
    const denied = await createSupabaseSearch(fakeDataClient({ rpc: () => ({ error: { code: '42501', message: 'x' } }) }).client).queries(ctx)
    expect(denied).toEqual({ kind: 'error', message: 'Nu ai acces la acest spațiu de brand.' })
    for (const data of [{ connected: true, queries: [] }, { connected: true, total_queries: 1 }, { connected: true, total_queries: 1, queries: [{ clicks: 3 }] }]) {
      const bad = await createSupabaseSearch(fakeDataClient({ rpc: () => ({ data }) }).client).queries(ctx)
      expect(bad.kind === 'error' && bad.message).toMatch(/nu respectă contractul/)
    }
  })

  it('distribuția pozițiilor: dispozitivul cardurilor (implicit desktop); săptămâna fără colectare rămâne fără numere', async () => {
    const weeks = [
      { week_start: '2026-09-10', week_end: '2026-09-13', observed_on: '2026-09-11', top3: 1, top10: 2, top20: 1, beyond: 1, unranked: 1, unreadable: 0, total: 6 },
      { week_start: '2026-09-14', week_end: '2026-09-20', observed_on: null, top3: null, top10: null, top20: null, beyond: null, unranked: null, unreadable: null, total: null },
    ]
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: { connected: true, device: 'desktop', weeks } }) })
    const r = await createSupabaseSearch(client).rankDistribution(ctx)
    expect(rpcs[0]).toEqual({ fn: 'brand_rank_distribution', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07', p_device: 'desktop' } })
    expect(r.kind === 'ready' && r.data).toEqual({
      device: 'desktop',
      weeks: [
        { week_start: '2026-09-10', week_end: '2026-09-13', observed_on: '2026-09-11', counts: { top3: 1, top10: 2, top20: 1, beyond: 1, unranked: 1, unreadable: 0, total: 6 } },
        { week_start: '2026-09-14', week_end: '2026-09-20', observed_on: null, counts: null },
      ],
    })
    const mobile = fakeDataClient({ rpc: () => ({ data: { connected: true, device: 'mobile', weeks: [] } }) })
    await createSupabaseSearch(mobile.client).rankDistribution({ ...ctx, filters: { device: 'mobile' } })
    expect(mobile.rpcs[0]!.args).toMatchObject({ p_device: 'mobile' })
  })

  it('distribuția pozițiilor: neconectat; o săptămână colectată cu un număr lipsă încalcă contractul (nu devine zero)', async () => {
    const off = await createSupabaseSearch(fakeDataClient({ rpc: () => ({ data: { connected: false } }) }).client).rankDistribution(ctx)
    expect(off).toEqual({ kind: 'not_connected', reason: 'Pozițiile în căutări nu sunt încă colectate pentru acest brand.' })
    const partial = { week_start: '2026-09-14', week_end: '2026-09-20', observed_on: '2026-09-18', top3: 1, top10: null, top20: 0, beyond: 0, unranked: 0, unreadable: 0, total: 1 }
    for (const data of [{ connected: true, device: 'desktop', weeks: [partial] }, { connected: true, device: 'tablet', weeks: [] }, { connected: true, device: 'desktop' }, { connected: true, device: 'desktop', weeks: [{ week_start: '2026-09-14' }] }]) {
      const bad = await createSupabaseSearch(fakeDataClient({ rpc: () => ({ data }) }).client).rankDistribution(ctx)
      expect(bad.kind === 'error' && bad.message).toMatch(/nu respectă contractul/)
    }
  })

  it('indexarea: starea și numerele vin clasificate de server; lipsa rămâne null', async () => {
    const url = { url: 'https://site.test/a', priority: true, state: 'not_indexed', verdict: 'NEUTRAL', coverage_state: 'Crawled - currently not indexed', indexing_state: '', robots_txt_state: null, page_fetch_state: null, crawled_as: null, last_crawl_time: null, crawl_age_days: null, crawl_bucket: 'unknown', google_canonical: null, user_canonical: null, canonical_matches: null, inspected_on: '2026-11-10' }
    const fresh = { ...url, url: 'https://site.test/b', last_crawl_time: '2026-11-07T08:00:00+00:00', crawl_age_days: '3', crawl_bucket: 'within_7' }
    const data = { connected: true, inspected_on: '2026-11-10', summary: { total: 2, indexed: 0, not_indexed: 2, unknown: 0, canonical_mismatch: 0 }, crawl: { within_7: 1, within_14: 0, within_30: 0, older: 0, unknown: '1', recent: 1 }, urls: [url, fresh], priority_urls: [{ id: 'p1', url: 'https://site.test/a', inspected: true }] }
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data }) })
    const r = await createSupabaseSearch(client).indexStatus('b1')
    expect(rpcs[0]).toEqual({ fn: 'brand_index_status', args: { p_brand_id: 'b1' } })
    if (r.kind !== 'ready') throw new Error('așteptam date')
    expect(r.data.summary).toEqual({ total: 2, indexed: 0, not_indexed: 2, unknown: 0, canonical_mismatch: 0 })
    // Prospețimea accesării: intervalele și zilele vin de la server; fără dată de accesare, zilele rămân null (nu 0).
    expect(r.data.crawl).toEqual({ within_7: 1, within_14: 0, within_30: 0, older: 0, unknown: 1, recent: 1 })
    expect(r.data.urls.map((u) => [u.crawl_age_days, u.crawl_bucket])).toEqual([[null, 'unknown'], [3, 'within_7']])
    expect(r.data.urls[0]).toMatchObject({ state: 'not_indexed', indexing_state: null, canonical_matches: null, priority: true })
    expect(r.data.priority_urls).toEqual([{ id: 'p1', url: 'https://site.test/a', inspected: true }])
  })

  it('indexarea: neconectat, stare necunoscută și sumar incomplet', async () => {
    const off = fakeDataClient({ rpc: () => ({ data: { connected: false } }) })
    expect((await createSupabaseSearch(off.client).indexStatus('b1')).kind).toBe('not_connected')
    const crawl = { within_7: 0, within_14: 0, within_30: 0, older: 0, unknown: 1, recent: 0 }
    const base = { connected: true, inspected_on: null, priority_urls: [], crawl }
    const badState = fakeDataClient({ rpc: () => ({ data: { ...base, summary: { total: 1, indexed: 0, not_indexed: 0, unknown: 1, canonical_mismatch: 0 }, urls: [{ url: 'https://site.test/a', state: 'inventat', inspected_on: '2026-11-10' }] } }) })
    expect((await createSupabaseSearch(badState.client).indexStatus('b1')).kind).toBe('error')
    const noSummary = fakeDataClient({ rpc: () => ({ data: { ...base, summary: { total: 0 }, urls: [] } }) })
    expect((await createSupabaseSearch(noSummary.client).indexStatus('b1')).kind).toBe('error')
    // Prospețimea: fără `crawl`, cu un interval lipsă sau cu un interval necunoscut pe URL, răspunsul e respins, nu completat cu zero.
    const summary = { total: 1, indexed: 0, not_indexed: 0, unknown: 1, canonical_mismatch: 0 }
    const url = { url: 'https://site.test/a', state: 'unknown', inspected_on: '2026-11-10', crawl_age_days: null, crawl_bucket: 'unknown' }
    const run = (data: unknown) => createSupabaseSearch(fakeDataClient({ rpc: () => ({ data }) }).client).indexStatus('b1')
    expect((await run({ ...base, summary, urls: [url] })).kind).toBe('ready')
    expect((await run({ ...base, crawl: undefined, summary, urls: [url] })).kind).toBe('error')
    expect((await run({ ...base, crawl: { ...crawl, older: null }, summary, urls: [url] })).kind).toBe('error')
    expect((await run({ ...base, summary, urls: [{ ...url, crawl_bucket: 'demult' }] })).kind).toBe('error')
    expect((await run({ ...base, summary, urls: [{ ...url, crawl_bucket: undefined }] })).kind).toBe('error')
  })

  it('lista prioritară: scrierea trimite brandul, clientul și autorul; md5-ul îl calculează baza', async () => {
    const { client, calls } = fakeDataClient({ userId: 'u1' })
    const brand = { id: 'b1', tenant_id: 't1' } as Parameters<ReturnType<typeof createSupabaseSearch>['addIndexUrl']>[0]
    expect((await createSupabaseSearch(client).addIndexUrl(brand, '  https://site.test/a  ')).kind).toBe('ready')
    expect(calls[0]).toMatchObject({ table: 'index_urls', op: 'insert', payload: { tenant_id: 't1', brand_id: 'b1', url: 'https://site.test/a', created_by: 'u1' } })
    expect(Object.keys(calls[0]!.payload as object)).not.toContain('url_md5')
    expect((await createSupabaseSearch(client).removeIndexUrl('p1')).kind).toBe('ready')
    expect(calls[1]).toMatchObject({ table: 'index_urls', op: 'delete', filters: [['id', 'eq', 'p1']] })
  })

  it('lista prioritară: mesaje pentru dublură, plafon, adresă invalidă și lipsa dreptului', async () => {
    const brand = { id: 'b1', tenant_id: 't1' } as Parameters<ReturnType<typeof createSupabaseSearch>['addIndexUrl']>[0]
    const msg = async (error: { code: string; message: string }) => {
      const r = await createSupabaseSearch(fakeDataClient({ userId: 'u1', errors: { index_urls: error } }).client).addIndexUrl(brand, 'https://site.test/a')
      return r.kind === 'error' ? r.message : r.kind
    }
    expect(await msg({ code: '23505', message: 'duplicate' })).toBe('URL-ul e deja în listă.')
    expect(await msg({ code: '23514', message: 'Un brand poate avea cel mult 150 de URL-uri prioritare' })).toMatch(/150 de URL-uri/)
    expect(await msg({ code: '23514', message: 'check' })).toMatch(/http:\/\/ sau https:\/\//)
    expect(await msg({ code: '42501', message: 'rls' })).toBe('Nu ai dreptul să modifici lista de URL-uri a acestui brand.')
    const anon = fakeDataClient({ userId: null })
    expect((await createSupabaseSearch(anon.client).addIndexUrl(brand, 'https://site.test/a')).kind).toBe('error')
    expect(anon.calls).toHaveLength(0)
  })
})
