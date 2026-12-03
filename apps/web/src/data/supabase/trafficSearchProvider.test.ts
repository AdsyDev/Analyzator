import { describe, expect, it } from 'vitest'
import type { QueryContext } from '../../contracts'
import { fakeDataClient } from '../../test/fakeDataClient'
import { shareSample, shareWire, splitSample } from '../../test/searchShare'
import { createSupabaseSearch, createSupabaseTraffic, parseSearchSplit, parseShareOfSearch } from './trafficSearchProvider'

const ctx: QueryContext = { brandId: 'b1', period: { preset: '28d', from: '2026-09-10', to: '2026-10-07' }, comparison: 'previous', filters: {} }

/** Un răspuns fără nicio verificare de sitemap sau de date structurate (decizia BC). */
const NO_CHECKS = { structured_data: { checked: 0, detected: 0, valid: 0, types: [] }, sitemaps: { checked_on: null, items: [] } }
const NO_RICH = { rich_checked: false, rich_verdict: null, rich_valid: null, rich_types: [] }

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

  it('dispozitivele și treptele (decizia BD): numerele și procentele vin de la server; lipsa rămâne null', async () => {
    const data = {
      connected: true, complete: true, coverage: { traffic_days: 28, missing_days: 0, covered_from: '2026-08-01' }, device: null, sessions: 200, data_as_of: '2026-10-07',
      devices: [{ device: 'mobile', sessions: 100, share_pct: 50 }, { device: 'desktop', sessions: 90, share_pct: 45 }, { device: 'tablet', sessions: 8, share_pct: 4 }, { device: 'other', sessions: 2, share_pct: 1 }],
      funnel: { sessions: 200, engaged_sessions: 110, key_event_sessions: 34, engaged_pct: 55, key_event_pct: 17 },
    }
    const run = (d: unknown, device: 'mobile' | 'desktop' | 'tablet' | null = null) => {
      const f = fakeDataClient({ rpc: () => ({ data: d }) })
      return createSupabaseTraffic(f.client).devices(ctx, device).then((r) => ({ r, rpcs: f.rpcs }))
    }
    const { r, rpcs } = await run(data)
    if (r.kind !== 'ready') throw new Error('așteptam date')
    expect(rpcs).toEqual([{ fn: 'brand_traffic_devices', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07', p_device: null } }])
    expect(r.data).toEqual({ device: null, sessions: 200, devices: data.devices, funnel: data.funnel, data_as_of: '2026-10-07' })

    // Treapta a treia fără valoare rămâne null; numerele venite ca text se citesc ca numere.
    const partial = await run({ ...data, sessions: '200', funnel: { ...data.funnel, key_event_sessions: null, key_event_pct: null } })
    expect(partial.r.kind === 'ready' && [partial.r.data.sessions, partial.r.data.funnel.key_event_sessions, partial.r.data.funnel.key_event_pct]).toEqual([200, null, null])

    // Cu filtru: treptele pe dispozitivul cerut, împărțirea întreagă.
    const mobile = await run({ ...data, device: 'mobile', funnel: { sessions: 100, engaged_sessions: 40, key_event_sessions: 8, engaged_pct: 40, key_event_pct: 8 } }, 'mobile')
    expect(mobile.rpcs[0]?.args).toMatchObject({ p_device: 'mobile' })
    expect(mobile.r.kind === 'ready' && [mobile.r.data.device, mobile.r.data.funnel.sessions, mobile.r.data.devices.length]).toEqual(['mobile', 100, 4])
    const noRows = await run({ ...data, device: 'tablet', funnel: { sessions: null, engaged_sessions: null, key_event_sessions: null, engaged_pct: null, key_event_pct: null } }, 'tablet')
    expect(noRows.r.kind === 'ready' && noRows.r.data.funnel.sessions).toBeNull()

    // Neconectat, acoperire incompletă și perioadă fără nicio zi: blocurile nu au ce arăta (nu e eroare).
    expect((await run({ connected: false })).r.kind).toBe('not_connected')
    const before = { connected: true, complete: false, coverage: { traffic_days: 90, missing_days: 55, covered_from: '2026-10-29' }, device: null, sessions: null, devices: [], funnel: null, data_as_of: null }
    const gap = (await run(before)).r
    expect(gap.kind === 'not_connected' && gap.reason).toBe('Împărțirea traficului pe dispozitive e colectată din 29 oct. 2026. 55 de zile cu trafic din perioada aleasă nu o au, așa că nu afișăm numere pe o parte din perioadă.')
    const one = (await run({ ...before, coverage: { traffic_days: 28, missing_days: 1, covered_from: '2026-09-11' } })).r
    expect(one.kind === 'not_connected' && one.reason).toMatch(/O zi cu trafic din perioada aleasă nu o are/)
    const never = (await run({ ...before, coverage: { traffic_days: 28, missing_days: 28, covered_from: null } })).r
    expect(never.kind === 'not_connected' && never.reason).toMatch(/nu a fost colectată încă/)
    const noDays = (await run({ ...data, coverage: { traffic_days: 0, missing_days: 0, covered_from: '2026-08-01' }, sessions: null, devices: [], data_as_of: null, funnel: { sessions: null, engaged_sessions: null, key_event_sessions: null, engaged_pct: null, key_event_pct: null } })).r
    expect(noDays.kind === 'not_connected' && noDays.reason).toBe('Nicio zi cu trafic colectat în perioada aleasă.')

    for (const [name, bad, device] of [
      ['fără `complete`', { ...data, complete: undefined }, null],
      ['fără acoperire', { ...data, coverage: undefined }, null],
      ['incomplet, dar fără zile lipsă', { ...before, coverage: { traffic_days: 90, missing_days: 0, covered_from: '2026-10-29' } }, null],
      ['complet, dar cu zile lipsă', { ...data, coverage: { traffic_days: 28, missing_days: 2, covered_from: '2026-08-01' } }, null],
      ['mai multe zile lipsă decât zile cu trafic', { ...before, coverage: { traffic_days: 5, missing_days: 6, covered_from: null } }, null],
      ['dispozitiv necunoscut', { ...data, devices: [{ device: 'watch', sessions: 200, share_pct: 100 }] }, null],
      ['același dispozitiv de două ori', { ...data, devices: [{ device: 'mobile', sessions: 100, share_pct: 50 }, { device: 'mobile', sessions: 100, share_pct: 50 }] }, null],
      ['dispozitivele nu se adună la total', { ...data, sessions: 250, funnel: { ...data.funnel, sessions: 250 } }, null],
      ['sesiuni fracționare', { ...data, devices: [{ device: 'mobile', sessions: 99.5, share_pct: 50 }, ...data.devices.slice(1)] }, null],
      ['pondere peste 100', { ...data, devices: [{ device: 'mobile', sessions: 100, share_pct: 150 }, ...data.devices.slice(1)] }, null],
      ['listă goală cu total', { ...data, devices: [] }, null],
      ['treaptă mai mare decât sesiunile', { ...data, funnel: { ...data.funnel, engaged_sessions: 201 } }, null],
      ['prima treaptă diferă de total, fără filtru', { ...data, funnel: { ...data.funnel, sessions: 150, engaged_sessions: 110 } }, null],
      ['procent fără sesiuni', { ...data, device: 'tablet', funnel: { sessions: null, engaged_sessions: null, key_event_sessions: null, engaged_pct: 10, key_event_pct: null } }, 'tablet'],
      ['fără trepte', { ...data, funnel: null }, null],
      ['treptele pe alt dispozitiv decât cel cerut', { ...data, device: 'desktop', funnel: { ...data.funnel, sessions: 90, engaged_sessions: 50, key_event_sessions: 4 } }, 'mobile'],
      ['filtru necunoscut în răspuns', { ...data, device: 'other' }, null],
    ] as const) {
      const out = (await run(bad, device)).r
      expect(out.kind === 'error' && out.message, name).toMatch(/nu respectă contractul/)
    }
    const denied = await createSupabaseTraffic(fakeDataClient({ rpc: () => ({ error: { code: '42501' } }) }).client).devices(ctx, null)
    expect(denied.kind === 'error' && denied.message).toBe('Nu ai acces la acest spațiu de brand.')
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
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: { connected: true, terms_configured: false, total_queries: 310, queries: [{ query: 'urinal', is_brand: null, clicks: 20, impressions: 500, ctr: 4, position: 4.8 }, { query: 'fara clickuri', is_brand: null, clicks: 0, impressions: 40, ctr: 0, position: null }] } }) })
    const r = await createSupabaseSearch(client).queries(ctx)
    expect(rpcs[0]).toEqual({ fn: 'brand_search_queries', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07', p_limit: 50 } })
    expect(r).toEqual({ kind: 'ready', data: { total_queries: 310, terms_configured: false, rows: [{ query: 'urinal', is_brand: null, clicks: 20, impressions: 500, ctr: 4, position: 4.8 }, { query: 'fara clickuri', is_brand: null, clicks: 0, impressions: 40, ctr: 0, position: null }] } })
  })

  it('interogările: neconectat, acces refuzat și răspuns în afara contractului sunt stări diferite', async () => {
    const off = await createSupabaseSearch(fakeDataClient({ rpc: () => ({ data: { connected: false } }) }).client).queries(ctx)
    expect(off).toEqual({ kind: 'not_connected', reason: 'Căutările Google nu sunt încă colectate pentru acest brand.' })
    const denied = await createSupabaseSearch(fakeDataClient({ rpc: () => ({ error: { code: '42501', message: 'x' } }) }).client).queries(ctx)
    expect(denied).toEqual({ kind: 'error', message: 'Nu ai acces la acest spațiu de brand.' })
    const bads = [
      { connected: true, terms_configured: false, queries: [] },
      { connected: true, terms_configured: false, total_queries: 1 },
      { connected: true, terms_configured: false, total_queries: 1, queries: [{ clicks: 3, is_brand: null }] },
      // Decizia BA: fără `terms_configured`, cu tipul lipsă sau cu un tip venit deși brandul nu are termeni.
      { connected: true, total_queries: 1, queries: [{ query: 'x', is_brand: null, clicks: 3 }] },
      { connected: true, terms_configured: true, total_queries: 1, queries: [{ query: 'x', clicks: 3 }] },
      { connected: true, terms_configured: true, total_queries: 1, queries: [{ query: 'x', is_brand: 'da', clicks: 3 }] },
      { connected: true, terms_configured: false, total_queries: 1, queries: [{ query: 'x', is_brand: true, clicks: 3 }] },
    ]
    for (const data of bads) {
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
    const url = { url: 'https://site.test/a', priority: true, state: 'not_indexed', verdict: 'NEUTRAL', coverage_state: 'Crawled - currently not indexed', indexing_state: '', robots_txt_state: null, page_fetch_state: null, crawled_as: null, last_crawl_time: null, crawl_age_days: null, crawl_bucket: 'unknown', google_canonical: null, user_canonical: null, canonical_matches: null, ...NO_RICH, inspected_on: '2026-11-10' }
    const fresh = { ...url, url: 'https://site.test/b', last_crawl_time: '2026-11-07T08:00:00+00:00', crawl_age_days: '3', crawl_bucket: 'within_7' }
    const data = { connected: true, inspected_on: '2026-11-10', summary: { total: 2, indexed: 0, not_indexed: 2, unknown: 0, canonical_mismatch: 0 }, crawl: { within_7: 1, within_14: 0, within_30: 0, older: 0, unknown: '1', recent: 1 }, ...NO_CHECKS, urls: [url, fresh], priority_urls: [{ id: 'p1', url: 'https://site.test/a', inspected: true }] }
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
    const base = { connected: true, inspected_on: null, priority_urls: [], crawl, ...NO_CHECKS }
    const badState = fakeDataClient({ rpc: () => ({ data: { ...base, summary: { total: 1, indexed: 0, not_indexed: 0, unknown: 1, canonical_mismatch: 0 }, urls: [{ url: 'https://site.test/a', state: 'inventat', inspected_on: '2026-11-10' }] } }) })
    expect((await createSupabaseSearch(badState.client).indexStatus('b1')).kind).toBe('error')
    const noSummary = fakeDataClient({ rpc: () => ({ data: { ...base, summary: { total: 0 }, urls: [] } }) })
    expect((await createSupabaseSearch(noSummary.client).indexStatus('b1')).kind).toBe('error')
    // Prospețimea: fără `crawl`, cu un interval lipsă sau cu un interval necunoscut pe URL, răspunsul e respins, nu completat cu zero.
    const summary = { total: 1, indexed: 0, not_indexed: 0, unknown: 1, canonical_mismatch: 0 }
    const url = { url: 'https://site.test/a', state: 'unknown', inspected_on: '2026-11-10', crawl_age_days: null, crawl_bucket: 'unknown', ...NO_RICH }
    const run = (data: unknown) => createSupabaseSearch(fakeDataClient({ rpc: () => ({ data }) }).client).indexStatus('b1')
    expect((await run({ ...base, summary, urls: [url] })).kind).toBe('ready')
    expect((await run({ ...base, crawl: undefined, summary, urls: [url] })).kind).toBe('error')
    expect((await run({ ...base, crawl: { ...crawl, older: null }, summary, urls: [url] })).kind).toBe('error')
    expect((await run({ ...base, summary, urls: [{ ...url, crawl_bucket: 'demult' }] })).kind).toBe('error')
    expect((await run({ ...base, summary, urls: [{ ...url, crawl_bucket: undefined }] })).kind).toBe('error')
  })

  it('indexarea, sitemapuri și date structurate (decizia BC): stările și numărătorile vin de la server; lipsa rămâne null', async () => {
    const url = { url: 'https://site.test/a', priority: false, state: 'indexed', inspected_on: '2026-11-10', crawl_age_days: 1, crawl_bucket: 'within_7' }
    const urls = [
      { ...url, rich_checked: true, rich_verdict: 'PASS', rich_valid: true, rich_types: ['Breadcrumbs', 'FAQ'] },
      { ...url, url: 'https://site.test/b', rich_checked: true, rich_verdict: 'FAIL', rich_valid: false, rich_types: ['FAQ'] },
      { ...url, url: 'https://site.test/c', rich_checked: true, rich_verdict: null, rich_valid: null, rich_types: [] },
      { ...url, url: 'https://site.test/d', ...NO_RICH },
    ]
    const map = { path: 'https://site.test/sitemap.xml', is_index: true, type: 'sitemap', state: 'ok', last_submitted: '2026-10-01T08:00:00+00:00', last_downloaded: '2026-11-09T04:10:00+00:00', errors: 0, warnings: 0, urls_submitted: 120 }
    const pending = { path: 'https://site.test/nou.xml', is_index: null, type: null, state: 'pending', last_submitted: null, last_downloaded: null, errors: null, warnings: null, urls_submitted: null }
    const data = {
      connected: true, inspected_on: '2026-11-10', summary: { total: 4, indexed: 4, not_indexed: 0, unknown: 0, canonical_mismatch: 0 }, crawl: { within_7: 4, within_14: 0, within_30: 0, older: 0, unknown: 0, recent: 4 },
      structured_data: { checked: 3, detected: 2, valid: 1, types: [{ type: 'FAQ', urls: 2 }, { type: 'Breadcrumbs', urls: 1 }] },
      sitemaps: { checked_on: '2026-11-10', items: [map, pending] },
      urls, priority_urls: [],
    }
    const run = (d: unknown) => createSupabaseSearch(fakeDataClient({ rpc: () => ({ data: d }) }).client).indexStatus('b1')
    const r = await run(data)
    if (r.kind !== 'ready') throw new Error('așteptam date')
    expect(r.data.structured_data).toEqual(data.structured_data)
    expect(r.data.sitemaps).toEqual({ checked_on: '2026-11-10', items: [map, pending] })
    expect(r.data.urls.map((u) => [u.rich_checked, u.rich_verdict, u.rich_valid, u.rich_types])).toEqual([[true, 'PASS', true, ['Breadcrumbs', 'FAQ']], [true, 'FAIL', false, ['FAQ']], [true, null, null, []], [false, null, null, []]])
    // Nicio citire a sitemapurilor și lista goală sunt răspunsuri valide și diferite.
    const none = await run({ ...data, sitemaps: { checked_on: null, items: [] } })
    expect(none.kind === 'ready' && none.data.sitemaps).toEqual({ checked_on: null, items: [] })
    const empty = await run({ ...data, sitemaps: { checked_on: '2026-11-10', items: [] } })
    expect(empty.kind === 'ready' && empty.data.sitemaps.checked_on).toBe('2026-11-10')

    for (const [name, bad] of [
      ['fără date structurate', { ...data, structured_data: undefined }],
      ['fără sitemapuri', { ...data, sitemaps: undefined }],
      ['numărătoare lipsă', { ...data, structured_data: { ...data.structured_data, valid: null } }],
      ['mai multe detectate decât verificate', { ...data, structured_data: { ...data.structured_data, detected: 4 } }],
      ['mai multe valide decât verificate', { ...data, structured_data: { ...data.structured_data, valid: 4 } }],
      ['tip fără nume', { ...data, structured_data: { ...data.structured_data, types: [{ type: '', urls: 1 }] } }],
      ['tip pe zero pagini', { ...data, structured_data: { ...data.structured_data, types: [{ type: 'FAQ', urls: 0 }] } }],
      ['stare de sitemap necunoscută', { ...data, sitemaps: { checked_on: '2026-11-10', items: [{ ...map, state: 'perfect' }] } }],
      ['erori negative', { ...data, sitemaps: { checked_on: '2026-11-10', items: [{ ...map, errors: -1 }] } }],
      ['erori lipsă din răspuns (nu null)', { ...data, sitemaps: { checked_on: '2026-11-10', items: [{ ...map, errors: undefined }] } }],
      ['adrese ca text', { ...data, sitemaps: { checked_on: '2026-11-10', items: [{ ...map, urls_submitted: '120' }] } }],
      ['sitemap fără cale', { ...data, sitemaps: { checked_on: '2026-11-10', items: [{ ...map, path: '' }] } }],
      ['sitemapuri fără ziua citirii', { ...data, sitemaps: { checked_on: null, items: [map] } }],
      ['URL fără câmpul „citit”', { ...data, urls: [{ ...url }] }],
      ['URL necitit, dar cu tipuri', { ...data, urls: [{ ...url, rich_checked: false, rich_verdict: null, rich_valid: null, rich_types: ['FAQ'] }] }],
      ['URL necitit, dar cu verdict', { ...data, urls: [{ ...url, rich_checked: false, rich_verdict: 'PASS', rich_valid: true, rich_types: [] }] }],
      ['tipuri care nu sunt texte', { ...data, urls: [{ ...url, rich_checked: true, rich_verdict: null, rich_valid: null, rich_types: [1] }] }],
    ] as const) {
      const out = await run(bad)
      expect(out.kind === 'error' && out.message, name).toMatch(/nu respectă contractul/)
    }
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

type Wire = Record<string, any>
const copy = <T,>(v: T): Wire => JSON.parse(JSON.stringify(v)) as Wire

describe('cota de căutare (decizia BA)', () => {
  it('cere `brand_share_of_search` cu sfârșitul perioadei și întoarce volumele, cotele și locul serverului, neschimbate', async () => {
    const { client, rpcs, calls } = fakeDataClient({ rpc: () => ({ data: shareWire() }) })
    const r = await createSupabaseSearch(client).shareOfSearch(ctx)
    expect(rpcs).toEqual([{ fn: 'brand_share_of_search', args: { p_brand_id: 'b1', p_on: '2026-10-07' } }])
    // Providerul nu citește termenii sau cuvintele urmărite și nu calculează nimic.
    expect(calls).toEqual([])
    expect(r).toEqual({ kind: 'ready', data: shareSample() })
  })

  it('când serverul spune că nu se poate calcula, e lipsă de date cu motivul lui, nu o cotă de 100 % sau de zero', async () => {
    const d = shareWire() as Wire
    d.channel = { key: 'search', status: 'unavailable', reason: 'Brandul nu are încă termeni de brand configurați.', data_as_of: null, total: null, min_sample: null, rank: null, cells: Object.fromEntries(['b1', 'c1', 'c2', 'c3'].map((id) => [id, { value: null, share_pct: null, included: false, reason: null }])) }
    const r = await createSupabaseSearch(fakeDataClient({ rpc: () => ({ data: d }) }).client).shareOfSearch(ctx)
    expect(r).toEqual({ kind: 'not_connected', reason: 'Brandul nu are încă termeni de brand configurați.' })
  })

  it('sursa neconectată, lipsa setului de competitori și accesul refuzat sunt stări diferite', async () => {
    const of = async (rpc: () => unknown) => createSupabaseSearch(fakeDataClient({ rpc: rpc as never }).client).shareOfSearch(ctx)
    expect(await of(() => ({ data: { connected: false } }))).toEqual({ kind: 'not_connected', reason: 'Pozițiile în căutări nu sunt încă colectate pentru acest brand.' })
    expect(await of(() => ({ data: { connected: true, has_set: false } }))).toEqual({ kind: 'not_connected', reason: 'Brandul nu are încă un set de competitori cu care să fie comparat.' })
    expect(await of(() => ({ error: { code: '42501', message: 'x' } }))).toEqual({ kind: 'error', message: 'Nu ai acces la acest spațiu de brand.' })
    expect((await of(() => ({ data: { connected: true } }))).kind).toBe('error')
  })

  it.each<[string, (d: Wire) => void]>([
    ['alt canal', (d) => { d.channel.key = 'ai' }],
    ['stare necunoscută', (d) => { d.channel.status = 'estimat' }],
    ['parțial fără motiv', (d) => { d.channel.reason = null }],
    ['fără motiv când lipsește', (d) => { d.channel.status = 'unavailable'; d.channel.reason = null }],
    ['total lipsă', (d) => { d.channel.total = null }],
    ['fără loc', (d) => { d.channel.rank = null }],
    ['loc mai mare decât numărul de branduri', (d) => { d.channel.rank = { position: 3, of: 2 } }],
    ['numărul de branduri comparate nu se potrivește', (d) => { d.channel.rank = { position: 1, of: 4 } }],
    ['o entitate fără celulă', (d) => { delete d.channel.cells.c3 }],
    ['o celulă pentru cineva din afara setului', (d) => { d.channel.cells.x = { value: 1, share_pct: 1, included: true, reason: null } }],
    ['inclus fără volum', (d) => { d.channel.cells.c1.value = null }],
    ['lăsat pe dinafară, dar cu cotă (zero în loc de lipsă)', (d) => { d.channel.cells.c2.share_pct = 0 }],
    ['cotă peste 100 %', (d) => { d.channel.cells.b1.share_pct = 142 }],
    ['brandul nu e primul', (d) => { d.entities.reverse() }],
    ['brandul fără cotă', (d) => { d.channel.cells.b1 = { value: null, share_pct: null, included: false, reason: null }; d.channel.rank = { position: 1, of: 1 } }],
    ['dată invalidă', (d) => { d.channel.data_as_of = '21 nov' }],
    ['entitate fără nume', (d) => { d.entities[1].name = '' }],
  ])('%s → răspuns respins, nu completat', (_name, change) => {
    const d = copy(shareWire())
    change(d)
    expect(parseShareOfSearch(d)).toBeNull()
  })
})

describe('căutări de brand și căutări generice (decizia BA)', () => {
  const wire = (over: Wire = {}) => ({ connected: true, configured: true, ...copy(splitSample()), ...over })

  it('cere `brand_search_split` pe perioada aleasă; clickurile și ponderile vin neschimbate', async () => {
    const { client, rpcs, calls } = fakeDataClient({ rpc: () => ({ data: wire() }) })
    const r = await createSupabaseSearch(client).brandSplit(ctx)
    expect(rpcs).toEqual([{ fn: 'brand_search_split', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07' } }])
    expect(calls).toEqual([])
    expect(r).toEqual({ kind: 'ready', data: splitSample() })
  })

  it('fără termeni, fără sursă sau fără interogări în perioadă: lipsă de date, fiecare cu motivul ei', async () => {
    const of = async (data: unknown) => createSupabaseSearch(fakeDataClient({ rpc: () => ({ data }) as never }).client).brandSplit(ctx)
    expect(await of({ connected: false })).toEqual({ kind: 'not_connected', reason: 'Căutările Google nu sunt încă colectate pentru acest brand.' })
    expect(await of({ connected: true, configured: false })).toEqual({ kind: 'not_connected', reason: 'Brandul nu are încă termeni de brand configurați.' })
    const empty = wire({ total_clicks: null, brand: { clicks: null, queries: 0, share: null }, generic: { clicks: null, queries: 0, share: null }, unspecified: { clicks: null, share: null } })
    expect(await of(empty)).toEqual({ kind: 'not_connected', reason: 'Nicio interogare cu date în perioada aleasă.' })
  })

  it('totalul necunoscut rămâne null: nespecificatul nu devine zero', () => {
    const d = wire({ total_clicks: null, unspecified: { clicks: null, share: null }, brand: { clicks: 3, queries: 1, share: 75 }, generic: { clicks: 1, queries: 1, share: 25 } })
    expect(parseSearchSplit(d)).toMatchObject({ total_clicks: null, unspecified: { clicks: null, share: null }, brand: { clicks: 3, share: 75 } })
  })

  it.each<[string, (d: Wire) => void]>([
    ['fără numărul de termeni', (d) => { delete d.terms }],
    ['zero termeni, deși e configurat', (d) => { d.terms = 0 }],
    ['pondere peste 100 %', (d) => { d.brand.share = 165 }],
    ['clickuri care nu sunt număr', (d) => { d.generic.clicks = 'șapte' }],
    ['fără numărul de interogări', (d) => { delete d.brand.queries }],
    ['fără partea nespecificată', (d) => { delete d.unspecified }],
    ['o grupă cu date și cealaltă fără', (d) => { d.generic.clicks = null }],
  ])('%s → răspuns respins', (_name, change) => {
    const d = wire()
    change(d)
    expect(parseSearchSplit(d)).toBeNull()
  })
})
