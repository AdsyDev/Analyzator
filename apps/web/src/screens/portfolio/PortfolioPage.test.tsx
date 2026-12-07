import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { notConnected, ready, type DataProviders, type PortfolioStatus } from '../../contracts'
import { expectNoSourceDisconnected, missingNotice } from '../../test/missing'
import { pageReady, renderApp, where } from '../../test/renderApp'

const open = () => pageReady('Portofoliu')
const table = () => screen.getByRole('table', { name: 'Portofoliu: indicatorii brandurilor' })
const rows = () => within(table()).getAllByRole('row').slice(1)
/** Tabelul apare imediat; cifrele sosesc pe brand. Așteptăm să se termine încărcarea. */
const loaded = () => waitFor(() => expect(screen.queryByText('Se încarcă indicatorii brandurilor')).toBeNull())

describe('Portofoliu', () => {
  it('un rând pe fiecare brand permis, cu indicatorii din Overview', async () => {
    renderApp({ route: '/portfolio' })
    await open()
    await screen.findByRole('table', { name: 'Portofoliu: indicatorii brandurilor' })
    await loaded()
    expect(rows().map((r) => within(r).getByRole('link').textContent)).toEqual(['Urinal', 'Minimartieni', 'Proenzi'])
    for (const h of ['Brand', 'Share of voice în AI', 'Rata de mențiune în AI', 'Clickuri']) expect(within(table()).getByRole('columnheader', { name: new RegExp(`^${h.replace(/[()]/g, '\\$&')}`) })).toBeInTheDocument()
  })

  it('cifra din portofoliu e cea de pe cardul din Overview al brandului', async () => {
    renderApp({ route: '/portfolio' })
    await open()
    await screen.findByRole('table', { name: 'Portofoliu: indicatorii brandurilor' })
    await loaded()
    const headers = within(table()).getAllByRole('columnheader').map((h) => h.textContent ?? '')
    const col = headers.findIndex((h) => h.startsWith('Clickuri'))
    const cell = within(rows()[0]!).getAllByRole('cell')[col]!
    const value = cell.querySelector('span span')!.textContent!
    await userEvent.click(within(rows()[0]!).getByRole('link', { name: 'Urinal' }))
    await pageReady('Imaginea completă a brandului')
    expect(where()).toBe('/brands/brand-urinal/overview')
    expect((await screen.findByRole('article', { name: 'Clickuri' })).textContent).toContain(value)
  })

  it('un brand ai cărui indicatori nu pot fi citiți rămâne în listă, cu motivul; celelalte își arată cifrele', async () => {
    renderApp({
      route: '/portfolio',
      wrap: (b) => ({ ...b, metrics: { ...b.metrics, metrics: async (c, k) => (c.brandId === 'brand-proenzi' ? Promise.reject(new Error('Timeout la citire.')) : b.metrics.metrics(c, k)) } }),
    })
    await open()
    await screen.findByRole('table', { name: 'Portofoliu: indicatorii brandurilor' })
    await loaded()
    expect(rows()).toHaveLength(3)
    expect(within(rows()[2]!).getByRole('alert')).toHaveTextContent('Timeout la citire.')
    expect(within(rows()[2]!).getAllByText('Fără date').length).toBeGreaterThan(0)
    expect(within(rows()[0]!).queryByRole('alert')).toBeNull()
  })

  it('tabelul apare imediat, cu toate brandurile; un brand lent nu ține cifrele celorlalte', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    renderApp({
      route: '/portfolio',
      wrap: (b) => ({ ...b, metrics: { ...b.metrics, metrics: async (c, k) => (c.brandId === 'brand-proenzi' && (await gate), b.metrics.metrics(c, k)) } }),
    })
    await open()
    await screen.findByRole('table', { name: 'Portofoliu: indicatorii brandurilor' })
    await waitFor(() => expect(within(rows()[0]!).getAllByRole('cell')[2]!.textContent).not.toBe(''))
    expect(rows()).toHaveLength(3)
    expect(within(rows()[2]!).getByRole('link', { name: 'Proenzi' })).toBeInTheDocument()
    expect(within(rows()[2]!).getAllByRole('cell')[2]!.textContent).toBe('')
    expect(screen.getByText('Se încarcă indicatorii brandurilor')).toBeInTheDocument()
    release()
    await loaded()
    expect(within(rows()[2]!).getAllByRole('cell')[2]!.textContent).not.toBe('')
  })

  it('perioada aleasă se aplică tuturor brandurilor și rămâne în URL la deschiderea unui brand', async () => {
    const calls: string[] = []
    renderApp({ route: '/portfolio?period=7d', wrap: (b) => ({ ...b, metrics: { ...b.metrics, metrics: async (c, k) => (calls.push(`${c.brandId}:${c.period.preset}`), b.metrics.metrics(c, k)) } }) })
    await open()
    await screen.findByRole('table', { name: 'Portofoliu: indicatorii brandurilor' })
    await loaded()
    expect(calls.sort()).toEqual(['brand-minimartieni:7d', 'brand-proenzi:7d', 'brand-urinal:7d'])
    await userEvent.click(within(rows()[1]!).getByRole('link', { name: 'Minimartieni' }))
    await waitFor(() => expect(where()).toBe('/brands/brand-minimartieni/overview?period=7d'))
  })

  it('linkul „Portofoliu” apare în meniu doar cu cel puțin două branduri', async () => {
    renderApp({ route: '/brands/brand-urinal/overview' })
    await pageReady('Imaginea completă a brandului')
    expect(within(screen.getByRole('navigation', { name: 'Portofoliu' })).getByRole('link', { name: 'Portofoliu' })).toHaveAttribute('href', '/portfolio')
  })

  it('cu un singur brand, meniul nu are „Portofoliu”', async () => {
    renderApp({ route: '/brands/brand-urinal/overview', wrap: (b) => ({ ...b, brands: { ...b.brands, list: async () => { const r = await b.brands.list(); return r.kind === 'ready' ? { ...r, data: r.data.slice(0, 1) } : r } } }) })
    await pageReady('Imaginea completă a brandului')
    expect(screen.queryByRole('navigation', { name: 'Portofoliu' })).toBeNull()
  })
})

