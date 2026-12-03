import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { failed, notConnected, ready, type DataProviders, type UxPageRow, type UxPages, type UxTrend, type UxTrendWeek } from '../../contracts'
import { pageReady, renderApp, where } from '../../test/renderApp'
import { missingWith } from '../../test/missing'

const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!
const ROUTE = '/brands/brand-urinal/ux'
const open = () => pageReady('Experiența pe site')

describe('User experience: pagina (E-1, varianta a)', () => {
  it('titlul, subtitlul și secțiunea „Comportament pe dispozitiv”; apare în meniu după Trafic', async () => {
    renderApp({ route: ROUTE })
    await open()
    expect(screen.getByText(/Cum folosesc vizitatorii site-ul: unde se blochează, unde renunță/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Comportament pe dispozitiv' })).toBeInTheDocument()
    const links = within(screen.getByRole('navigation', { name: 'Module' })).getAllByRole('link').map((a) => a.textContent)
    expect(links.indexOf('Experiența pe site')).toBe(links.indexOf('Trafic și conversii') + 1)
    expect(document.title).toBe('Experiența pe site · Urinal · Analyzator')
  })

  it('o singură cerere pe secțiune; niciuna pentru canale, AI referrals sau tracking', async () => {
    const calls = { ch: 0, ai: 0, cl: 0, tq: 0, ut: 0, up: 0 }
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, traffic: { ...b.traffic, uxTrend: async (c) => (calls.ut++, b.traffic.uxTrend(c)), uxPages: async (c) => (calls.up++, b.traffic.uxPages(c)), channels: async (c, d) => (calls.ch++, b.traffic.channels(c, d)), aiReferrals: async (c) => (calls.ai++, b.traffic.aiReferrals(c)), clarityDevices: async (c) => (calls.cl++, b.traffic.clarityDevices(c)), trackingQuality: async (c) => (calls.tq++, b.traffic.trackingQuality(c)) } }) })
    await open()
    await within(section('Comportament pe dispozitiv')).findByRole('table')
    await within(section('Pagini cu cele mai multe semne de frustrare')).findByRole('table')
    expect(calls).toEqual({ ch: 0, ai: 0, cl: 1, tq: 0, ut: 1, up: 1 })
  })

  it('un brand nepermis nu declanșează nicio cerere Clarity', async () => {
    const { providers } = renderApp({ route: '/brands/brand-strain/ux' })
    const spy = vi.spyOn(providers.traffic, 'clarityDevices')
    expect(await screen.findByRole('heading', { name: 'Spațiu de brand indisponibil' })).toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('User experience: comportament (Clarity), mutat din Trafic', () => {
  it('Urinal: banner de sincronizare cu motivul, „Reconectează în Surse" pentru agency_admin', async () => {
    renderApp({ route: ROUTE })
    await open()
    const alert = await within(section('Comportament pe dispozitiv')).findByRole('alert')
    expect(alert).toHaveTextContent('Colectarea are probleme: Tokenul API a expirat.')
    expect(alert).toHaveTextContent(/Afișăm ultimele date importate/)
    await userEvent.click(within(alert).getByRole('button', { name: 'Reconectează în Surse' }))
    await waitFor(() => expect(where()).toBe('/admin/clients/brand-urinal?source=clarity'))
  })

  it('strategist vede bannerul, fără detaliul tehnic și fără acțiunea spre Surse', async () => {
    renderApp({ route: ROUTE, role: 'strategist' })
    await open()
    const alert = await within(section('Comportament pe dispozitiv')).findByRole('alert')
    expect(alert).toHaveTextContent(/Colectarea are probleme\. .*Afișăm ultimele date importate/)
    expect(alert).not.toHaveTextContent(/Token|Clarity/)
    expect(within(alert).queryByRole('button')).toBeNull()
  })

  it('client_viewer nu vede bannerul de colectare (decizia AV); tabelul cu ultimele date importate rămâne', async () => {
    renderApp({ route: ROUTE, role: 'client_viewer' })
    await open()
    const behavior = section('Comportament pe dispozitiv')
    await within(behavior).findByRole('table')
    expect(within(behavior).queryByRole('alert')).toBeNull()
    expect(behavior).not.toHaveTextContent(/Colectarea are probleme|ultimele date importate|Învechit/)
  })

  it('tabelul: patru metrici din registru, coloanele Toate + device, definiții provizorii marcate, stare Învechit', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Comportament pe dispozitiv')
    const table = await within(s).findByRole('table')
    for (const h of ['Indicator', 'Toate', 'Desktop', 'Mobil', 'Tabletă', 'Stare']) expect(within(table).getByRole('columnheader', { name: h })).toBeInTheDocument()
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual([
      expect.stringContaining('Sesiuni cu clickuri repetate'), expect.stringContaining('Sesiuni cu clickuri fără efect'), expect.stringContaining('Sesiuni cu întoarcere rapidă'), expect.stringContaining('Adâncimea medie de derulare'),
    ])
    for (const r of rows) {
      expect(within(r).getByText('Provizoriu')).toBeInTheDocument() // definiții draft în registru
      expect(within(r).getByText('Învechit')).toBeInTheDocument()
    }
    expect(within(s).getAllByText(/Date până la/).length).toBeGreaterThan(0)
  })

  it('valorile pe device nu sunt zero când lipsesc: Proenzi nu are Clarity conectat', async () => {
    renderApp({ route: '/brands/brand-proenzi/ux' })
    await open()
    // Fără sursă (decizia AG): secțiunea nu apare; pagina o numește, cu motivul în tooltip. Nicio valoare zero.
    expect(await missingWith(/Comportamentul pe site nu este încă colectat pentru acest brand/)).toHaveTextContent('Comportament pe dispozitiv')
    expect(screen.queryByRole('heading', { level: 2, name: 'Comportament pe dispozitiv' })).toBeNull()
  })

  it('Minimartieni: Clarity sănătos, fără banner', async () => {
    renderApp({ route: '/brands/brand-minimartieni/ux' })
    await open()
    await within(section('Comportament pe dispozitiv')).findByRole('table')
    expect(within(section('Comportament pe dispozitiv')).queryByRole('alert')).toBeNull()
  })

  it('tooltipul fiecărui indicator arată definiția din registru', async () => {
    renderApp({ route: ROUTE })
    await open()
    const th = within(await within(section('Comportament pe dispozitiv')).findByRole('table')).getAllByRole('rowheader')[0]!
    await userEvent.click(within(th).getByRole('button', { name: 'Ce înseamnă indicatorul' }))
    const tip = within(th).getByRole('tooltip')
    expect(tip).toHaveTextContent('Vizite în care cineva a apăsat de mai multe ori, nervos, în același loc.')
    expect(tip).toHaveTextContent('Sesiunile cu clickuri repetate (rage clicks); suma zilelor.')
    expect(tip).not.toHaveTextContent(/Clarity/)
  })
})

describe('Experiența pe site: blocurile din macheta din decembrie 2026 (decizia AP)', () => {
  const TREND = 'Evoluția semnelor de frustrare'
  const PAGES = 'Pagini cu cele mai multe semne de frustrare'
  const week = (start: string, end: string, days: number, dead: number | null, rage: number | null): UxTrendWeek => ({ week_start: start, week_end: end, collected_days: days, sessions: days ? days * 100 : null, dead_click_pct: dead, rage_click_pct: rage })
  const withTrend = (data: UxTrend) => (b: DataProviders): DataProviders => ({ ...b, traffic: { ...b.traffic, uxTrend: async () => ready(data) } })
  const page = (url: string, sessions: number, dead: number | null, rage: number | null, scroll: number | null): UxPageRow => ({ url, sessions, dead_click_pct: dead, rage_click_pct: rage, scroll_depth: scroll })
  const withPages = (data: Partial<UxPages>) => (b: DataProviders): DataProviders => ({ ...b, traffic: { ...b.traffic, uxPages: async () => ready({ min_sessions: 50, total_pages: 0, eligible_pages: 0, pages: [], data_as_of: null, ...data }) } })
  const text = (e: Element) => (e.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')
  const tableRows = async (name: string) => within(await within(section(name)).findByRole('table')).getAllByRole('row').slice(1)

  it('ordinea în pagină: comportamentul pe dispozitiv, evoluția, apoi paginile', async () => {
    renderApp({ route: ROUTE })
    await open()
    await within(section(PAGES)).findByRole('table')
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Comportament pe dispozitiv', TREND, PAGES])
    expect(section(TREND)).toHaveTextContent('Ponderea sesiunilor cu clickuri repetate și cu clickuri fără efect, pe săptămâni.')
    expect(section(PAGES)).toHaveTextContent('Unde merită să se uite echipa de site prima dată.')
  })

  it('evoluția: două serii în procente, pe săptămâni; săptămâna fără colectare rămâne goală, zero rămâne zero', async () => {
    const weeks = [week('2026-11-04', '2026-11-08', 5, 15, 2), week('2026-11-09', '2026-11-15', 0, null, null), week('2026-11-16', '2026-11-22', 7, 0, 0)]
    renderApp({ route: ROUTE, wrap: withTrend({ weeks }) })
    await open()
    const s = section(TREND)
    const series = await within(s).findByRole('group', { name: 'Serii afișate' })
    expect(within(series).getAllByRole('button').map((b) => b.textContent)).toEqual(['Clickuri fără efect', 'Clickuri repetate'])
    expect(within(s).getByRole('group', { name: /Evoluția semnelor de frustrare, pe săptămâni\. Folosește săgețile pentru a parcurge săptămânile\./ })).toBeInTheDocument()
    await userEvent.click(within(s).getByRole('button', { name: 'Vezi ca tabel' }))
    const table = within(s).getByRole('table')
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Săptămână', 'Clickuri fără efect', 'Clickuri repetate'])
    const rows = within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map(text))
    expect(rows[0]).toEqual(['15,0 %', '2,0 %'])
    // Săptămâna necolectată nu are nicio valoare: nici „0 %”, nici o estimare.
    expect(rows[1]!.join('')).not.toMatch(/\d/)
    expect(rows[2]).toEqual(['0,0 %', '0,0 %'])
    expect(s).toHaveTextContent('Săptămânile fără colectare rămân goale, nu zero.')
    expect(s).toHaveTextContent('Săptămânile de la capetele perioadei pot fi incomplete.')
  })

  it('evoluția: un indicator fără valori confirmate nu are linie și pagina o spune; celălalt își păstrează culoarea', async () => {
    renderApp({ route: ROUTE, wrap: withTrend({ weeks: [week('2026-11-02', '2026-11-08', 7, null, 2.5), week('2026-11-09', '2026-11-15', 7, null, 3)] }) })
    await open()
    const s = section(TREND)
    const series = await within(s).findByRole('group', { name: 'Serii afișate' })
    expect(within(series).getAllByRole('button').map((b) => b.textContent)).toEqual(['Clickuri repetate'])
    expect(s).toHaveTextContent('Pentru clickurile fără efect nu avem valori confirmate în perioada aleasă.')
    expect(s).not.toHaveTextContent(/rămân goale|capetele perioadei/)
    expect(s.innerHTML).toContain('var(--text)')
    expect(s.innerHTML).not.toContain('stroke="var(--accent)"')
  })

  it('evoluția: perioadă fără zile colectate și perioadă fără valori confirmate sunt două mesaje diferite, fără grafic', async () => {
    renderApp({ route: ROUTE, wrap: withTrend({ weeks: [week('2026-11-02', '2026-11-08', 0, null, null)] }) })
    await open()
    expect(await within(section(TREND)).findByText('Comportamentul pe site nu are zile colectate în perioada aleasă.')).toBeInTheDocument()
    expect(within(section(TREND)).queryByRole('group', { name: 'Serii afișate' })).toBeNull()
    cleanup()

    renderApp({ route: ROUTE, wrap: withTrend({ weeks: [week('2026-11-02', '2026-11-08', 7, null, null)] }) })
    await open()
    expect(await within(section(TREND)).findByText('Numărul sesiunilor cu semne de frustrare nu a putut fi confirmat în perioada aleasă.')).toBeInTheDocument()
    expect(within(section(TREND)).queryByRole('group', { name: 'Serii afișate' })).toBeNull()
  })

  it('paginile: ordinea serverului, procentele trimise de server, lipsa rămâne „Fără date”, zero rămâne zero', async () => {
    const pages = [page('https://site.test/produse/a', 100, 20, 5, 48), page('https://site.test/b', 300, 5, 10, null), page('https://site.test/e', 80, 0, 0, 0), page('https://site.test/d', 50, null, 2, 30)]
    renderApp({ route: ROUTE, wrap: withPages({ pages, total_pages: 5, eligible_pages: 4, data_as_of: '2026-11-17' }) })
    await open()
    const s = section(PAGES)
    const table = await within(s).findByRole('table')
    expect(within(table).getAllByRole('columnheader').map((h) => text(h).replace(/[↕↑↓]/g, '').trim())).toEqual(['Pagină', 'Sesiuni', 'Clickuri fără efect', 'Clickuri repetate', 'Derulare medie'])
    const rows = (await tableRows(PAGES)).map((r) => within(r).getAllByRole('cell').map(text))
    expect(rows).toEqual([
      ['/produse/a', '100', '20 %', '5 %', '48 %'],
      ['/b', '300', '5 %', '10 %', 'Fără date'],
      ['/e', '80', '0 %', '0 %', '0 %'],
      ['/d', '50', 'Fără date', '2 %', '30 %'],
    ])
    expect(within(table).getByText('/produse/a')).toHaveAttribute('title', 'https://site.test/produse/a')
    expect(s).toHaveTextContent('Doar paginile cu cel puțin 50 de sesiuni: 4 din 5 măsurate.')
    expect(s).toHaveTextContent(/Date până la 17 nov\.?\s2026/)
    expect(within(s).getByRole('button', { name: `Exportă CSV: ${PAGES}` })).toBeInTheDocument()
  })

  it('paginile: lista tăiată de server își spune mărimea; sortarea pe coloană lasă paginile fără valoare la urmă', async () => {
    const pages = [page('https://site.test/a', 100, 20, 5, 48), page('https://site.test/b', 300, 5, 10, 20), page('https://site.test/d', 50, null, 2, 30)]
    renderApp({ route: ROUTE, wrap: withPages({ pages, total_pages: 400, eligible_pages: 120 }) })
    await open()
    const s = section(PAGES)
    const table = await within(s).findByRole('table')
    expect(s).toHaveTextContent('Doar paginile cu cel puțin 50 de sesiuni: 120 din 400 măsurate, primele 3 în listă.')
    await userEvent.click(within(within(table).getByRole('columnheader', { name: /Clickuri fără efect/ })).getByRole('button'))
    expect((await tableRows(PAGES)).map((r) => text(within(r).getAllByRole('cell')[0]!)).at(-1)).toBe('/d')
  })

  it('paginile: nicio pagină peste prag și nicio pagină măsurată sunt două mesaje diferite', async () => {
    renderApp({ route: ROUTE, wrap: withPages({ total_pages: 12, eligible_pages: 0 }) })
    await open()
    expect(await within(section(PAGES)).findByText('Nicio pagină nu a avut cel puțin 50 de sesiuni în perioada aleasă (12 pagini măsurate).')).toBeInTheDocument()
    expect(section(PAGES)).not.toHaveTextContent(/Doar paginile/)
    cleanup()

    renderApp({ route: ROUTE, wrap: withPages({}) })
    await open()
    expect(await within(section(PAGES)).findByText('Nicio pagină cu sesiuni măsurate în perioada aleasă.')).toBeInTheDocument()
  })

  it('fără sursă, secțiunile noi nu se desenează: pagina le numește, cu motivul (decizia AG)', async () => {
    renderApp({ route: '/brands/brand-proenzi/ux' })
    await open()
    const reason = /Comportamentul pe site nu este încă colectat pentru acest brand/
    const notice = await missingWith(reason)
    await waitFor(() => expect(notice.closest('[role="status"]')).toHaveTextContent(PAGES))
    expect(notice.closest('[role="status"]')).toHaveTextContent(TREND)
    expect(screen.queryByRole('heading', { level: 2, name: TREND })).toBeNull()
    expect(screen.queryByRole('heading', { level: 2, name: PAGES })).toBeNull()
    expect(screen.queryByText(/0 %/)).toBeNull()
  })

  it('eroarea unei secțiuni nu le ascunde pe celelalte și se poate reîncerca', async () => {
    let fail = true
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, traffic: { ...b.traffic, uxPages: async (c) => (fail ? failed('Paginile nu au putut fi citite.') : b.traffic.uxPages(c)), uxTrend: async () => notConnected('Fără colectare.') } }) })
    await open()
    const s = section(PAGES)
    expect(await within(s).findByText('Paginile nu au putut fi citite.')).toBeInTheDocument()
    expect(await within(section('Comportament pe dispozitiv')).findByRole('table')).toBeInTheDocument()
    fail = false
    await userEvent.click(within(s).getByRole('button', { name: 'Reîncearcă' }))
    expect(await within(section(PAGES)).findByRole('table')).toBeInTheDocument()
  })

  it('clientul vede aceleași secțiuni, fără numele instrumentului', async () => {
    renderApp({ route: '/brands/brand-minimartieni/ux', role: 'client_viewer' })
    await open()
    await within(section(PAGES)).findByRole('table')
    await within(section(TREND)).findByRole('group', { name: 'Serii afișate' })
    expect(document.body.textContent).not.toMatch(/Clarity/i)
  })
})
