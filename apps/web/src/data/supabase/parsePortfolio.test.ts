import { describe, expect, it } from 'vitest'
import type { QueryContext } from '../../contracts'
import { fakeDataClient } from '../../test/fakeDataClient'
import { createSupabaseBrands } from './brandsProvider'
import { createSupabaseInsights } from './listeningProvider'
import { parseActionBoard, parseAnnotations, parseInsightsSummary, parsePortfolioStatus } from './parsePortfolio'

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

const owner = { id: '30000000-0000-0000-0000-000000000002', name: 'Utilizator 30000000', role: 'Echipa Analyzator' }
/** Cum vine de la server: rolul se traduce la citire (decizia CG). */
const serverOwner = { ...owner, role: 'Echipa agenției' }
const boardAction = {
  id: 'a1', title: 'Audit pagini', state: 'open', stage: 'agreed', owner: serverOwner, due: '2026-12-10', overdue: false, priority: 2, effort: '2 zile',
  tracked_metric: { metric_key: 'ai_mention_rate', label: 'AI Mention Rate' }, result_note: null, implemented_at: null, insight: { id: 'i1', title: 'Analiză', status: 'published' },
}
const closedAction = { ...boardAction, id: 'a3', state: 'closed', stage: 'measured', due: '2026-11-01', result_note: 'Rata a urcat.', implemented_at: '2026-11-20' }
const board = {
  as_of: '2026-12-03',
  window: { days: 90, from: '2026-09-05', to: '2026-12-03' },
  can_edit: true,
  limit: 100,
  counts: { open: 1, in_progress: 1, closed: 1, cancelled: 0 },
  actions: [boardAction, { ...boardAction, id: 'a2', state: 'in_progress', stage: 'in_progress', due: '2026-11-30', overdue: true, priority: null, effort: null, tracked_metric: null }, closedAction],
}

describe('brand_action_board (decizia BB)', () => {
  it('trimite doar brandul; fereastra, gruparea și ordinea le hotărăște serverul', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: board }) })
    const r = await createSupabaseInsights(fake.client).actionBoard('b1')
    expect(fake.rpcs[0]).toEqual({ fn: 'brand_action_board', args: { p_brand_id: 'b1' } })
    // Rolul venit ca „Echipa agenției” ajunge în pagină cu numele aprobat; restul e neschimbat.
    expect(r).toEqual({ kind: 'ready', data: { ...board, actions: board.actions.map((a) => ({ ...a, owner })) } })
    expect(fake.calls).toEqual([]) // nicio citire directă din tabele
  })

  it('tabla goală e o stare validă; prioritatea nestabilită rămâne null; refuzul de acces e eroare', async () => {
    expect(parseActionBoard({ ...board, counts: { open: 0, in_progress: 0, closed: 0, cancelled: 0 }, actions: [] })?.actions).toEqual([])
    expect(parseActionBoard(board)?.actions[1]?.priority).toBeNull()
    const denied = fakeDataClient({ rpc: () => ({ data: null, error: { code: '42501', message: 'x' } }) })
    expect(await createSupabaseInsights(denied.client).actionBoard('b1')).toEqual({ kind: 'error', message: 'Nu ai acces la acest spațiu de brand.' })
  })

  it('peste limită: lista are cel mult `limit` pe stare, numărătoarea rămâne cea reală', () => {
    expect(parseActionBoard({ ...board, limit: 1, counts: { ...board.counts, open: 140 } })?.counts.open).toBe(140)
  })

  const one = (a: Record<string, unknown>) => ({ ...board, counts: { open: 0, in_progress: 0, closed: 0, cancelled: 0, [a.state as string]: 1 }, actions: [a] })
  it.each([
    ['răspuns gol', null],
    ['numărătoare lipsă', { ...board, counts: { open: 1, in_progress: 1, closed: 1 } }],
    ['mai puține acțiuni decât numără', { ...board, counts: { ...board.counts, open: 2 } }],
    ['mai multe acțiuni decât numără', { ...board, counts: { ...board.counts, open: 0 } }],
    ['aceeași acțiune de două ori', { ...board, counts: { ...board.counts, open: 2 }, actions: [boardAction, ...board.actions] }],
    ['stare care nu e a stadiului', one({ ...boardAction, state: 'in_progress' })],
    ['stadiu necunoscut', one({ ...boardAction, stage: 'paused' })],
    ['întârziată fără termen', one({ ...boardAction, due: null, overdue: true })],
    ['întârziată cu termen în viitor', one({ ...boardAction, overdue: true })],
    ['încheiată marcată întârziată', one({ ...closedAction, overdue: true })],
    ['încheiată fără data încheierii', one({ ...closedAction, implemented_at: null })],
    ['măsurată fără rezultat', one({ ...closedAction, result_note: null })],
    ['prioritate în afara scării', one({ ...boardAction, priority: 4 })],
    ['prioritate zero în loc de null', one({ ...boardAction, priority: 0 })],
    ['responsabil fără nume', one({ ...boardAction, owner: { id: 'x' } })],
    ['indicator fără etichetă', one({ ...boardAction, tracked_metric: { metric_key: 'ai_sov' } })],
    ['analiză cu status necunoscut', one({ ...boardAction, insight: { id: 'i', title: 't', status: 'archived' } })],
    ['fereastră întoarsă', { ...board, window: { days: 90, from: '2026-12-03', to: '2026-09-05' } }],
    ['fără dreptul de editare spus', { ...board, can_edit: undefined }],
  ])('abatere de la contract: %s', async (_name, data) => {
    expect(parseActionBoard(data)).toBeNull()
    const fake = fakeDataClient({ rpc: () => ({ data }) })
    expect((await createSupabaseInsights(fake.client).actionBoard('b1')).kind).toBe('error')
  })
})

