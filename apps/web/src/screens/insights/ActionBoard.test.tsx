import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { failed, ready, type ActionBoard, type BoardAction, type DataProviders } from '../../contracts'
import { pageReady, renderApp } from '../../test/renderApp'

const URINAL = '/brands/brand-urinal/insights'
const board = () => screen.getByRole('heading', { level: 2, name: 'Tabla de acțiuni' }).closest('section')!
const column = async (title: string) => (await within(board()).findByRole('heading', { level: 3, name: new RegExp(`^${title}`) })).closest('section')!
const titles = (el: HTMLElement) => within(el).queryAllByRole('heading', { level: 4 }).map((h) => h.textContent)
type Wrap = (b: DataProviders) => DataProviders
const withBoard = (change: (d: ActionBoard) => ActionBoard): Wrap => (b) => ({
  ...b,
  insights: { ...b.insights, actionBoard: async (id) => { const r = await b.insights.actionBoard(id); return r.kind === 'ready' ? ready(change(r.data)) : r } },
})
const action = (over: Partial<BoardAction>): BoardAction => ({
  id: 'x1', title: 'Acțiune de test', state: 'open', stage: 'agreed', owner: { id: 'p', name: 'Utilizator 30000000', role: 'Echipa Analyzator' }, due: null, overdue: false, priority: null, effort: null,
  tracked_metric: null, result_note: null, implemented_at: null, insight: { id: 'i', title: 'Analiza de test', status: 'published' }, ...over,
})

