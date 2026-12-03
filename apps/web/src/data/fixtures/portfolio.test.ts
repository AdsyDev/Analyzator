import { describe, expect, it } from 'vitest'
import type { QueryContext } from '../../contracts'
import { resolvePeriod } from '../../lib/period'
import { parseInsightsSummary, parsePortfolioStatus } from '../supabase/parsePortfolio'
import { createFixtureProviders } from './createFixtureProviders'

const KEYS = ['ai_sov', 'ai_mention_rate', 'seomonitor_visibility_latest', 'gsc_clicks']
const ctx = (brandId: string): QueryContext => ({ brandId, period: resolvePeriod('28d', new Date()), comparison: 'previous', filters: {} })

/** Înlocuitorii de previzualizare trebuie să respecte același contract ca serverul, altfel ecranul ar fi verificat pe altă formă. */
describe('previzualizare: starea din Portofoliu și numărătorile din Analize și acțiuni (decizia AT)', () => {
  it.each(['brand-urinal', 'brand-minimartieni', 'brand-proenzi'])('%s: răspunsurile trec de validarea strictă a contractului', async (id) => {
    const p = createFixtureProviders({ getRole: () => 'strategist' })
    const status = await p.brands.portfolioStatus(ctx(id), KEYS)
    const summary = await p.insights.summary(id)
    if (status.kind !== 'ready' || summary.kind !== 'ready') throw new Error('fixtures')
    expect(parsePortfolioStatus(status.data)).toEqual(status.data)
    expect(parseInsightsSummary(summary.data)).toEqual(summary.data)
    expect(status.data.metric_keys).toEqual(KEYS)
  })

  it('starea urmează variațiile de pe rândul brandului: aceleași valori ca la `metrics`', async () => {
    const p = createFixtureProviders({ getRole: () => 'strategist' })
    const status = await p.brands.portfolioStatus(ctx('brand-minimartieni'), KEYS)
    const bundle = await p.metrics.metrics(ctx('brand-minimartieni'), KEYS)
    if (status.kind !== 'ready') throw new Error('fixtures')
    const compared = bundle.items.filter((i) => i.value !== null && i.absolute_change !== null).length
    expect(status.data.compared).toBeLessThanOrEqual(compared)
    expect(status.data.up + status.data.down).toBeLessThanOrEqual(status.data.compared)
  })

  it('clientul nu primește acțiunile doar propuse; un brand din afara accesului e refuzat', async () => {
    const agency = createFixtureProviders({ getRole: () => 'strategist' })
    const client = createFixtureProviders({ getRole: () => 'client_viewer' })
    const a = await agency.brands.portfolioStatus(ctx('brand-urinal'), KEYS)
    const c = await client.brands.portfolioStatus(ctx('brand-urinal'), KEYS)
    if (a.kind !== 'ready' || c.kind !== 'ready') throw new Error('fixtures')
    expect(c.data.open_actions.value).toBeLessThanOrEqual(a.data.open_actions.value)
    const visible = await client.insights.list(ctx('brand-urinal'))
    if (visible.kind !== 'ready') throw new Error('fixtures')
    const ids = new Set(visible.data.flatMap((i) => i.actions.map((x) => x.id)))
    for (const action of c.data.actions) expect(ids.has(action.id)).toBe(true)
    expect((await agency.brands.portfolioStatus(ctx('brand-inexistent'), KEYS)).kind).toBe('error')
  })
})
