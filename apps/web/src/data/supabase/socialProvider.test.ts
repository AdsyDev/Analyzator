import { describe, expect, it } from 'vitest'
import type { QueryContext } from '../../contracts'
import { fakeDataClient } from '../../test/fakeDataClient'
import { createSupabaseSocial } from './socialProvider'

const ctx: QueryContext = { brandId: 'b1', period: { preset: '28d', from: '2026-09-10', to: '2026-10-07' }, comparison: 'previous', filters: {} }
const report = {
  connected: true, data_as_of: '2026-10-07', imported_at: '2026-10-08T05:00:00Z', platforms: ['instagram', 'tiktok'],
  kpis: [
    { key: 'posts', value: 2, comparison_value: 1, change: 100, status: 'ok' },
    { key: 'net_growth', value: null, comparison_value: null, change: null, status: 'unavailable' },
    { key: 'reach', value: null, comparison_value: null, change: null, status: 'unavailable' },
  ],
  interactions_per_post: { value: '14.5', comparison_value: 6, change: 141.7, status: 'ok', posts: 2, maturity_days: 7 },
  posts: [
    { id: 'tiktok:p2', published_at: '2026-10-06T22:30:00+00:00', platform: 'tiktok', excerpt: 'nouă', permalink: null, age_days: 1, mature: false, reach: null, impressions: null, interactions: null },
    { id: 'instagram:p1', published_at: '2026-10-01T10:00:00+00:00', platform: 'instagram', excerpt: 'prima', permalink: 'https://ig.test/p1', age_days: 6, mature: false, reach: null, impressions: '180', interactions: 9 },
  ],
}

