import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createSupabaseConfig } from '../../data/supabase/adminProviders'
import { createSupabaseProviders } from '../../data/supabase/providers'
import { fakeDataClient } from '../../test/fakeDataClient'
import { addDays, todayBucharest } from '../../lib/period'
import { pageReady, renderApp, where } from '../../test/renderApp'
import { expectNoSourceDisconnected, missingNotice, missingWith } from '../../test/missing'
import { termsSample } from '../../test/searchShare'
import { failed, ready, type DataProviders } from '../../contracts'

const URL = '/admin/config'
const useBrand = (id: string) => window.localStorage.setItem('az-brand', id)
const section = async (name: string) => (await screen.findByRole('heading', { level: 2, name })).closest('section')!

describe('Administrare → Configurare (fixtures de previzualizare)', () => {
  it('competitorii: versiunea în vigoare marcată, istoric cu dată efectivă și notă', async () => {
    useBrand('brand-urinal')
    renderApp({ route: URL })
    await pageReady('Configurare')
    const s = await section('Competitori')
    const table = await within(s).findByRole('table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(3)
    expect(within(rows[0]!).getByText('v3')).toBeInTheDocument()
    expect(within(rows[0]!).getByText('În vigoare')).toBeInTheDocument()
    expect(within(rows[0]!).getByText(/Uronova/)).toBeInTheDocument()
    expect(within(rows[1]!).queryByText('În vigoare')).toBeNull()
    expect(within(rows[2]!).getByText('Set inițial, validat cu clientul.')).toBeInTheDocument()
    expect(s).toHaveTextContent(/Versiunile sunt imutabile/)
    // O schimbare e o versiune nouă, nu o editare a celei existente.
    expect(within(s).getByRole('button', { name: 'Versiune nouă' })).toBeInTheDocument()
    expect(within(s).queryByRole('button', { name: /Modifică|Editează|Șterge/ })).toBeNull()
  })

  it('aliasuri: listă; brand fără aliasuri are stare goală explicată', async () => {
    useBrand('brand-urinal')
    renderApp({ route: URL })
    await pageReady('Configurare')
    expect(await within(await section('Aliasuri')).findByText('Urinal Forte')).toBeInTheDocument()
  })

  it('brand fără aliasuri sau competitori: stări goale, nu zero', async () => {
    useBrand('brand-proenzi')
    renderApp({ route: URL })
    await pageReady('Configurare')
    expect(await within(await section('Aliasuri')).findByText('Niciun alias')).toBeInTheDocument()
    expect(await within(await section('Competitori')).findByText('Niciun set de competitori')).toBeInTheDocument()
  })

  it('prima versiune: din propunerile Planable și SEOmonitor, cu dată în trecut; apare în tabel ca în vigoare', async () => {
    useBrand('brand-proenzi')
    renderApp({ route: URL })
    await pageReady('Configurare')
    const s = await section('Competitori')
    await userEvent.click(await within(s).findByRole('button', { name: 'Configurează competitorii' }))
    const dialog = await screen.findByRole('dialog', { name: 'Configurează competitorii' })
    const date = within(dialog).getByLabelText('Se aplică de la') as HTMLInputElement
    expect(date.value).toBe(addDays(todayBucharest(), -365))
    expect(dialog).toHaveTextContent('Prima versiune poate începe în trecut')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Propune din surse' }))
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Adaugă Digestil' }))
    // Domeniul se leagă de competitorul ales fără domeniu, nu devine un competitor nou.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Adaugă digestil.example' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Adaugă Enzimax' }))
    expect(within(dialog).getByLabelText('Numele competitorului 1')).toHaveValue('Digestil')
    expect(within(dialog).getByLabelText('Domeniul competitorului 1')).toHaveValue('digestil.example')
    expect(within(dialog).getByLabelText('Numele competitorului 2')).toHaveValue('Enzimax')
    expect(within(dialog).getByLabelText('Domeniul competitorului 2')).toHaveValue('')
    // Profilul Instagram vine cu competitorul; profilul de Facebook al aceluiași competitor se leagă de C1.
    expect(within(dialog).queryByRole('button', { name: 'Adaugă Digestil' })).toBeNull()
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Leagă Digestil România de un competitor ales' }), 'C1 · Digestil')
    const c1 = within(dialog).getByRole('list', { name: 'Profilurile Planable ale competitorului 1' })
    expect(c1).toHaveTextContent('@digestil.ro')
    expect(c1).toHaveTextContent('@digestil')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Scoate profilul @digestil de la competitorul 1' }))
    expect(within(c1).queryByText('@digestil')).toBeNull()
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Leagă Digestil România de un competitor ales' }), 'C1 · Digestil')
    // Identificatorii pentru Listening și Ads Transparency (Y-3); un ID greșit oprește trimiterea.
    await userEvent.type(within(dialog).getByLabelText('Cuvintele Listening ale competitorului 1'), 'Digestil, Digestil Forte')
    const ads = within(dialog).getByLabelText('ID-urile de advertiser Google ale competitorului 1')
    await userEvent.type(ads, 'XX1')
    expect(dialog).toHaveTextContent('nu e un ID de advertiser Google')
    expect(within(dialog).getByRole('button', { name: 'Creează versiunea' })).toBeDisabled()
    await userEvent.clear(ads)
    await userEvent.type(ads, 'ar12345678')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Creează versiunea' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const table = await within(s).findByRole('table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(1)
    expect(within(rows[0]!).getByText('v1')).toBeInTheDocument()
    expect(within(rows[0]!).getByText('În vigoare')).toBeInTheDocument()
    expect(rows[0]).toHaveTextContent('Digestil · digestil.example')
    expect(rows[0]).toHaveTextContent('Planable Listening: Digestil, Digestil Forte')
    expect(rows[0]).toHaveTextContent('Planable Competitors: @digestil.ro, @digestil')
    expect(rows[0]).toHaveTextContent('Ads Transparency: AR12345678')
    expect(rows[0]).toHaveTextContent('Enzimax')
  })

  it('versiune nouă: pornește de la versiunea în vigoare; o dată în trecut e refuzată înainte de trimitere', async () => {
    useBrand('brand-urinal')
    renderApp({ route: URL })
    await pageReady('Configurare')
    await userEvent.click(await within(await section('Competitori')).findByRole('button', { name: 'Versiune nouă' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText('Numele competitorului 1')).toHaveValue('Uronova')
    expect(within(dialog).getByLabelText('Numele competitorului 3')).toHaveValue('Vitamerin')
    const date = within(dialog).getByLabelText('Se aplică de la') as HTMLInputElement
    expect(date.value).toBe(todayBucharest())
    fireEvent.change(date, { target: { value: addDays(todayBucharest(), -1) } })
    expect(dialog).toHaveTextContent('doar prima versiune poate începe în trecut')
    expect(within(dialog).getByRole('button', { name: 'Creează versiunea' })).toBeDisabled()
    fireEvent.change(date, { target: { value: addDays(todayBucharest(), 7) } })
    await userEvent.type(within(dialog).getByLabelText('Domeniul competitorului 2'), '-greșit domeniu')
    expect(dialog).toHaveTextContent('nu arată a domeniu')
    expect(within(dialog).getByRole('button', { name: 'Creează versiunea' })).toBeDisabled()
  })

  it('propuneri fără surse: fiecare sursă spune că nu e configurată și de ce, fără liste inventate', async () => {
    useBrand('brand-minimartieni')
    renderApp({ route: URL })
    await pageReady('Configurare')
    await userEvent.click(await within(await section('Competitori')).findByRole('button', { name: 'Versiune nouă' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Propune din surse' }))
    const box = await within(dialog).findByRole('region', { name: 'Propuneri din surse' })
    await waitFor(() => expect(within(box).getAllByText('Neconfigurat.')).toHaveLength(2))
    expect(box).toHaveTextContent('workspace Planable')
    expect(box).toHaveTextContent('SEOmonitor conectat')
    expect(within(box).queryByRole('button', { name: /^Adaugă / })).toBeNull()
  })

  it('maparea SEOmonitor: tip, brand, branded/nonbranded și versiune; multi-brand și exclus explicate', async () => {
    renderApp({ route: URL })
    await pageReady('Configurare')
    const s = await section('Grupuri SEOmonitor → brand')
    const table = await within(s).findByRole('table')
    expect(within(table).getAllByRole('row').length).toBe(6)
    expect(within(table).getByText('Multi-brand')).toBeInTheDocument()
    expect(within(table).getByText('Exclus')).toBeInTheDocument()
    expect(within(table).getByText('Nu se atribuie automat', { exact: false })).toBeInTheDocument()
    expect(within(table).getAllByText('Urinal').length).toBe(2)
  })

  it('doar agency_admin: client redirecționat', async () => {
    renderApp({ route: URL, role: 'client_viewer' })
    await waitFor(() => expect(where()).toBe('/brands/brand-urinal/overview'))
  })
})

describe('Administrare → Configurare: termenii de brand (decizia BA)', () => {
  const text = (el: Element) => (el.textContent ?? '').replace(/ /g, ' ')
  const entities = (s: HTMLElement) => within(within(s).getByRole('list', { name: 'Termeni de brand pe entități' })).getAllByRole('listitem').filter((li) => li.parentElement?.getAttribute('aria-label') === 'Termeni de brand pe entități')
  const termsOf = (s: HTMLElement, name: string) => within(within(s).getByRole('list', { name: `Termenii pentru ${name}` })).getAllByRole('listitem').map((li) => text(li))
  const withTerms = (config: Partial<DataProviders['config']>) => (b: DataProviders): DataProviders => ({ ...b, config: { ...b.config, ...config } })

  it('lista: brandul întâi, apoi competitorii din set; fiecare termen își spune volumul, „fără volum” sau „neurmărit”, niciodată zero', async () => {
    useBrand('brand-urinal')
    renderApp({ route: URL, wrap: withTerms({ brandTerms: async () => ready(termsSample()) }) })
    await pageReady('Configurare')
    const s = await section('Termeni de brand')
    await within(s).findByRole('list', { name: 'Termeni de brand pe entități' })
    expect(entities(s).map((li) => text(li.firstElementChild!))).toEqual(['Brand 1ABrandul', 'Competitor 1', 'Competitor 2', 'fost competitorNu mai e în set'])
    expect(termsOf(s, 'Brand 1A')).toEqual(['neurmaritneurmărit', 'urinal1.000 pe lună'])
    expect(termsOf(s, 'Competitor 1')).toEqual(['competitor unufără volum'])
    expect(entities(s)[2]).toHaveTextContent('Niciun termen. Competitorul nu intră în cota de căutare.')
    // Un competitor scos din set nu mai primește termeni; cei rămași se pot doar șterge.
    expect(within(s).getAllByRole('textbox').map((i) => i.getAttribute('aria-label'))).toEqual(['Termen nou pentru Brand 1A', 'Termen nou pentru Competitor 1', 'Termen nou pentru Competitor 2'])
    expect(within(s).getByRole('button', { name: 'Șterge termenul fostul de la fost competitor' })).toBeInTheDocument()
    expect(s).not.toHaveTextContent(/Doar administratorul agenției și strategistul|nu sunt colectate|nu are un set de competitori/)
  })

  it('adăugare și ștergere în previzualizare: lista se recitește fără să dispară, iar termenul apare în forma comparabilă', async () => {
    useBrand('brand-urinal')
    renderApp({ route: URL })
    await pageReady('Configurare')
    const s = await section('Termeni de brand')
    await within(s).findByRole('list', { name: 'Termenii pentru Urinal' })
    expect(termsOf(s, 'Urinal').map((t) => t.replace(/\d.*$/, ''))).toEqual(['urinal', 'urinal akut'])
    const add = within(entities(s)[3]!).getByRole('button', { name: 'Adaugă' })
    expect(entities(s)[3]).toHaveTextContent('Vitamerin')
    expect(add).toBeDisabled()
    await userEvent.type(within(s).getByRole('textbox', { name: 'Termen nou pentru Vitamerin' }), '  Vitamerin FORTE ')
    await userEvent.click(add)
    await waitFor(() => expect(termsOf(s, 'Vitamerin')).toEqual(['vitamerin forteneurmărit']))
    expect(within(s).getByRole('textbox', { name: 'Termen nou pentru Vitamerin' })).toHaveValue('')
    await userEvent.click(within(s).getByRole('button', { name: 'Șterge termenul vitamerin forte de la Vitamerin' }))
    await waitFor(() => expect(within(s).queryByRole('list', { name: 'Termenii pentru Vitamerin' })).toBeNull())
    expect(within(s).queryByRole('alert')).toBeNull()
  })

  it('scrierea pleacă spre server cu brandul, entitatea și textul scris; refuzul apare lângă entitate, iar textul rămâne în câmp', async () => {
    useBrand('brand-urinal')
    const sent: unknown[] = []
    let fail = true
    renderApp({
      route: URL,
      wrap: withTerms({
        brandTerms: async () => ready(termsSample()),
        addBrandTerm: async (brand, competitor, term) => (sent.push(['add', brand.id, brand.tenant_id !== undefined, competitor, term]), fail ? failed('Termenul există deja în această listă.') : ready(null)),
        removeBrandTerm: async (brand, id) => (sent.push(['remove', brand.id, id]), ready(null)),
      }),
    })
    await pageReady('Configurare')
    const s = await section('Termeni de brand')
    const input = await within(s).findByRole('textbox', { name: 'Termen nou pentru Competitor 1' })
    await userEvent.type(input, 'Competitor Unu{Enter}')
    const alert = await within(s).findByRole('alert')
    expect(alert).toHaveTextContent('Termenul există deja în această listă.')
    expect(entities(s)[1]).toContainElement(alert)
    expect(input).toHaveValue('Competitor Unu')
    fail = false
    await userEvent.click(within(entities(s)[1]!).getByRole('button', { name: 'Adaugă' }))
    await waitFor(() => expect(input).toHaveValue(''))
    expect(within(s).queryByRole('alert')).toBeNull()
    await userEvent.click(within(s).getByRole('button', { name: 'Șterge termenul urinal de la Brand 1A' }))
    await waitFor(() => expect(sent).toHaveLength(3))
    expect(sent).toEqual([['add', 'brand-urinal', true, 'competitor 1', 'Competitor Unu'], ['add', 'brand-urinal', true, 'competitor 1', 'Competitor Unu'], ['remove', 'brand-urinal', 't2']])
  })

  it('fără drept de editare: lista se vede, fără câmpuri și fără butoane; notele spun ce lipsește', async () => {
    useBrand('brand-urinal')
    renderApp({ route: URL, wrap: withTerms({ brandTerms: async () => ready(termsSample({ can_edit: false, tracking_connected: false, has_set: false })) }) })
    await pageReady('Configurare')
    const s = await section('Termeni de brand')
    await within(s).findByRole('list', { name: 'Termenii pentru Brand 1A' })
    expect(within(s).queryByRole('textbox')).toBeNull()
    expect(within(s).queryByRole('button')).toBeNull()
    expect(s).toHaveTextContent('Doar administratorul agenției și strategistul pot schimba termenii.')
    expect(s).toHaveTextContent('Pozițiile în căutări nu sunt colectate pentru acest brand, deci niciun termen nu are încă volum.')
    expect(s).toHaveTextContent('Brandul nu are un set de competitori')
  })

  it('brand fără termeni: se spune ce nu se poate calcula fără ei; eroarea de citire are „Reîncearcă” și nu oprește restul paginii', async () => {
    useBrand('brand-proenzi')
    renderApp({ route: URL })
    await pageReady('Configurare')
    expect(await within(await section('Termeni de brand')).findByText(/Fără termenii brandului, cota de căutare și împărțirea brand și generic nu se calculează/)).toBeInTheDocument()
    cleanup()

    useBrand('brand-urinal')
    let n = 0
    renderApp({ route: URL, wrap: (b) => withTerms({ brandTerms: async (id) => (++n === 1 ? failed('Termenii nu au putut fi citiți.') : b.config.brandTerms(id)) })(b) })
    await pageReady('Configurare')
    const s = await section('Termeni de brand')
    expect(await within(s).findByText('Termenii nu au putut fi citiți.')).toBeInTheDocument()
    expect(await within(await section('Aliasuri')).findByText('Urinal Forte')).toBeInTheDocument()
    await userEvent.click(within(s).getByRole('button', { name: 'Reîncearcă' }))
    expect(await within(s).findByRole('list', { name: 'Termenii pentru Urinal' })).toBeInTheDocument()
  })
})

describe('Administrare → Configurare cu providerul real', () => {
  it('fără client (decizia AG): secțiunile nu apar; pagina le numește pe toate, cu motivul în tooltip', async () => {
    useBrand('brand-urinal')
    renderApp({ route: URL, wrap: (b) => ({ ...b, config: createSupabaseProviders().config }) })
    await pageReady('Configurare')
    const notice = await missingNotice()
    for (const name of ['Competitori', 'Termeni de brand', 'Aliasuri', 'Grupuri SEOmonitor → brand']) await waitFor(() => expect(notice).toHaveTextContent(name))
    expectNoSourceDisconnected()
  })

  it('cu client fals: aliasurile rămân neconectate (nu există tabel), restul vine din baze', async () => {
    useBrand('brand-urinal')
    const fake = fakeDataClient({
      tables: {
        competitor_sets: [{ id: 's1', brand_id: 'brand-urinal', version: 1, effective_from: '2026-01-01', note: null, created_at: '2026-01-01T00:00:00Z' }],
        competitor_set_members: [{ id: 'm1', brand_id: 'brand-urinal', competitor_set_id: 's1', name: 'Alfa', domain: null, sort_order: 0 }],
        seomonitor_group_mappings: [],
      },
    })
    renderApp({ route: URL, wrap: (b) => ({ ...b, config: createSupabaseConfig(fake.client) }) })
    await pageReady('Configurare')
    expect(await within(await section('Competitori')).findByText('Alfa')).toBeInTheDocument()
    expect(await missingWith(/Aliasurile brandului nu au încă un loc/)).toHaveTextContent('Aliasuri')
    expect(await within(await section('Grupuri SEOmonitor → brand')).findByText('Nicio mapare')).toBeInTheDocument()
    for (const c of fake.calls.filter((c) => c.table.startsWith('competitor'))) expect(c.filters.some(([col, , v]) => col === 'brand_id' && v === 'brand-urinal')).toBe(true)
  })
})