const text = (e: Element) => (e.textContent ?? '').replace(/[  ]/g, ' ')
const card = (name: string) => screen.getByRole('article', { name })
const actionsTable = () => screen.getByRole('table', { name: 'Acțiuni deschise pe branduri' })
const actionRows = () => within(actionsTable()).getAllByRole('row').slice(1)
const KEYS = ['ai_sov', 'ai_mention_rate', 'seomonitor_visibility_latest', 'gsc_clicks']
const status = (over: Partial<PortfolioStatus> = {}): PortfolioStatus => ({
  as_of: '2026-12-03',
  metric_keys: KEYS,
  status: null,
  up: 0,
  down: 0,
  compared: 0,
  open_actions: { value: 0, open: 0, in_progress: 0, overdue: 0 },
  actions: [],
  ...over,
})
const BY_BRAND: Record<string, PortfolioStatus> = {
  'brand-urinal': status({
    status: 'watch',
    up: 1,
    down: 2,
    compared: 3,
    open_actions: { value: 2, open: 1, in_progress: 1, overdue: 1 },
    actions: [
      { id: 'a1', title: 'Rescrie pagina de prevenție', due_date: '2026-11-01', state: 'open', overdue: true },
      { id: 'a2', title: 'Verifică sursele citate', due_date: null, state: 'in_progress', overdue: false },
    ],
  }),
  'brand-minimartieni': status({ status: 'growing', up: 3, down: 0, compared: 4 }),
  'brand-proenzi': status({ open_actions: { value: 1, open: 1, in_progress: 0, overdue: 0 }, actions: [{ id: 'a3', title: 'Audit de conținut', due_date: '2026-12-20', state: 'open', overdue: false }] }),
}
const withStatuses = (by: Record<string, PortfolioStatus>, seen: Array<[string, readonly string[]]> = []) => (b: DataProviders): DataProviders => ({
  ...b,
  brands: { ...b.brands, portfolioStatus: async (c, keys) => (seen.push([c.brandId, keys]), ready(by[c.brandId] ?? status())) },
})

