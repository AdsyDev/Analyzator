import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { failed, notConnected, ready, type AiDomainTypes, type DataProviders, type DomainType } from '../../contracts'
import { domainTypesSample } from '../../test/aiCited'
import { pageReady, renderApp, where } from '../../test/renderApp'

const ROUTE = '/brands/brand-urinal/domains'
const open = () => pageReady('Domenii citate')
const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!
const rows = () => within(screen.getByRole('table', { name: 'Clasificarea domeniilor citate' })).getAllByRole('row').slice(1)
const domains = () => rows().map((r) => within(r).getAllByRole('cell')[0]!.textContent)
const showAll = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Filtrează domeniile' }))
  await userEvent.click(screen.getByRole('menuitemradio', { name: 'Toate domeniile' }))
}

/** Un server fals: ține lista în memorie și aplică aceeași ordine a tipurilor ca `metrics.domain_type`. */
function backend(start: AiDomainTypes = domainTypesSample()) {
  let state = start
  const set = vi.fn(async (_brand: { id: string; tenant_id: string }, domain: string, type: DomainType | null) => {
    const list = state.domains.map((d) => {
      if (d.domain !== domain) return d
      const auto = d.type_origin === 'competitor_set' || (d.manual_type !== null && d.domain.startsWith('competitor'))
      return type === null ? { ...d, manual_type: null, type: auto ? ('competitor' as const) : null, type_origin: auto ? ('competitor_set' as const) : null } : { ...d, manual_type: type, type, type_origin: 'manual' as const }
    })
    const off = list.filter((d) => d.type === null)
    state = { ...state, domains: list, domains_unclassified: off.length, citations_unclassified: off.reduce((n, d) => n + d.citations, 0) }
    return ready(null)
  })
  const list = vi.fn(async () => ready(state))
  const wrap = (b: DataProviders): DataProviders => ({ ...b, ai: { ...b.ai, domainTypes: list, setDomainType: set } })
  return { wrap, set, list }
}

