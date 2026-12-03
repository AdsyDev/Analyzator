import { describe, expect, it } from 'vitest'
import type { QueryContext } from '../../contracts'
import { fakeDataClient } from '../../test/fakeDataClient'
import { createSupabaseBrands } from './brandsProvider'
import { createSupabaseInsights } from './listeningProvider'
import { parseInsightsSummary, parsePortfolioStatus } from './parsePortfolio'

const ctx: QueryContext = { brandId: 'b1', period: { preset: '28d', from: '2026-11-05', to: '2026-12-02' }, comparison: 'previous', filters: {} }
const KEYS = ['ai_sov', 'ai_mention_rate']
const action = { id: 'a1', title: 'Audit pagini', due_date: '2026-12-10', state: 'open', overdue: false }
const status = {
  as_of: '2026-12-03',
  metric_keys: ['ai_mention_rate', 'ai_sov'],
  status: 'watch',
  up: 0,
  down: 2,
  compared: 2,
  open_actions: { value: 2, open: 1, in_progress: 1, overdue: 0 },
  actions: [action, { ...action, id: 'a2', due_date: null, state: 'in_progress' }],
}
const summary = { as_of: '2026-12-03', window: { days: 90, from: '2026-09-05', to: '2026-12-03' }, published: 0, actions: { open: 2, in_progress: 1, closed: 0, overdue: 1 } }

describe('brand_portfolio_status (decizia AT)', () => {
  it('trimite brandul, perioada, tipul ei și indicatorii din tabel', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: status }) })
    const r = await createSupabaseBrands(fake.client).portfolioStatus(ctx, KEYS)
    expect(fake.rpcs[0]).toEqual({ fn: 'brand_portfolio_status', args: { p_brand_id: 'b1', p_start: '2026-11-05', p_end: '2026-12-02', p_kind: 'custom', p_metric_keys: KEYS } })
    expect(r).toEqual({ kind: 'ready', data: status })
    const month = fakeDataClient({ rpc: () => ({ data: status }) })
    await createSupabaseBrands(month.client).portfolioStatus({ ...ctx, period: { ...ctx.period, preset: 'month' } }, KEYS)
    expect(month.rpcs[0]).toMatchObject({ args: { p_kind: 'mtd' } })
    const yoy = fakeDataClient({ rpc: () => ({ data: status }) })
    await createSupabaseBrands(yoy.client).portfolioStatus({ ...ctx, comparison: 'year_ago' }, KEYS)
    expect(yoy.rpcs[0]).toMatchObject({ args: { p_kind: 'yoy' } })
  })

  it('refuzul de acces și eroarea de citire sunt erori, nu lipsă', async () => {
    const denied = fakeDataClient({ rpc: () => ({ data: null, error: { code: '42501', message: 'x' } }) })
    expect(await createSupabaseBrands(denied.client).portfolioStatus(ctx, KEYS)).toEqual({ kind: 'error', message: 'Nu ai acces la acest spațiu de brand.' })
    const broken = fakeDataClient({ rpc: () => ({ data: null, error: { message: 'boom' } }) })
    const r = await createSupabaseBrands(broken.client).portfolioStatus(ctx, KEYS)
    expect(r.kind).toBe('error')
    expect(r.kind === 'error' && r.message).not.toMatch(/boom/)
  })

  it('o stare pe alți indicatori decât cei ceruți nu se afișează lângă tabel', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: { ...status, metric_keys: ['ai_sov', 'gsc_clicks'] } }) })
    expect((await createSupabaseBrands(fake.client).portfolioStatus(ctx, KEYS)).kind).toBe('error')
    const fewer = fakeDataClient({ rpc: () => ({ data: { ...status, metric_keys: ['ai_sov'] } }) })
    expect((await createSupabaseBrands(fewer.client).portfolioStatus(ctx, KEYS)).kind).toBe('error')
  })

  it('fără indicatori comparabili starea e null (lipsă), nu „stabil”; zero acțiuni rămâne zero', () => {
    const none = { ...status, status: null, up: 0, down: 0, compared: 0, open_actions: { value: 0, open: 0, in_progress: 0, overdue: 0 }, actions: [] }
    expect(parsePortfolioStatus(none)).toEqual(none)
  })

  it.each([
    ['răspuns care nu e obiect', null],
    ['listă în loc de obiect', [status]],
    ['stare necunoscută', { ...status, status: 'declining' }],
    ['stare fără niciun indicator comparat', { ...status, compared: 0, up: 0, down: 0 }],
    ['fără stare, deși există indicatori comparați', { ...status, status: null }],
    ['mai mulți în creștere și scădere decât comparați', { ...status, up: 2 }],
    ['numărătoare negativă', { ...status, down: -1 }],
    ['numărătoare ca text', { ...status, compared: '2' }],
    ['numărătoare null', { ...status, open_actions: { ...status.open_actions, value: null } }],
    ['deschise + în lucru diferit de total', { ...status, open_actions: { value: 3, open: 1, in_progress: 1, overdue: 0 } }],
    ['mai multe întârziate decât acțiuni', { ...status, open_actions: { ...status.open_actions, overdue: 3 } }],
    ['mai multe acțiuni în listă decât în numărătoare', { ...status, open_actions: { value: 1, open: 1, in_progress: 0, overdue: 0 } }],
    ['acțiune cu stare încheiată', { ...status, actions: [{ ...action, state: 'closed' }] }],
    ['acțiune întârziată fără termen', { ...status, actions: [{ ...action, due_date: null, overdue: true }] }],
    ['termen care nu e dată', { ...status, actions: [{ ...action, due_date: '10.12.2026' }] }],
    ['acțiune fără titlu', { ...status, actions: [{ ...action, title: null }] }],
    ['zi de referință lipsă', { ...status, as_of: null }],
    ['indicatori care nu sunt texte', { ...status, metric_keys: [1, 2] }],
  ])('abatere de la contract: %s', (_name, data) => {
    expect(parsePortfolioStatus(data)).toBeNull()
  })
})