const note = { id: 'n1', kind: 'note', date: '2026-11-14', label: 'Start campanie', modules: [], author: owner }
const setChange = { id: 'set-2', kind: 'competitor_set', date: '2026-10-27', label: 'Set de competitori v2', modules: ['competition', 'overview'], author: null }
const annotations = { can_edit: true, limit: 300, total: 2, annotations: [{ ...note, id: 'n2', date: '2026-11-25', modules: ['seo', 'traffic'] }, note, setChange] }

describe('brand_annotations (decizia BB)', () => {
  it('trimite doar brandul și întoarce lista așa cum vine', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: annotations }) })
    const r = await createSupabaseInsights(fake.client).annotations('b1')
    expect(fake.rpcs[0]).toEqual({ fn: 'brand_annotations', args: { p_brand_id: 'b1' } })
    expect(r).toEqual({ kind: 'ready', data: annotations })
  })

  it('lista goală e validă; lista de module goală înseamnă toate graficele și rămâne goală', () => {
    expect(parseAnnotations({ can_edit: false, limit: 300, total: 0, annotations: [] })).toEqual({ can_edit: false, limit: 300, total: 0, annotations: [] })
    expect(parseAnnotations(annotations)?.annotations[1]?.modules).toEqual([])
    expect(parseAnnotations({ ...annotations, total: 0, annotations: [setChange] })?.annotations).toHaveLength(1) // doar o schimbare de set
  })

  it.each([
    ['răspuns gol', null],
    ['fel necunoscut', { ...annotations, annotations: [{ ...note, kind: 'holiday' }, annotations.annotations[0], setChange] }],
    ['modul necunoscut', { ...annotations, total: 1, annotations: [{ ...note, modules: ['reports'] }] }],
    ['adnotare scrisă fără autor', { ...annotations, total: 1, annotations: [{ ...note, author: null }] }],
    ['schimbare de set cu autor', { ...annotations, total: 0, annotations: [{ ...setChange, author: owner }] }],
    ['dată care nu e zi calendaristică', { ...annotations, total: 1, annotations: [{ ...note, date: '2026-11-14T10:00:00Z' }] }],
    ['etichetă goală', { ...annotations, total: 1, annotations: [{ ...note, label: '' }] }],
    ['aceeași adnotare de două ori', { ...annotations, annotations: [note, note] }],
    ['mai puține adnotări decât numără', { ...annotations, total: 5 }],
    ['fără dreptul de editare spus', { ...annotations, can_edit: 'da' }],
  ])('abatere de la contract: %s', async (_name, data) => {
    expect(parseAnnotations(data)).toBeNull()
    const fake = fakeDataClient({ rpc: () => ({ data }) })
    expect((await createSupabaseInsights(fake.client).annotations('b1')).kind).toBe('error')
  })
})