describe('createSupabaseSocial', () => {
  it('un singur apel brand_social pentru KPI-uri, postări și calendar; valorile vin de la server', async () => {
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: report }) })
    const p = createSupabaseSocial(client)
    const [s, posts, cal] = await Promise.all([p.summary(ctx, { platform: null, format: null }), p.posts(ctx, { platform: null, format: null }), p.calendar(ctx, { platform: null, format: null })])
    expect(rpcs).toHaveLength(1)
    expect(rpcs[0]!.args).toMatchObject({ p_brand_id: 'b1', p_platform: null, p_start: '2026-09-10', p_end: '2026-10-07' })
    expect(s.kind === 'ready' && s.data.kpis.map((k) => [k.key, k.value, k.status])).toEqual([['posts', 2, 'ok'], ['net_growth', null, 'unavailable'], ['interactions_per_post', 14.5, 'ok'], ['reach', null, 'unavailable']])
    expect(posts.kind === 'ready' && posts.data[1]).toMatchObject({ id: 'instagram:p1', impressions: 180, interactions: 9, format: null, topic: null })
    expect(posts.kind === 'ready' && posts.data[0]!.interactions).toBeNull()
    // Ziua în Europe/Bucharest: 22:30 UTC pe 6 octombrie este 7 octombrie.
    expect(cal.kind === 'ready' && cal.data.map((c) => [c.date, c.has_performance])).toEqual([['2026-10-07', false], ['2026-10-01', true]])
  })

  it('fără Planable: „Sursă neconectată”, nu zero', async () => {
    const { client } = fakeDataClient({ rpc: () => ({ data: { connected: false } }) })
    expect((await createSupabaseSocial(client).summary(ctx, { platform: null, format: null })).kind).toBe('not_connected')
  })

  it('formatul și subiectul nu se inventează', async () => {
    const { client, rpcs } = fakeDataClient()
    const p = createSupabaseSocial(client)
    expect((await p.groups(ctx, { platform: null, format: null })).kind).toBe('not_connected')
    expect(rpcs).toHaveLength(0)
  })

  it('competiția publică vine din Planable Competitors (SQL); fără colectare, „Sursă neconectată”, nu zero', async () => {
    const items = [
      { label: 'C1', name: 'Prostamol', posts_per_week: 1.05, followers: 1010, public_interactions_per_post: 30, as_of: '2026-10-06', status: 'ok', reason: null },
      { label: 'C2', name: 'Uronova', posts_per_week: null, followers: null, public_interactions_per_post: null, as_of: null, status: 'unavailable', reason: 'Niciun profil' },
    ]
    const ok = fakeDataClient({ rpc: () => ({ data: { has_set: true, connected: true, items } }) })
    const r = await createSupabaseSocial(ok.client).competitors(ctx)
    expect(ok.rpcs.at(-1)).toMatchObject({ fn: 'brand_social_competitors', args: { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to } })
    expect(r).toEqual({ kind: 'ready', data: [
      { label: 'C1', name: 'Prostamol', posts_per_week: 1.05, followers: 1010, public_interactions_per_post: 30, as_of: '2026-10-06' },
      { label: 'C2', name: 'Uronova', posts_per_week: null, followers: null, public_interactions_per_post: null, as_of: null },
    ] })
    const off = fakeDataClient({ rpc: () => ({ data: { has_set: true, connected: false } }) })
    expect((await createSupabaseSocial(off.client).competitors(ctx)).kind).toBe('not_connected')
    const noSet = fakeDataClient({ rpc: () => ({ data: { has_set: false } }) })
    expect((await createSupabaseSocial(noSet.client).competitors(ctx)).kind).toBe('not_connected')
  })

  it('„Interacțiuni pe postare”: valoarea, variația și numărul de postări vin de la server; fără valoare nu e zero', async () => {
    const summary = async (data: unknown) => createSupabaseSocial(fakeDataClient({ rpc: () => ({ data }) }).client).summary(ctx, { platform: null, format: null })
    const card = async (data: unknown) => {
      const r = await summary(data)
      return r.kind === 'ready' ? r.data.kpis.find((k) => k.key === 'interactions_per_post') : r.kind
    }
    expect(await card(report)).toMatchObject({ label: 'Interacțiuni pe postare', value: 14.5, change: 141.7, status: 'ok', note: 'Din 2 postări mai vechi de 7 zile.' })
    expect(await card({ ...report, interactions_per_post: { ...report.interactions_per_post, posts: 1 } })).toMatchObject({ note: 'Dintr-o postare mai veche de 7 zile.' })
    expect(await card({ ...report, interactions_per_post: { ...report.interactions_per_post, posts: 24 } })).toMatchObject({ note: 'Din 24 de postări mai vechi de 7 zile.' })
    expect(await card({ ...report, interactions_per_post: { value: null, comparison_value: null, change: null, status: 'unavailable', posts: 0, maturity_days: 7 } })).toMatchObject({
      value: null, change: null, status: 'unavailable', note: 'Nicio postare mai veche de 7 zile, cu interacțiuni raportate, în perioada aleasă.',
    })
    // Fără câmp (server neactualizat) sau cu o stare necunoscută, cardul nu se sare în tăcere: contractul e încălcat.
    const { interactions_per_post: _omit, ...old } = report
    expect((await summary(old)).kind).toBe('error')
    expect((await summary({ ...report, interactions_per_post: { ...report.interactions_per_post, status: 'grozav' } })).kind).toBe('error')
    expect((await summary({ ...report, interactions_per_post: { ...report.interactions_per_post, posts: null } })).kind).toBe('error')
    // Postările și calendarul nu depind de card.
    expect((await createSupabaseSocial(fakeDataClient({ rpc: () => ({ data: old }) }).client).posts(ctx, { platform: null, format: null })).kind).toBe('ready')
  })

  it('urmăritorii pe săptămâni: seriile vin de la server; null rămâne null; platforma din filtru se trimite', async () => {
    const data = {
      connected: true, data_as_of: '2026-10-06',
      weeks: [{ week_start: '2026-09-10', week_end: '2026-09-13' }, { week_start: '2026-09-14', week_end: '2026-09-20' }],
      series: [{ platform: 'facebook', accounts: 1, latest: '5005', values: [5000, '5005'] }, { platform: 'instagram', accounts: 2, latest: 1120, values: [1120, null] }],
    }
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data }) })
    const r = await createSupabaseSocial(client).followers(ctx, { platform: 'instagram', format: null })
    expect(rpcs[0]).toEqual({ fn: 'brand_social_followers', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07', p_platform: 'instagram' } })
    expect(r.kind === 'ready' && r.data).toEqual({
      data_as_of: '2026-10-06', weeks: data.weeks,
      series: [{ platform: 'facebook', accounts: 1, latest: 5005, values: [5000, 5005] }, { platform: 'instagram', accounts: 2, latest: 1120, values: [1120, null] }],
    })
    const run = (d: unknown) => createSupabaseSocial(fakeDataClient({ rpc: () => ({ data: d }) }).client).followers(ctx, { platform: null, format: null })
    expect((await run({ connected: false })).kind).toBe('not_connected')
    expect((await run({ connected: true, weeks: [], series: [], data_as_of: null })).kind).toBe('ready')
    // O serie cu alt număr de valori decât săptămâni nu se completează; o platformă necunoscută nu se afișează.
    expect((await run({ ...data, series: [{ platform: 'facebook', accounts: 1, latest: 5000, values: [5000] }] })).kind).toBe('error')
    expect((await run({ ...data, series: [{ platform: 'myspace', accounts: 1, latest: 1, values: [1, 1] }] })).kind).toBe('error')
    expect((await run({ ...data, series: [{ platform: 'facebook', accounts: 1, latest: 1, values: [1, 'mulți'] }] })).kind).toBe('error')
    expect((await run({ ...data, data_as_of: 'ieri' })).kind).toBe('error')
    const denied = fakeDataClient({ rpc: () => ({ data: null, error: { code: '42501', message: 'Nu ai acces la acest spațiu de brand' } }) })
    expect(await createSupabaseSocial(denied.client).followers(ctx, { platform: null, format: null })).toEqual({ kind: 'error', message: 'Nu ai acces la acest spațiu de brand.' })
  })

  it('momentele de publicare: fereastra, pragurile și mediile vin de la server; pagina nu trimite perioada', async () => {
    const data = {
      connected: true, window: { start: '2026-08-25', end: '2026-11-22' }, min_posts: 2, maturity_days: 7, posts: 9, outside_posts: 2,
      cells: [{ weekday: 1, slot: 0, posts: 2, interactions_per_post: '15.0' }, { weekday: 1, slot: 1, posts: 1, interactions_per_post: null }, { weekday: 7, slot: 4, posts: 2, interactions_per_post: 0 }],
    }
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data }) })
    const r = await createSupabaseSocial(client).timing(ctx, { platform: null, format: null })
    expect(rpcs[0]).toEqual({ fn: 'brand_social_timing', args: { p_brand_id: 'b1', p_platform: null } })
    expect(r.kind === 'ready' && r.data).toEqual({
      window: { from: '2026-08-25', to: '2026-11-22' }, min_posts: 2, maturity_days: 7, posts: 9, outside_posts: 2,
      cells: [{ weekday: 1, slot: 0, posts: 2, interactions_per_post: 15 }, { weekday: 1, slot: 1, posts: 1, interactions_per_post: null }, { weekday: 7, slot: 4, posts: 2, interactions_per_post: 0 }],
    })
    const run = (d: unknown) => createSupabaseSocial(fakeDataClient({ rpc: () => ({ data: d }) }).client).timing(ctx, { platform: null, format: null })
    expect((await run({ connected: false })).kind).toBe('not_connected')
    expect((await run({ ...data, cells: [] })).kind).toBe('ready')
    // O zi sau un interval în afara grilei, o medie care nu e număr, o fereastră lipsă: răspunsul e respins.
    expect((await run({ ...data, cells: [{ weekday: 8, slot: 0, posts: 2, interactions_per_post: 1 }] })).kind).toBe('error')
    expect((await run({ ...data, cells: [{ weekday: 1, slot: 5, posts: 2, interactions_per_post: 1 }] })).kind).toBe('error')
    expect((await run({ ...data, cells: [{ weekday: 1, slot: 0, posts: 2 }] })).kind).toBe('error')
    expect((await run({ ...data, window: null })).kind).toBe('error')
    expect((await run({ ...data, min_posts: undefined })).kind).toBe('error')
  })

  it('o platformă necunoscută în postări încalcă contractul', async () => {
    const bad = { ...report, posts: [{ ...report.posts[0], platform: 'myspace' }] }
    const { client } = fakeDataClient({ rpc: () => ({ data: bad }) })
    expect((await createSupabaseSocial(client).posts(ctx, { platform: null, format: null })).kind).toBe('error')
  })
})