describe('brand_insights_summary (decizia AT)', () => {
  it('trimite doar brandul; fereastra o hotărăște serverul', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: summary }) })
    const r = await createSupabaseInsights(fake.client).summary('b1')
    expect(fake.rpcs[0]).toEqual({ fn: 'brand_insights_summary', args: { p_brand_id: 'b1' } })
    expect(r).toEqual({ kind: 'ready', data: summary })
  })

  it('zero e o valoare validă; refuzul de acces e eroare', async () => {
    expect(parseInsightsSummary({ ...summary, actions: { open: 0, in_progress: 0, closed: 0, overdue: 0 } })?.actions.open).toBe(0)
    const denied = fakeDataClient({ rpc: () => ({ data: null, error: { code: '42501', message: 'x' } }) })
    expect(await createSupabaseInsights(denied.client).summary('b1')).toEqual({ kind: 'error', message: 'Nu ai acces la acest spațiu de brand.' })
  })

  it.each([
    ['răspuns gol', null],
    ['numărătoare null', { ...summary, published: null }],
    ['numărătoare fracționară', { ...summary, published: 1.5 }],
    ['fereastră fără zile', { ...summary, window: { ...summary.window, days: 0 } }],
    ['fereastră întoarsă', { ...summary, window: { days: 90, from: '2026-12-03', to: '2026-09-05' } }],
    ['acțiuni lipsă', { ...summary, actions: undefined }],
    ['mai multe întârziate decât deschise și în lucru', { ...summary, actions: { ...summary.actions, overdue: 4 } }],
  ])('abatere de la contract: %s', async (_name, data) => {
    expect(parseInsightsSummary(data)).toBeNull()
    const fake = fakeDataClient({ rpc: () => ({ data }) })
    expect((await createSupabaseInsights(fake.client).summary('b1')).kind).toBe('error')
  })
})