describe('Portofoliu: blocurile din macheta din decembrie 2026 (decizia AT)', () => {
  it('starea fiecărui brand e cerută pe brand, cu indicatorii din tabel', async () => {
    const seen: Array<[string, readonly string[]]> = []
    renderApp({ route: '/portfolio', wrap: withStatuses(BY_BRAND, seen) })
    await open()
    await loaded()
    expect(seen.map(([id]) => id).sort()).toEqual(['brand-minimartieni', 'brand-proenzi', 'brand-urinal'])
    for (const [, keys] of seen) expect(keys).toEqual(KEYS)
  })

  it('cardurile numără brandurile, pe cele „de urmărit” și acțiunile deschise din stările venite de la server', async () => {
    renderApp({ route: '/portfolio', wrap: withStatuses(BY_BRAND) })
    await open()
    await loaded()
    expect(text(card('Branduri urmărite'))).toContain('3')
    expect(text(card('Branduri cu scădere'))).toMatch(/Branduri cu scădere.*1.*Din 2 branduri cu valori de comparație\./)
    expect(text(card('Acțiuni deschise'))).toMatch(/Acțiuni deschise.*3.*1 în lucru, 1 cu termenul depășit\./)
    // Portofoliul nu are o medie între branduri: ea ar fi o formulă, iar pagina nu citește mai multe branduri printr-o cerere.
    expect(screen.queryByRole('article', { name: /medie/i })).toBeNull()
  })

  it('coloana „Stare”: eticheta serverului și pe ce se sprijină; fără comparație nu e „Stabil”', async () => {
    renderApp({ route: '/portfolio', wrap: withStatuses(BY_BRAND) })
    await open()
    await loaded()
    expect(within(table()).getByRole('columnheader', { name: /^Stare/ })).toBeInTheDocument()
    const last = (i: number) => text(within(rows()[i]!).getAllByRole('cell').at(-1)!)
    expect(last(0)).toBe('De urmărit1 în creștere, 2 în scădere')
    expect(last(1)).toBe('În creștere3 în creștere, 0 în scădere')
    expect(last(2)).toBe('Fără comparație')
    expect(within(table()).queryByText('Stabil')).toBeNull()
  })

  it('fără nicio comparație în perioadă, „Branduri cu scădere” spune asta; nu arată zero', async () => {
    renderApp({ route: '/portfolio', wrap: withStatuses({}) })
    await open()
    await loaded()
    expect(text(card('Branduri cu scădere'))).toContain('Fără comparație în perioadă')
    expect(text(card('Branduri cu scădere'))).not.toMatch(/\b0\b/)
    // Zero acțiuni e o valoare, nu o lipsă.
    expect(text(card('Acțiuni deschise'))).toMatch(/Acțiuni deschise.*0/)
    expect(screen.getByText('Nicio acțiune deschisă în analizele publicate.')).toBeInTheDocument()
  })

  it('„Acțiuni deschise pe branduri”: în ordinea termenului, cu brandul, termenul și starea', async () => {
    renderApp({ route: '/portfolio?period=7d', wrap: withStatuses(BY_BRAND) })
    await open()
    await loaded()
    expect(within(actionsTable()).getAllByRole('columnheader').map((h) => text(h).replace('↕', '').trim())).toEqual(['Brand', 'Acțiune', 'Termen', 'Stare'])
    expect(actionRows().map((r) => within(r).getAllByRole('cell').map((c) => text(c)))).toEqual([
      ['Urinal', 'Rescrie pagina de prevenție', '1 nov. 2026', 'DeschisăÎntârziată'],
      ['Proenzi', 'Audit de conținut', '20 dec. 2026', 'Deschisă'],
      ['Urinal', 'Verifică sursele citate', 'Fără termen', 'În lucru'],
    ])
    expect(within(actionRows()[0]!).getByRole('link', { name: 'Urinal' })).toHaveAttribute('href', '/brands/brand-urinal/insights?period=7d')
  })

  it('când serverul taie lista unui brand, pagina spune că mai sunt acțiuni', async () => {
    const cut = { ...BY_BRAND, 'brand-proenzi': status({ open_actions: { value: 25, open: 25, in_progress: 0, overdue: 0 }, actions: BY_BRAND['brand-proenzi']!.actions }) }
    renderApp({ route: '/portfolio', wrap: withStatuses(cut) })
    await open()
    await loaded()
    expect(text(card('Acțiuni deschise'))).toMatch(/27/)
    expect(screen.getByText(/Pentru Proenzi sunt afișate primele 1 acțiuni; restul sunt în Analize și acțiuni\./)).toBeInTheDocument()
  })

  it('„Rata de mențiune în AI, pe branduri”: valorile din tabel, de la cea mai mare', async () => {
    renderApp({ route: '/portfolio', wrap: withStatuses(BY_BRAND) })
    await open()
    await loaded()
    const headers = within(table()).getAllByRole('columnheader').map((h) => h.textContent ?? '')
    const col = headers.findIndex((h) => h.startsWith('Rata de mențiune în AI'))
    const inTable = new Map(rows().map((r) => [within(r).getByRole('link').textContent, text(within(r).getAllByRole('cell')[col]!.querySelector('span span')!)]))
    const bars = within(screen.getByRole('list', { name: 'Rata de mențiune în AI, pe branduri' })).getAllByTestId('rate-row')
    expect(bars).toHaveLength(3)
    for (const b of bars) expect(text(b.lastElementChild!)).toBe(inTable.get(within(b).getByRole('link').textContent))
    const values = bars.map((b) => Number(text(b.lastElementChild!).replace(' %', '').replace(',', '.')))
    expect([...values].sort((a, b) => b - a)).toEqual(values)
  })

  it('un brand fără rată de mențiune e numit sub bare', async () => {
    const without = (ids: string[]) => (b: DataProviders): DataProviders => ({
      ...withStatuses(BY_BRAND)(b),
      metrics: {
        ...b.metrics,
        metrics: async (c, k) => {
          const bundle = await b.metrics.metrics(c, k)
          if (!ids.includes(c.brandId)) return bundle
          return { ...bundle, items: bundle.items.map((i) => (i.metric_key === 'ai_mention_rate' ? { ...i, value: null, status: 'not_connected' as const, absolute_change: null, relative_change: null, comparison_value: null } : i)) }
        },
      },
    })
    renderApp({ route: '/portfolio', wrap: without(['brand-proenzi']) })
    await open()
    await loaded()
    expect(screen.getAllByTestId('rate-row')).toHaveLength(2)
    expect(screen.getByText('Fără valoare în perioadă: Proenzi.')).toBeInTheDocument()
  })

  it('fără nicio rată de mențiune, blocul nu se desenează și pagina îl numește', async () => {
    renderApp({
      route: '/portfolio',
      wrap: (b) => ({
        ...withStatuses(BY_BRAND)(b),
        metrics: {
          ...b.metrics,
          metrics: async (c, k) => {
            const bundle = await b.metrics.metrics(c, k)
            return { ...bundle, items: bundle.items.map((i) => (i.metric_key === 'ai_mention_rate' ? { ...i, value: null, status: 'not_connected' as const, absolute_change: null, relative_change: null, comparison_value: null } : i)) }
          },
        },
      }),
    })
    await open()
    await loaded()
    expect(text(await missingNotice())).toContain('Rata de mențiune în AI, pe branduri')
    expect(screen.queryByRole('list', { name: 'Rata de mențiune în AI, pe branduri' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Rata de mențiune în AI, pe branduri', hidden: true }).closest('section')).not.toBeVisible()
    expectNoSourceDisconnected()
  })

  it('un brand a cărui stare nu poate fi citită nu e numărat ca zero: cardurile spun că numărătoarea e parțială', async () => {
    renderApp({
      route: '/portfolio',
      wrap: (b) => ({ ...b, brands: { ...b.brands, portfolioStatus: async (c) => (c.brandId === 'brand-proenzi' ? Promise.reject(new Error('Timeout')) : ready(BY_BRAND[c.brandId]!)) } }),
    })
    await open()
    await loaded()
    expect(text(within(rows()[2]!).getAllByRole('cell').at(-1)!)).toBe('Indisponibilă')
    expect(card('Branduri cu scădere')).toHaveAttribute('data-status', 'partial')
    expect(text(card('Branduri cu scădere'))).toContain('1 brand nu a putut fi citit.')
    expect(text(card('Acțiuni deschise'))).toMatch(/Acțiuni deschise.*2.*1 brand nu a putut fi citit\./)
    expect(screen.getByText(/Acțiunile nu au putut fi citite pentru Proenzi\./)).toHaveAttribute('role', 'alert')
    expect(actionRows()).toHaveLength(2)
  })

  it('dacă nicio stare nu poate fi citită, cardurile arată eroarea; nu zero și nu „fără date”', async () => {
    renderApp({ route: '/portfolio', wrap: (b) => ({ ...b, brands: { ...b.brands, portfolioStatus: async () => ({ kind: 'error', message: 'Nu am putut citi datele.' }) } }) })
    await open()
    await loaded()
    for (const name of ['Branduri cu scădere', 'Acțiuni deschise']) {
      expect(text(card(name))).toContain('Nu am putut citi datele')
      expect(text(card(name))).toContain('3 branduri nu au putut fi citite.')
    }
    expect(screen.queryByRole('table', { name: 'Acțiuni deschise pe branduri' })).toBeNull()
    expect(screen.getByText(/Acțiunile nu au putut fi citite pentru Urinal, Minimartieni, Proenzi\./)).toBeInTheDocument()
    expect(screen.queryAllByRole('status').some((e) => e.textContent?.startsWith('Pentru perioada selectată'))).toBe(false)
  })

  it('fără starea brandurilor (încă neconectată), cardurile și tabelul de acțiuni nu se desenează; pagina le numește', async () => {
    renderApp({ route: '/portfolio', wrap: (b) => ({ ...b, brands: { ...b.brands, portfolioStatus: async () => notConnected('Starea brandurilor nu este încă disponibilă.') } }) })
    await open()
    await loaded()
    const notice = text(await missingNotice())
    for (const name of ['Branduri cu scădere', 'Acțiuni deschise', 'Acțiuni deschise pe branduri']) expect(notice).toContain(name)
    expect(screen.queryByRole('article', { name: 'Branduri cu scădere' })).toBeNull()
    expect(screen.queryByRole('article', { name: 'Acțiuni deschise' })).toBeNull()
    expect(text(card('Branduri urmărite'))).toContain('3')
    expect(text(within(rows()[0]!).getAllByRole('cell').at(-1)!)).toBe('Fără date')
    expectNoSourceDisconnected()
  })

  it('clientul vede aceleași blocuri, cu acțiunile pe care are voie să le vadă', async () => {
    renderApp({ route: '/portfolio', role: 'client_viewer' })
    await open()
    await loaded()
    expect(card('Acțiuni deschise')).toBeInTheDocument()
    expect(actionsTable()).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Rata de mențiune în AI, pe branduri' })).toBeInTheDocument()
  })
})