describe('Tabla de acțiuni (decizia BB)', () => {
  it('trei coloane, cu aceleași numărători ca pe cardurile paginii', async () => {
    const { providers } = renderApp({ route: URINAL })
    await pageReady('Ce am aflat și ce e de făcut')
    expect(titles(await column('Deschise'))).toEqual(['Extinde conținutul despre merișor și D-manoză'])
    expect(titles(await column('În lucru'))).toEqual(['Verifică paginile citate pentru Prevenție ITU'])
    expect(titles(await column('Încheiate'))).toEqual(['Actualizează titlurile paginilor de categorie'])
    // Aceleași numere ca pe carduri: ambele vin de la server, cu aceeași regulă.
    const [summary, data] = await Promise.all([providers.insights.summary('brand-urinal'), providers.insights.actionBoard('brand-urinal')])
    if (summary.kind !== 'ready' || data.kind !== 'ready') throw new Error('fixtures')
    expect({ open: data.data.counts.open, in_progress: data.data.counts.in_progress, closed: data.data.counts.closed }).toEqual({ open: summary.data.actions.open, in_progress: summary.data.actions.in_progress, closed: summary.data.actions.closed })
    for (const [label, col, n] of [['Acțiuni deschise', 'Deschise', data.data.counts.open], ['Acțiuni în lucru', 'În lucru', data.data.counts.in_progress], ['Acțiuni încheiate', 'Încheiate', data.data.counts.closed]] as const) {
      expect(within(await column(col)).getByLabelText(/^\d+ acțiun/)).toHaveTextContent(String(n))
      expect(await screen.findByRole('article', { name: label })).toHaveTextContent(String(n))
    }
    expect(board()).toHaveTextContent('Tabla nu depinde de perioada aleasă în pagină.')
  })

  it('un card spune ce e de făcut, cine răspunde, până când, cu ce prioritate și din ce analiză', async () => {
    renderApp({ route: URINAL })
    await pageReady('Ce am aflat și ce e de făcut')
    const card = (await within(board()).findByRole('heading', { level: 4, name: 'Verifică paginile citate pentru Prevenție ITU' })).closest('li')!
    expect(card).toHaveTextContent('Din analiza „Vizibilitatea în răspunsurile AI scade pe criteriile de alegere”')
    expect(card).toHaveTextContent('Andrei Vasile')
    expect(card).toHaveTextContent(/Termen\s*\d{1,2} \p{L}+\.? \d{4}/u)
    expect(card).toHaveTextContent(/Prioritate\s*Mare/)
    expect(within(card).getByText('În lucru')).toBeInTheDocument() // pasul exact, doar pentru echipă
    expect(within(card).getByRole('button', { name: 'Marchează finalizată: Verifică paginile citate pentru Prevenție ITU' })).toBeInTheDocument()
    // Prioritatea nestabilită nu se desenează: nu presupunem una.
    const closed = (await within(board()).findByRole('heading', { level: 4, name: 'Actualizează titlurile paginilor de categorie' })).closest('li')!
    expect(closed).not.toHaveTextContent('Prioritate')
    expect(closed).toHaveTextContent(/Încheiată\s*\d{1,2} /)
    expect(closed).toHaveTextContent('Efectul observat nu a fost încă notat.')
  })

  it('„Întârziată” vine de la server, nu se calculează în pagină; „Fără termen” nu e o dată inventată', async () => {
    renderApp({
      route: URINAL,
      wrap: withBoard((d) => ({ ...d, counts: { open: 2, in_progress: 0, closed: 0, cancelled: 0 }, actions: [action({ id: 'a', title: 'Cu termen trecut', due: '2020-01-01', overdue: false }), action({ id: 'b', title: 'Marcată de server', due: '2020-01-02', overdue: true })] })),
    })
    await pageReady('Ce am aflat și ce e de făcut')
    const a = (await within(board()).findByText('Cu termen trecut')).closest('li')!
    const b = within(board()).getByText('Marcată de server').closest('li')!
    expect(within(a).queryByText('Întârziată')).toBeNull()
    expect(within(b).getByText('Întârziată')).toBeInTheDocument()
    renderApp({ route: URINAL, wrap: withBoard((d) => ({ ...d, counts: { open: 1, in_progress: 0, closed: 0, cancelled: 0 }, actions: [action({ title: 'Fără dată' })] })) })
    expect((await screen.findByText('Fără dată')).closest('li')).toHaveTextContent(/Termen\s*Fără termen/)
  })

  it('coloanele goale o spun; zero acțiuni e o stare, nu o lipsă de date', async () => {
    renderApp({ route: '/brands/brand-minimartieni/insights' })
    await pageReady('Ce am aflat și ce e de făcut')
    expect(titles(await column('Deschise'))).toEqual(['Audit pagini pe vârste'])
    expect(await column('În lucru')).toHaveTextContent('Nicio acțiune în lucru.')
    expect(await column('Încheiate')).toHaveTextContent('Nicio acțiune încheiată în ultimele 90 de zile.')
    expect(within(await column('În lucru')).getByLabelText('0 acțiuni')).toHaveTextContent('0')
  })

  it('brand fără nicio acțiune: tabla o spune și arată echipei de unde se adaugă', async () => {
    renderApp({ route: '/brands/brand-proenzi/insights' })
    await pageReady('Ce am aflat și ce e de făcut')
    expect(await within(board()).findByText('Nicio acțiune pe tablă')).toBeInTheDocument()
    expect(board()).toHaveTextContent('Adaugă o acțiune dintr-o analiză')
    expect(within(board()).queryByTestId('board-column')).toBeNull()
  })

  it('peste limită: coloana spune câte sunt afișate din câte există', async () => {
    renderApp({ route: URINAL, wrap: withBoard((d) => ({ ...d, limit: 1, counts: { open: 140, in_progress: 0, closed: 0, cancelled: 0 }, actions: [action({})] })) })
    await pageReady('Ce am aflat și ce e de făcut')
    expect(await column('Deschise')).toHaveTextContent('Sunt afișate primele 1 din 140.')
    expect(within(await column('Deschise')).getByLabelText('140 acțiuni')).toBeInTheDocument()
  })

  it('vederea tabel: aceleași acțiuni, sortabile, cu cele anulate doar aici', async () => {
    renderApp({
      route: URINAL,
      wrap: withBoard((d) => ({ ...d, counts: { ...d.counts, cancelled: 1 }, actions: [...d.actions, action({ id: 'c1', title: 'Renunțată', state: 'cancelled', stage: 'cancelled' })] })),
    })
    await pageReady('Ce am aflat și ce e de făcut')
    await column('Deschise')
    expect(within(board()).queryByText('Renunțată')).toBeNull()
    expect(board()).toHaveTextContent('O acțiune anulată în aceeași perioadă apare doar în tabel.')
    await userEvent.click(within(board()).getByRole('button', { name: 'Vezi ca tabel' }))
    const table = await within(board()).findByRole('table', { name: 'Acțiuni' })
    expect(within(table).getAllByRole('row')).toHaveLength(5) // antet + 3 pe tablă + cea anulată
    const cancelled = within(table).getByText('Renunțată').closest('tr')!
    expect(cancelled).toHaveTextContent('Anulată')
    expect(within(cancelled).queryByRole('button')).toBeNull()
    expect(within(table).getByRole('columnheader', { name: /Prioritate/ })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: 'Pas următor' })).toBeInTheDocument()
    await userEvent.click(within(board()).getByRole('button', { name: 'Vezi tabla' }))
    expect(await column('Deschise')).toBeInTheDocument()
  })

  it('clientul vede tabla fără butoane, fără pasul intern și doar acțiunile pe care i le dă serverul', async () => {
    renderApp({ route: URINAL, role: 'client_viewer' })
    await pageReady('Ce am aflat și ce e de făcut')
    expect(titles(await column('Deschise'))).toEqual(['Extinde conținutul despre merișor și D-manoză'])
    expect(await column('Încheiate')).toHaveTextContent('Nicio acțiune încheiată')
    expect(within(board()).queryByText('Agreată')).toBeNull()
    expect(within(board()).queryByRole('button', { name: /: / })).toBeNull()
    expect(board()).toHaveTextContent('Doar echipa Analyzator mută acțiunile dintr-o coloană în alta.')
  })

  it('eroarea rămâne eroare, cu „Reîncearcă”; restul paginii se vede', async () => {
    let calls = 0
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, insights: { ...b.insights, actionBoard: async (id) => (++calls === 1 ? failed('Tabla nu a putut fi citită.') : b.insights.actionBoard(id)) } }) })
    await pageReady('Ce am aflat și ce e de făcut')
    expect(await within(board()).findByText('Tabla nu a putut fi citită.')).toBeInTheDocument()
    expect(within(board()).queryByTestId('board-column')).toBeNull()
    expect(await screen.findByRole('heading', { level: 2, name: 'Analize' })).toBeInTheDocument()
    await userEvent.click(within(board()).getByRole('button', { name: 'Reîncearcă' }))
    expect(titles(await column('Deschise'))).toHaveLength(1)
  })
})
