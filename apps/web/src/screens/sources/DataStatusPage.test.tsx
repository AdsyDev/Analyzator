import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { failed, ready, type DataProviders, type DataStatus, type MetricDefinition, type SetupGaps } from '../../contracts'
import { dataStatusSample, setupGapsSample } from '../../test/dataStatus'
import { pageReady, renderApp, where } from '../../test/renderApp'

const ROUTE = '/brands/brand-urinal/sources'
const open = () => pageReady('Starea datelor')
const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!
const withStatus = (s: DataStatus) => (b: DataProviders): DataProviders => ({ ...b, sources: { ...b.sources, dataStatus: async () => ready(s) } })
const withGaps = (g: SetupGaps) => (b: DataProviders): DataProviders => ({ ...b, sources: { ...b.sources, dataStatus: async () => ready(dataStatusSample()), setupGaps: async () => ready(g) } })
const channelRows = () => within(within(section('Canalele brandului')).getByRole('table', { name: 'Canalele brandului' })).getAllByRole('row').slice(1)
const rowOf = (name: string | RegExp) => channelRows().find((r) => (typeof name === 'string' ? r.textContent?.includes(name) : name.test(r.textContent ?? '')))!

describe('Starea datelor (decizia AY)', () => {
  it('stă în meniu la „Administrare”, fără bară de perioadă; linia din bara de sus duce aici', async () => {
    renderApp({ route: ROUTE, role: 'strategist', wrap: withStatus(dataStatusSample()) })
    await open()
    const admin = screen.getByRole('navigation', { name: 'Administrare' })
    expect(within(admin).getByRole('link', { name: 'Starea datelor' })).toHaveAttribute('aria-current', 'page')
    expect(within(screen.getByRole('navigation', { name: 'Module' })).queryByRole('link', { name: 'Starea datelor' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Filtre' })).toBeNull()
    const top = screen.getByTitle('Vezi starea datelor pe fiecare canal')
    expect(top.getAttribute('href')).toMatch(/^\/brands\/brand-urinal\/sources/)
  })

  it('cele patru carduri arată numerele serverului, cu fereastra pe care se numără acoperirea', async () => {
    renderApp({ route: ROUTE, wrap: withStatus(dataStatusSample()) })
    await open()
    const cards = within(screen.getByLabelText('Starea datelor, pe scurt')).getAllByTestId('status-card')
    expect(cards).toHaveLength(4)
    expect(cards[0]).toHaveTextContent(/Canale la zi.*din cele urmărite.*5 din 8/)
    expect(cards[1]).toHaveTextContent(/Acoperire medie.*pe ultimele 28 de zile.*51 %.*5 nov\. - 2 dec\. 2026/)
    expect(cards[2]).toHaveTextContent(/Indicatori cu definiție provizorie.*în registrul de metrici.*12.*din 42 de indicatori/)
    expect(cards[3]).toHaveTextContent(/Ultima actualizare.*pe orice canal.*2 dec\. 2026, 12:00/)
  })

  it('fără niciun canal urmărit, cardurile spun „Fără date”, nu zero', async () => {
    const d = dataStatusSample()
    const off = d.channels.filter((c) => c.state === 'not_connected')
    renderApp({ route: ROUTE, wrap: withStatus({ ...d, channels: off, issues: [], summary: { ...d.summary, tracked: 0, current: 0, coverage_mean: null, last_import_at: null } }) })
    await open()
    const cards = screen.getAllByTestId('status-card')
    expect(cards[0]).toHaveTextContent(/Fără date.*Niciun canal conectat încă\./)
    expect(cards[0]).not.toHaveTextContent('0 din 0')
    expect(cards[1]).toHaveTextContent(/Fără date.*Niciun canal urmărit nu are acoperire de calculat\./)
    expect(cards[1]).not.toHaveTextContent('%')
    expect(cards[3]).toHaveTextContent(/Fără date.*Niciun import încă\./)
    expect(section('Canalele brandului')).toHaveTextContent('Niciun canal urmărit încă.')
  })

  it('tabelul are un rând pe canal și sursă, în ordinea serverului, cu starea și motivul ei', async () => {
    renderApp({ route: ROUTE, wrap: withStatus(dataStatusSample()) })
    await open()
    const s = section('Canalele brandului')
    expect(within(s).getAllByRole('columnheader').map((h) => h.textContent?.replace(/[↕↑↓]/g, '').trim())).toEqual(['Canal de date', 'Ce alimentează', 'Stare', 'Date până la', 'Acoperire', 'Frecvență', 'Ultima actualizare'])
    const rows = channelRows()
    expect(rows).toHaveLength(10)
    expect(rows.map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual([
      'Răspunsuri AISEOmonitor',
      'Poziții în căutăriSEOmonitor',
      'Căutări GoogleSearch Console',
      'Trafic pe siteGoogle Analytics 4',
      'Comportament pe siteMicrosoft Clarity',
      'Social mediaPlanable Analytics',
      'MențiuniPlanable Listening',
      'PublicitateGoogle Ads',
      'PublicitateMeta Ads',
      'PublicitateTikTok Ads',
    ])
    const state = (name: string) => within(rowOf(name)).getAllByRole('cell')[2]!.textContent
    expect(state('Poziții în căutări')).toBe('La zi')
    expect(state('Căutări Google')).toBe('Întârziată')
    expect(state('Microsoft Clarity')).toBe('Nu răspundeCheia de acces a fost refuzată.Ultima colectare a eșuat.')
    expect(state('Social media')).toBe('Fără date')
    expect(state('TikTok Ads')).toBe('NeconectatăNiciun import încă.')
    // Un singur eșec nu schimbă starea: canalul rămâne „La zi”, cu nota ultimei colectări.
    expect(state('Trafic pe site')).toBe('La ziUltima colectare a eșuat: accesul a fost refuzat de furnizor.')
    expect(s).toHaveTextContent('8 canale urmărite din 10. Acoperirea se numără pe ultimele 28 de zile, încheiate ieri (2 dec. 2026)')
  })

  it('„Ce alimentează” duce la ecranele brandului; frecvența și ultima actualizare vin pe fiecare rând', async () => {
    renderApp({ route: ROUTE, wrap: withStatus(dataStatusSample()) })
    await open()
    const ai = rowOf('Răspunsuri AI')
    expect(within(ai).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Vizibilitate în AI', '/brands/brand-urinal/ai'],
      ['Competiție', '/brands/brand-urinal/competition'],
      ['Imagine de ansamblu', '/brands/brand-urinal/overview'],
    ])
    const cells = (name: string) => within(rowOf(name)).getAllByRole('cell').map((c) => c.textContent)
    expect(cells('Răspunsuri AI').slice(3)).toEqual(['1 dec. 2026', '50 %', 'Zilnic (măsurare săptămânală)', '2 dec. 2026, 08:10'])
    expect(cells('Meta Ads').slice(3)).toEqual(['29 nov. 2026', '25 %', 'La încărcare', '2 dec. 2026, 12:00'])
    expect(cells('Google Ads').slice(3)).toEqual(['Fără date', 'Fără date', 'Săptămânal, marțea', 'Niciun import'])
  })

  it('acoperirea: bara e a procentului de la server; zero, lipsă și „nu se aplică” sunt trei lucruri diferite', async () => {
    renderApp({ route: ROUTE, wrap: withStatus(dataStatusSample()) })
    await open()
    const cell = (name: string) => within(rowOf(name)).getAllByRole('cell')[4]!
    const bar = (name: string) => within(cell(name)).queryByTestId('coverage-bar')
    expect(bar('Trafic pe site')?.style.width).toBe('75%')
    expect(cell('Trafic pe site').querySelector('[title]')).toHaveAttribute('title', '21 din 28 de zile cu date')
    expect(cell('Răspunsuri AI').querySelector('[title]')).toHaveAttribute('title', '2 din 4 săptămâni cu măsurare')
    // Conectat, dar fără nicio zi: zero măsurat.
    expect(cell('Social media')).toHaveTextContent('0 %')
    expect(bar('Social media')?.style.width).toBe('0%')
    // Mențiuni: o zi fără mențiuni e legitimă, deci acoperirea nu se calculează.
    expect(cell('Mențiuni')).toHaveTextContent('Nu se aplică')
    expect(bar('Mențiuni')).toBeNull()
    // Neconectat: lipsă, fără bară și fără procent.
    expect(cell('TikTok Ads')).toHaveTextContent('Fără date')
    expect(cell('TikTok Ads')).not.toHaveTextContent('%')
    expect(bar('TikTok Ads')).toBeNull()
  })

  it('filtrul „Stare” e local tabelului și oferă doar stările prezente', async () => {
    renderApp({ route: ROUTE, wrap: withStatus(dataStatusSample()) })
    await open()
    const s = section('Canalele brandului')
    await userEvent.click(within(s).getByRole('button', { name: 'Filtrează după stare' }))
    expect(screen.getAllByRole('menuitemradio').map((o) => o.textContent?.replace('✓', ''))).toEqual(['Toate canalele', 'La zi', 'Întârziată', 'Nu răspunde', 'Fără date', 'Neconectată'])
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Neconectată' }))
    expect(channelRows().map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual(['PublicitateGoogle Ads', 'PublicitateTikTok Ads'])
    // Cardurile și lista de probleme nu se schimbă odată cu filtrul.
    expect(screen.getAllByTestId('status-card')[0]).toHaveTextContent('5 din 8')
    expect(within(screen.getByRole('list', { name: 'Probleme deschise' })).getAllByRole('listitem')).toHaveLength(7)
    expect(where()).toBe(ROUTE)

    cleanup()
    const d = dataStatusSample()
    const only = d.channels.filter((c) => c.state === 'current' || c.state === 'not_connected')
    renderApp({ route: ROUTE, wrap: withStatus({ ...d, channels: only, issues: [], summary: { ...d.summary, tracked: 5 } }) })
    await open()
    await userEvent.click(within(section('Canalele brandului')).getByRole('button', { name: 'Filtrează după stare' }))
    expect(screen.getAllByRole('menuitemradio').map((o) => o.textContent?.replace('✓', ''))).toEqual(['Toate canalele', 'La zi', 'Neconectată'])
  })

  it('„Ce lipsește acum”: problemele serverului, în ordinea lui, fiecare cu tipul ei', async () => {
    renderApp({ route: ROUTE, wrap: withStatus(dataStatusSample()) })
    await open()
    const items = within(within(section('Ce lipsește acum')).getByRole('list', { name: 'Probleme deschise' })).getAllByRole('listitem')
    expect(items.map((i) => i.getAttribute('data-kind'))).toEqual(['failing', 'watch', 'watch', 'watch', 'watch', 'setup', 'setup'])
    expect(items[0]).toHaveTextContent('Comportament pe site: colectarea nu răspunde')
    expect(items[0]).toHaveTextContent('Nu răspunde')
    expect(items[1]).toHaveTextContent('Căutări Google: date până la 18 nov. 2026')
    expect(items[1]).toHaveTextContent('De urmărit')
    expect(items[5]).toHaveTextContent('2 platforme AI nu sunt colectate')
    expect(items[6]).toHaveTextContent('2 canale nu sunt conectate')
    expect(items[6]).toHaveTextContent('De configurat')
  })

  it('fără probleme deschise, blocul spune asta; nu rămâne gol', async () => {
    renderApp({ route: ROUTE, wrap: withStatus({ ...dataStatusSample(), issues: [] }) })
    await open()
    const s = section('Ce lipsește acum')
    expect(s).toHaveTextContent('Nicio problemă deschisă: toate canalele urmărite sunt la zi.')
    expect(within(s).queryByRole('list')).toBeNull()
  })

  it('registrul arată definițiile provizorii întâi, cu același text ca tooltipurile cardurilor', async () => {
    const { providers } = renderApp({ route: ROUTE, wrap: withStatus(dataStatusSample()) })
    await open()
    const all = await providers.metrics.registry()
    if (all.kind !== 'ready') throw new Error('registrul lipsește din fixtures')
    const drafts = all.data.filter((m) => m.lifecycle === 'draft')
    expect(drafts.length).toBeGreaterThan(0)
    const s = section('Registrul de indicatori')
    expect(within(s).getAllByRole('columnheader').map((h) => h.textContent?.replace(/[↕↑↓]/g, '').trim())).toEqual(['Indicator', 'Ce înseamnă', 'Canal', 'Starea definiției'])
    const rows = within(within(s).getByRole('table', { name: 'Registrul de indicatori' })).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(Math.min(6, all.data.length))
    const expected = [...all.data].sort((a, b) => Number(a.lifecycle !== 'draft') - Number(b.lifecycle !== 'draft') || a.label.localeCompare(b.label, 'ro')).slice(0, rows.length)
    rows.forEach((r, i) => {
      const m = expected[i] as MetricDefinition
      const cells = within(r).getAllByRole('cell')
      expect(cells[0]).toHaveTextContent(m.label)
      expect(cells[1]).toHaveTextContent(m.help ?? m.formula)
      expect(cells[3]).toHaveTextContent(m.lifecycle === 'draft' ? 'Provizorie' : 'Confirmată')
    })
    expect(s).toHaveTextContent(new RegExp(`${drafts.length === 1 ? 'O definiție provizorie' : `${drafts.length} definiții provizorii`}, din ${all.data.length} de indicatori`))
  })

  it('registrul care nu se încarcă nu ascunde starea canalelor', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...withStatus(dataStatusSample())(b), metrics: { ...b.metrics, registry: async () => failed('Registrul nu a putut fi citit.') } }) })
    await open()
    expect(channelRows()).toHaveLength(10)
    expect(section('Registrul de indicatori')).toHaveTextContent('Registrul nu a putut fi citit.')
  })

  it('doar administratorul agenției are legătura spre sursele site-ului; nimeni nu are buton de reimport', async () => {
    renderApp({ route: ROUTE, role: 'agency_admin', wrap: withStatus(dataStatusSample()) })
    await open()
    expect(screen.getByRole('link', { name: 'Deschide sursele site-ului' })).toHaveAttribute('href', '/admin/clients/brand-urinal')
    expect(screen.queryByRole('button', { name: /Reîncearcă importul/ })).toBeNull()
    cleanup()
    for (const role of ['strategist', 'account'] as const) {
      renderApp({ route: ROUTE, role, wrap: withStatus(dataStatusSample()) })
      await open()
      expect(screen.queryByRole('link', { name: 'Deschide sursele site-ului' })).toBeNull()
      expect(channelRows()).toHaveLength(10)
      cleanup()
    }
  })

  it('eroarea serverului e eroare, cu reîncercare; nu se desenează carduri goale', async () => {
    let calls = 0
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, sources: { ...b.sources, dataStatus: async () => (++calls === 1 ? failed('Starea datelor nu a putut fi citită.') : ready(dataStatusSample())) } }) })
    await open()
    expect(screen.getByText('Starea datelor nu a putut fi citită.')).toBeInTheDocument()
    expect(screen.queryAllByTestId('status-card')).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: /Reîncearcă/ }))
    await waitFor(() => expect(screen.getAllByTestId('status-card')).toHaveLength(4))
  })

  it('clientul nu ajunge pe ecran: e trimis la imaginea de ansamblu, iar starea datelor nu se cere', async () => {
    const dataStatus = vi.fn(async () => ready(dataStatusSample()))
    renderApp({ route: ROUTE, role: 'client_viewer', wrap: (b) => ({ ...b, sources: { ...b.sources, dataStatus } }) })
    await pageReady('Imaginea completă a brandului')
    expect(where()).toMatch(/^\/brands\/brand-urinal\/overview/)
    expect(dataStatus).not.toHaveBeenCalled()
    expect(screen.queryByRole('link', { name: 'Starea datelor' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Administrare' })).toBeNull()
    expect(screen.queryByTitle('Vezi starea datelor pe fiecare canal')).toBeNull()
  })

  describe('lista „De configurat” (decizia BV)', () => {
    const setup = () => within(section('De configurat'))

    it('arată elementele serverului, în ordinea lui, cu zona fiecăruia și legătura spre setul de competitori', async () => {
      renderApp({ route: ROUTE, role: 'strategist', wrap: withGaps(setupGapsSample()) })
      await open()
      const rows = await waitFor(() => setup().getAllByRole('listitem'))
      expect(rows.map((r) => r.querySelector('span > span')?.textContent)).toEqual([
        'Profilurile sociale ale competitorilor nu sunt urmărite',
        'Cuvântul „alt brand” nu e legat de niciun competitor',
        'Profilul „Alt Brand (@altcineva), Instagram” nu e legat de niciun competitor',
        'C2 Competitor 2: niciun cuvânt urmărit',
        'C3 Competitor 3: niciun profil social urmărit',
        'GA4 nu trimite evenimente cheie',
      ])
      expect(rows[3]).toHaveTextContent('S-a căutat: „comp2”, „Comp Doi”.')
      expect(rows[0]).toHaveTextContent(/Competitori$/)
      expect(rows[5]).toHaveTextContent(/Trafic pe site$/)
      expect(setup().getByText(/Setul în vigoare: versiunea 2, din 1 nov\. 2026, cu 3 competitori\./)).toBeInTheDocument()
      expect(setup().getByRole('link', { name: 'Deschide setul de competitori' })).toHaveAttribute('href', '/brands/brand-urinal/config#competitors')
    })

    it('brand fără set: un singur element, fără rândul despre setul în vigoare', async () => {
      renderApp({ route: ROUTE, wrap: withGaps({ ...setupGapsSample(), competitor_set: null, items: [{ code: 'no_competitor_set', tracked_keywords: 12, tracked_profiles: 4 }] }) })
      await open()
      const rows = await waitFor(() => setup().getAllByRole('listitem'))
      expect(rows).toHaveLength(1)
      expect(rows[0]).toHaveTextContent('Se urmăresc deja 12 cuvinte și 4 profiluri sociale ale competitorilor')
      expect(setup().queryByText(/Setul în vigoare/)).toBeNull()
      expect(setup().getByRole('link', { name: 'Deschide setul de competitori' })).toBeInTheDocument()
    })

    it('doar evenimentele cheie lipsesc: fără legătura spre competitori', async () => {
      renderApp({ route: ROUTE, wrap: withGaps({ ...setupGapsSample(), items: [{ code: 'no_key_events', sessions_days: 27 }] }) })
      await open()
      await waitFor(() => expect(setup().getAllByRole('listitem')).toHaveLength(1))
      expect(setup().queryByRole('link', { name: 'Deschide setul de competitori' })).toBeNull()
    })

    it('lista goală spune că nu e nimic de configurat, nu rămâne un spațiu gol', async () => {
      renderApp({ route: ROUTE, wrap: withGaps({ ...setupGapsSample(), items: [] }) })
      await open()
      expect(await setup().findByText('Nimic de configurat: tot ce se colectează are unde să apară.')).toBeInTheDocument()
      expect(setup().queryByRole('list')).toBeNull()
    })

    it('o eroare a listei nu ascunde restul ecranului și se poate reîncerca', async () => {
      let calls = 0
      renderApp({ route: ROUTE, wrap: (b) => ({ ...b, sources: { ...b.sources, dataStatus: async () => ready(dataStatusSample()), setupGaps: async () => (++calls === 1 ? failed('Lista nu a putut fi citită.') : ready(setupGapsSample())) } }) })
      await open()
      expect(await setup().findByText('Lista nu a putut fi citită.')).toBeInTheDocument()
      expect(screen.getAllByTestId('status-card')).toHaveLength(4)
      expect(channelRows()).toHaveLength(10)
      await userEvent.click(setup().getByRole('button', { name: /Reîncearcă/ }))
      await waitFor(() => expect(setup().getAllByRole('listitem')).toHaveLength(6))
    })

    it('clientul nu cere lista', async () => {
      const setupGaps = vi.fn(async () => ready(setupGapsSample()))
      renderApp({ route: ROUTE, role: 'client_viewer', wrap: (b) => ({ ...b, sources: { ...b.sources, setupGaps } }) })
      await pageReady('Imaginea completă a brandului')
      expect(setupGaps).not.toHaveBeenCalled()
    })
  })

  it('previzualizarea desenează ecranul pe toate brandurile, din același contract', async () => {
    for (const brand of ['brand-urinal', 'brand-minimartieni', 'brand-proenzi']) {
      renderApp({ route: `/brands/${brand}/sources`, role: 'account' })
      await open()
      expect(screen.getAllByTestId('status-card')).toHaveLength(4)
      expect(channelRows()).toHaveLength(10)
      cleanup()
    }
  })
})