describe('Domenii citate (decizia AZ)', () => {
  it('stă în meniu la „Administrare”, fără bară de perioadă', async () => {
    renderApp({ route: ROUTE, role: 'strategist', wrap: backend().wrap })
    await open()
    expect(within(screen.getByRole('navigation', { name: 'Administrare' })).getByRole('link', { name: 'Domenii citate' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('region', { name: 'Filtre' })).toBeNull()
  })

  it('cardurile arată numărătorile serverului', async () => {
    renderApp({ route: ROUTE, wrap: backend().wrap })
    await open()
    const cards = within(screen.getByLabelText('Domeniile citate, pe scurt')).getAllByTestId('domain-card')
    expect(cards.map((c) => c.textContent)).toEqual(['Domenii citate5în toate răspunsurile AI colectate', 'Neclasificate2apar ca „Neclasificate încă” în grafic', 'Citări fără tip7din 20 de citări'])
  })

  it('pornește pe domeniile neclasificate, în ordinea serverului; „Toate domeniile” le arată pe toate', async () => {
    renderApp({ route: ROUTE, wrap: backend().wrap })
    await open()
    expect(screen.getByRole('button', { name: 'Filtrează domeniile' })).toHaveTextContent('Arată:Neclasificate')
    expect(domains()).toEqual(['necunoscut.test', 'altul.test'])
    await showAll()
    expect(domains()).toEqual(['necunoscut.test', 'altul.test', 'emag.test', 'competitor1.test', '1a.test'])
    const cells = (domain: string) => within(rows().find((r) => r.textContent?.includes(domain))!).getAllByRole('cell')
    expect(cells('necunoscut.test').slice(1, 4).map((c) => c.textContent)).toEqual(['5', '4', '1 dec. 2026'])
    expect(cells('altul.test')[3]).toHaveTextContent('Fără date')
    expect(cells('emag.test')[5]).toHaveTextContent('Clasificat de echipa Analyzator.')
    expect(cells('competitor1.test')[5]).toHaveTextContent('Recunoscut automat: domeniul unui competitor din setul în vigoare.')
  })

  it('site-ul propriu nu se reclasifică; un competitor recunoscut automat poate primi alt tip', async () => {
    renderApp({ route: ROUTE, wrap: backend().wrap })
    await open()
    await showAll()
    expect(screen.queryByRole('combobox', { name: 'Tipul domeniului 1a.test' })).toBeNull()
    expect(within(rows().find((r) => r.textContent?.includes('1a.test'))!).getAllByRole('cell')[4]).toHaveTextContent('Site propriu')
    const rival = screen.getByRole('combobox', { name: 'Tipul domeniului competitor1.test' })
    expect(within(rival).getAllByRole('option').map((o) => o.textContent)).toEqual(['Automat: competitor', 'Retailer', 'Publicație', 'Forum', 'Competitor', 'Site propriu', 'Altele'])
    expect(rival).toHaveValue('')
    expect(screen.getByRole('combobox', { name: 'Tipul domeniului emag.test' })).toHaveValue('retailer')
    expect(within(screen.getByRole('combobox', { name: 'Tipul domeniului necunoscut.test' })).getAllByRole('option')[0]).toHaveTextContent('Neclasificat')
  })

  it('alegerea unui tip se salvează pe loc, lista se recitește fără schelet, iar domeniul iese din „Neclasificate”', async () => {
    const be = backend()
    renderApp({ route: ROUTE, role: 'strategist', wrap: be.wrap })
    await open()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Tipul domeniului necunoscut.test' }), 'publication')
    await waitFor(() => expect(domains()).toEqual(['altul.test']))
    expect(be.set).toHaveBeenCalledTimes(1)
    expect(be.set.mock.calls[0]!.slice(1)).toEqual(['necunoscut.test', 'publication'])
    expect(be.set.mock.calls[0]![0]).toMatchObject({ id: 'brand-urinal' })
    expect(be.list).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('status', { name: /Se încarcă/ })).toBeNull()
    expect(screen.getAllByTestId('domain-card')[1]).toHaveTextContent('Neclasificate1')
    expect(screen.getAllByTestId('domain-card')[2]).toHaveTextContent('Citări fără tip2')
    await showAll()
    expect(screen.getByRole('combobox', { name: 'Tipul domeniului necunoscut.test' })).toHaveValue('publication')
  })

  it('„Neclasificat” șterge clasificarea agenției; un competitor revine la tipul automat', async () => {
    const be = backend()
    renderApp({ route: ROUTE, wrap: be.wrap })
    await open()
    await showAll()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Tipul domeniului emag.test' }), '')
    await waitFor(() => expect(screen.getAllByTestId('domain-card')[1]).toHaveTextContent('Neclasificate3'))
    expect(be.set.mock.calls[0]!.slice(1)).toEqual(['emag.test', null])
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Tipul domeniului competitor1.test' }), 'retailer')
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Tipul domeniului competitor1.test' })).toHaveValue('retailer'))
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Tipul domeniului competitor1.test' }), '')
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Tipul domeniului competitor1.test' })).toHaveValue(''))
    expect(within(rows().find((r) => r.textContent?.includes('competitor1.test'))!).getAllByRole('cell')[5]).toHaveTextContent(/^Recunoscut automat/)
  })

  it('o salvare eșuată spune de ce pe rândul ei și nu schimbă nimic', async () => {
    const be = backend()
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, ai: { ...be.wrap(b).ai, setDomainType: async () => failed('Doar administratorul agenției și strategistul pot clasifica domeniile.') } }) })
    await open()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Tipul domeniului necunoscut.test' }), 'forum')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Doar administratorul agenției și strategistul pot clasifica domeniile.')
    expect(rows().find((r) => r.textContent?.includes('necunoscut.test'))).toContainElement(alert)
    expect(screen.getByRole('combobox', { name: 'Tipul domeniului necunoscut.test' })).toHaveValue('')
    expect(domains()).toEqual(['necunoscut.test', 'altul.test'])
    expect(be.list).toHaveBeenCalledTimes(1)
  })

  it('account-ul vede lista, fără să poată schimba tipurile', async () => {
    renderApp({ route: ROUTE, role: 'account', wrap: backend(domainTypesSample({ can_edit: false })).wrap })
    await open()
    expect(screen.queryAllByRole('combobox', { name: /Tipul domeniului/ })).toHaveLength(0)
    expect(within(rows()[0]!).getAllByRole('cell')[4]).toHaveTextContent('Neclasificat')
    expect(section('Clasificarea domeniilor')).toHaveTextContent('Doar administratorul agenției și strategistul pot schimba clasificarea.')
  })

  it('cu toate domeniile clasificate, pornește pe „Toate domeniile” și spune că nu mai e nimic de făcut', async () => {
    const d = domainTypesSample()
    const all = { ...d, domains_unclassified: 0, citations_unclassified: 0, domains: d.domains.filter((x) => x.type !== null), domains_total: 3 }
    renderApp({ route: ROUTE, wrap: backend(all).wrap })
    await open()
    expect(screen.getByRole('button', { name: 'Filtrează domeniile' })).toHaveTextContent('Arată:Toate domeniile')
    expect(screen.getAllByTestId('domain-card')[1]).toHaveTextContent('Neclasificate0Toate domeniile au un tip.')
    expect(domains()).toHaveLength(3)
    await userEvent.click(screen.getByRole('button', { name: 'Filtrează domeniile' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Neclasificate' }))
    expect(section('Clasificarea domeniilor')).toHaveTextContent('Niciun domeniu neclasificat: toate au un tip.')
  })

  it('când lista e tăiată la limita serverului, se spune câte domenii sunt afișate', async () => {
    renderApp({ route: ROUTE, wrap: backend(domainTypesSample({ domains_total: 800 })).wrap })
    await open()
    expect(section('Clasificarea domeniilor')).toHaveTextContent('Sunt afișate primele 5 din 800 domenii, cele neclasificate întâi.')
  })

  it('fără răspunsuri AI colectate, ecranul spune asta; nu desenează un tabel gol', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, ai: { ...b.ai, domainTypes: async () => notConnected('Răspunsurile AI nu sunt încă colectate pentru acest brand.') } }) })
    await open()
    expect(screen.getByText('Răspunsurile AI nu sunt încă colectate pentru acest brand.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryAllByTestId('domain-card')).toHaveLength(0)
  })

  it('clientul nu ajunge pe ecran: e trimis la imaginea de ansamblu, iar lista nu se cere', async () => {
    const be = backend()
    renderApp({ route: ROUTE, role: 'client_viewer', wrap: be.wrap })
    await pageReady('Imaginea completă a brandului')
    expect(where()).toMatch(/^\/brands\/brand-urinal\/overview/)
    expect(be.list).not.toHaveBeenCalled()
    expect(screen.queryByRole('link', { name: 'Domenii citate' })).toBeNull()
  })

  it('previzualizarea: clasificarea se vede apoi în „Vizibilitate în AI” (același provider)', async () => {
    const { providers } = renderApp({ route: ROUTE, role: 'strategist' })
    await open()
    const before = domains()
    expect(before.length).toBeGreaterThan(0)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: `Tipul domeniului ${before[0]}` }), 'other')
    await waitFor(() => expect(domains()).not.toContain(before[0]))
    const list = await providers.ai.domainTypes('brand-urinal')
    expect(list.kind === 'ready' && list.data.domains.find((d) => d.domain === before[0])).toMatchObject({ type: 'other', type_origin: 'manual', manual_type: 'other' })
    cleanup()
  })
})
