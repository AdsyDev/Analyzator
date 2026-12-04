import { describe, expect, it } from 'vitest'
import type { QueryContext } from '../../contracts'
import { resolvePeriod } from '../../lib/period'
import { parseActionBoard, parseAnnotations, parseInsightsSummary, parsePortfolioStatus } from '../supabase/parsePortfolio'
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

describe('previzualizare: tabla de acțiuni și adnotările (decizia BB)', () => {
  it.each(['brand-urinal', 'brand-minimartieni', 'brand-proenzi'].flatMap((id) => (['strategist', 'client_viewer'] as const).map((role) => [id, role] as const)))('%s, %s: trec de validarea strictă, iar tabla numără ca pe carduri', async (id, role) => {
    const p = createFixtureProviders({ getRole: () => role })
    const [board, summary, list] = await Promise.all([p.insights.actionBoard(id), p.insights.summary(id), p.insights.annotations(id)])
    if (board.kind !== 'ready' || summary.kind !== 'ready' || list.kind !== 'ready') throw new Error('fixtures')
    expect(parseActionBoard(board.data)).toEqual(board.data)
    expect(parseAnnotations(list.data)).toEqual(list.data)
    expect({ open: board.data.counts.open, in_progress: board.data.counts.in_progress, closed: board.data.counts.closed }).toEqual({ open: summary.data.actions.open, in_progress: summary.data.actions.in_progress, closed: summary.data.actions.closed })
    expect(board.data.actions.filter((a) => a.overdue)).toHaveLength(summary.data.actions.overdue)
    expect(board.data.can_edit).toBe(role !== 'client_viewer')
    expect(list.data.can_edit).toBe(role !== 'client_viewer')
  })

  it('adnotările: eticheta se curăță ca în baza de date, dublura din aceeași zi e refuzată, ștergerea atinge doar brandul ei', async () => {
    const p = createFixtureProviders({ getRole: () => 'account' })
    const brand = { id: 'brand-urinal', tenant_id: 't' }
    expect((await p.insights.addAnnotation(brand, { date: '2026-11-02', label: '  Spot   TV ', modules: ['traffic', 'seo', 'seo'] })).kind).toBe('ready')
    const after = await p.insights.annotations('brand-urinal')
    if (after.kind !== 'ready') throw new Error('fixtures')
    const added = after.data.annotations.find((a) => a.date === '2026-11-02')
    expect(added).toMatchObject({ kind: 'note', label: 'Spot TV', modules: ['seo', 'traffic'] })
    expect(await p.insights.addAnnotation(brand, { date: '2026-11-02', label: 'spot tv', modules: [] })).toEqual({ kind: 'error', message: 'Există deja o adnotare cu această etichetă în aceeași zi.' })
    expect((await p.insights.addAnnotation(brand, { date: '2026-11-02', label: 'x'.repeat(31), modules: [] })).kind).toBe('error')
    // Cu id-ul unei adnotări a altui brand nu se șterge nimic.
    await p.insights.removeAnnotation({ id: 'brand-minimartieni', tenant_id: 't' }, added!.id)
    const still = await p.insights.annotations('brand-urinal')
    expect(still.kind === 'ready' && still.data.annotations.some((a) => a.id === added!.id)).toBe(true)
    await p.insights.removeAnnotation(brand, added!.id)
    const gone = await p.insights.annotations('brand-urinal')
    expect(gone.kind === 'ready' && gone.data.annotations.some((a) => a.id === added!.id)).toBe(false)
  })
})

