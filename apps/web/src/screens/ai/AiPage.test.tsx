import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { failed, ready, type AiCited, type DataProviders } from '../../contracts'
import { createSupabaseProviders } from '../../data/supabase/providers'
import { citedLong, citedSample } from '../../test/aiCited'
import { pageReady, renderApp, where } from '../../test/renderApp'
import { missingWith } from '../../test/missing'

const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!
const ROUTE = '/brands/brand-urinal/ai'
const open = () => pageReady('Vizibilitate în AI')
/** Spațiul fix dinaintea unității („40\u00a0%”) devine spațiu simplu, ca așteptările să se poată citi. */
const plain = (v: string | null | undefined) => (v ?? '').replace(/\u00a0/g, ' ')

describe('AI Visibility: structura din spec cap. 13', () => {
  it('are KPI-urile, engine-urile, trendurile, matricea, sursele citate și Answer Explorer', async () => {
    renderApp({ route: ROUTE })
    await open()
    expect(within(screen.getByTestId('kpi-grid')).getAllByRole('article')).toHaveLength(6)
    for (const h of ['Rata de mențiune pe platformă', 'Tendințe pe platformă', 'Cine este citat în răspunsuri', 'Subiecte și competitori', 'Surse citate', 'Answer Explorer']) {
      expect(screen.getByRole('heading', { level: 2, name: h })).toBeInTheDocument()
    }
  })

  it('KPI „Rata de mențiune în AI": din registru (definiție provizorie), cu eticheta tehnică, valoare și explicația cu formula în tooltip', async () => {
    renderApp({ route: ROUTE })
    await open()
    const c = screen.getByRole('article', { name: 'Rata de mențiune în AI' })
    expect(c).not.toHaveAttribute('data-status', 'not_connected')
    expect(c).toHaveTextContent('Definiție provizorie')
    expect(within(c).getByText('AI Mention Rate')).toBeInTheDocument()
    await userEvent.click(within(c).getByRole('button', { name: 'Ce înseamnă indicatorul' }))
    const tip = within(c).getByRole('tooltip')
    expect(tip).toHaveTextContent('În câte răspunsuri valide, din setul de întrebări urmărit, apare brandul.')
    expect(tip).toHaveTextContent('Google AI Overviews se raportează separat')
  })

  it.each(['Rata de recomandare în AI', 'Citarea site-ului propriu', 'Răspunsuri AI valide', 'AI Overviews: rata de mențiune'])('KPI „%s": not_connected, fără cifră și fără definiție inventată', async (name) => {
    renderApp({ route: ROUTE })
    await open()
    const c = screen.getByRole('article', { name })
    expect(c).toHaveAttribute('data-status', 'not_connected')
    expect(within(c).getByText('Indicator nedefinit')).toBeInTheDocument()
    expect(within(c).queryByText(/^\d/)).toBeNull()
    await userEvent.click(within(c).getByRole('button', { name: 'Ce înseamnă indicatorul' }))
    expect(within(c).getByRole('tooltip')).toHaveTextContent('Definiția acestui indicator nu este încă în registrul de metrici.')
  })

  it('titlul și subtitlul din design', async () => {
    renderApp({ route: ROUTE })
    await open()
    expect(screen.getByText(/Cum apare brandul în răspunsurile asistenților AI/)).toBeInTheDocument()
  })
})

describe('AI Visibility: engine-uri', () => {
  it('patru carduri, cu rata, valide/total și acoperire; Gemini e parțial (răspuns cu eroare)', async () => {
    renderApp({ route: ROUTE })
    await open()
    const cards = within(section('Rata de mențiune pe platformă')).getAllByRole('button')
    expect(cards.map((c) => c.textContent)).toEqual([expect.stringContaining('ChatGPT'), expect.stringContaining('Gemini'), expect.stringContaining('Perplexity'), expect.stringContaining('AI Overviews')])
    for (const c of cards) expect(c).toHaveTextContent(/\d+(,\d)?\s%/)
    expect(within(cards[1]!).getByText('Parțial', { exact: false })).toBeInTheDocument()
    expect(cards[1]).toHaveTextContent(/Valide\s*\d+ \/ 10/)
    expect(within(cards[0]!).getByText('Complet')).toBeInTheDocument()
  })

  it('apăsarea unui engine îl pune în URL și filtrează restul paginii; a doua apăsare îl scoate', async () => {
    renderApp({ route: ROUTE })
    await open()
    await userEvent.click(within(section('Rata de mențiune pe platformă')).getByRole('button', { name: /Perplexity/ }))
    await waitFor(() => expect(where()).toBe('/brands/brand-urinal/ai?engine=perplexity'))
    await waitFor(() => expect(within(section('Rata de mențiune pe platformă')).getByRole('button', { name: /Perplexity/ })).toHaveAttribute('aria-pressed', 'true'))
    await waitFor(() => {
      const items = within(section('Answer Explorer')).getAllByRole('listitem')
      for (const i of items) expect(i).toHaveTextContent('Perplexity')
    })
    expect(within(await screen.findByRole('group', { name: 'Filtre active' })).getByText('Platformă: Perplexity')).toBeInTheDocument()
    await userEvent.click(within(section('Rata de mențiune pe platformă')).getByRole('button', { name: /Perplexity/ }))
    await waitFor(() => expect(where()).toBe('/brands/brand-urinal/ai'))
  })

  it('un engine necunoscut din URL e ignorat', async () => {
    renderApp({ route: `${ROUTE}?engine=bing` })
    await open()
    expect(screen.queryByRole('group', { name: 'Filtre active' })).toBeNull()
    expect(within(section('Answer Explorer')).getByText(/1-8 din 40/)).toBeInTheDocument()
  })
})

describe('AI Visibility: filtrul „grup" (dinamic, pe brand)', () => {
  it('apare după încărcarea grupurilor și scrie în URL', async () => {
    renderApp({ route: ROUTE })
    await open()
    await userEvent.click(await screen.findByRole('button', { name: 'Grup' }))
    expect(screen.getAllByRole('menuitemradio').map((o) => o.textContent)).toEqual([
      expect.stringContaining('Toate grupurile'), expect.stringContaining('Prevenție ITU'), expect.stringContaining('Cistită acută'),
      expect.stringContaining('Merișor și D-manoză'), expect.stringContaining('ITU în sarcină'), expect.stringContaining('După antibiotic'),
    ])
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Cistită acută' }))
    await waitFor(() => expect(where()).toBe('/brands/brand-urinal/ai?group=Cistit%C4%83+acut%C4%83'))
    await waitFor(() => expect(within(section('Subiecte și competitori')).getAllByRole('row')).toHaveLength(2)) // antet + un subiect
  })

  it('un grup din URL valid se aplică; unul nevalid e ignorat', async () => {
    renderApp({ route: `${ROUTE}?group=${encodeURIComponent('Cistită acută')}` })
    await open()
    expect(await screen.findByText('Grup: Cistită acută')).toBeInTheDocument()
    await waitFor(() => expect(within(section('Answer Explorer')).getByText(/1-8 din 8/)).toBeInTheDocument())
  })

  it('un grup inexistent nu are efect', async () => {
    renderApp({ route: `${ROUTE}?group=${encodeURIComponent("'; DROP TABLE")}` })
    await open()
    expect(screen.queryByRole('group', { name: 'Filtre active' })).toBeNull()
    expect(within(section('Answer Explorer')).getByText(/1-8 din 40/)).toBeInTheDocument()
  })

  it('cu AI neconectat (provider real) filtrul „grup" nu apare, dar „Platformă" da', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, ai: createSupabaseProviders().ai }) })
    await open()
    expect(screen.getByRole('button', { name: 'Platformă' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Grup' })).toBeNull()
  })
})

describe('AI Visibility: o singură încărcare pe secțiune', () => {
  it('încărcarea opțiunilor filtrului „grup" nu reia cererile secțiunilor (regresie: ctx.filters își schimba forma)', async () => {
    const calls = { engines: 0, matrix: 0, answers: 0 }
    renderApp({
      route: ROUTE,
      wrap: (b) => ({
        ...b,
        ai: {
          ...b.ai,
          engines: async (c, f) => (calls.engines++, b.ai.engines(c, f)),
          topicMatrix: async (c, f) => (calls.matrix++, b.ai.topicMatrix(c, f)),
          answers: async (c, f, p) => (calls.answers++, b.ai.answers(c, f, p)),
        },
      }),
    })
    await open()
    await screen.findByRole('button', { name: 'Grup' })
    await new Promise((r) => setTimeout(r, 300))
    expect(calls).toEqual({ engines: 1, matrix: 1, answers: 1 })
  })
})

describe('AI Visibility: matricea topic × competitor', () => {
  it('coloane brand + competitori, subiecte cu n și acoperire vizibile (nu doar în tooltip)', async () => {
    renderApp({ route: ROUTE })
    await open()
    const table = await within(section('Subiecte și competitori')).findByRole('table')
    for (const n of ['Urinal', 'Uronova', 'Cisticare', 'Vitamerin']) expect(within(table).getByRole('columnheader', { name: new RegExp(n) })).toBeInTheDocument()
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(5)
    expect(within(rows[0]!).getByRole('rowheader')).toHaveTextContent(/Prevenție ITU\s*n = \d+/)
    expect(within(rows[1]!).getByText('Parțial', { exact: false })).toBeInTheDocument() // Cistită acută: un răspuns refuzat
  })

  it('celulele au valoarea scrisă și detaliul numărătorului pentru cititoare de ecran și tooltip', async () => {
    renderApp({ route: ROUTE })
    await open()
    const table = await within(section('Subiecte și competitori')).findByRole('table')
    const cell = within(table).getAllByRole('cell')[0]!
    expect(cell).toHaveTextContent(/\d+(,\d)?\s%/)
    expect(cell.getAttribute('title')).toMatch(/Urinal, Prevenție ITU: \d+ din \d+ răspunsuri valide/)
    expect(cell).toHaveTextContent(/răspunsuri valide/) // sr-only
  })

  it('rata se reproduce din ce se vede: numărătorul și numitorul din tooltip dau valoarea din celulă', async () => {
    renderApp({ route: ROUTE })
    await open()
    const table = await within(section('Subiecte și competitori')).findByRole('table')
    for (const cell of within(table).getAllByRole('cell')) {
      const m = /: (\d+) din (\d+) răspunsuri valide/.exec(cell.getAttribute('title') ?? '')
      const shown = /([\d,]+)\s%/.exec(cell.textContent ?? '')
      if (m && shown) expect(Number(shown[1]!.replace(',', '.'))).toBeCloseTo((100 * Number(m[1])) / Number(m[2]), 1)
    }
  })
})

describe('AI Visibility: surse citate', () => {
  const withCited = (c: AiCited) => (b: DataProviders): DataProviders => ({ ...b, ai: { ...b.ai, citedSources: async () => ready(c) } })
  const tableRows = () => within(within(section('Surse citate')).getByRole('table', { name: 'Surse citate' })).getAllByRole('row').slice(1)

  it('tabelul din machetă: Domeniu, Tip, Răspunsuri, Pondere, Variație, în ordinea serverului', async () => {
    renderApp({ route: ROUTE, wrap: withCited(citedSample()) })
    await open()
    const s = section('Surse citate')
    expect(within(s).getAllByRole('columnheader').map((h) => h.textContent?.replace(/[↕↑↓]/g, '').trim())).toEqual(['Domeniu', 'Tip', 'Răspunsuri', 'Pondere', 'Variație'])
    const cells = tableRows().map((r) => within(r).getAllByRole('cell').map((c) => plain(c.textContent)))
    expect(cells[0]).toEqual(['emag.test', 'Retailer', '3', '33,3 %', '−6,7 p.p.'])
    expect(cells.map((c) => [c[0], c[1]])).toEqual([
      ['emag.test', 'Retailer'],
      ['1a.test', 'Site propriu'],
      ['blog.competitor1.test', 'Competitor'],
      ['competitor1.test', 'Competitor'],
      ['forum.test', 'Forum'],
      ['necunoscut.test', 'Neclasificat'],
      ['presa.test', 'Publicație'],
    ])
    // „Terță parte” a dispărut: fiecare domeniu are tipul lui sau e neclasificat.
    expect(within(s).queryByText(/Terță parte|Owned/)).toBeNull()
    expect(s).toHaveTextContent('Ponderea e din 9 răspunsuri valide; un răspuns poate cita mai multe domenii.')
    expect(s).toHaveTextContent('Variația e diferența de pondere față de 8 oct. 2026 - 4 nov. 2026, în puncte procentuale.')
  })

  it('ponderea e a serverului (bara are lățimea ei); zero variație, variație lipsă și domeniu neclasificat sunt lucruri diferite', async () => {
    const c = citedSample()
    c.sources[5] = { ...c.sources[5]!, delta_pp: null }
    renderApp({ route: ROUTE, wrap: withCited({ ...c, comparison: { ...c.comparison, valid_answers: 0 } }) })
    await open()
    const cell = (domain: string, i: number) => within(tableRows().find((r) => r.textContent?.includes(domain))!).getAllByRole('cell')[i]!
    expect((within(cell('emag.test', 3)).getByTestId('share-bar') as HTMLElement).style.width).toBe('33.33%')
    expect(plain(cell('blog.competitor1.test', 4).textContent)).toBe('0 p.p.')
    expect(cell('necunoscut.test', 4)).toHaveTextContent('Fără comparație')
    expect(cell('necunoscut.test', 1)).toHaveTextContent('Neclasificat')
    expect(cell('necunoscut.test', 1)).not.toHaveTextContent('Altele')
    expect(section('Surse citate')).toHaveTextContent('Perioada de comparație nu are răspunsuri valide, deci variația lipsește.')
  })

  it('tipul spune de unde vine: automat din sursă, din setul de competitori sau de la agenție', async () => {
    renderApp({ route: ROUTE, wrap: withCited(citedSample()) })
    await open()
    const tip = (domain: string) => within(tableRows().find((r) => r.textContent?.includes(domain))!).getAllByRole('cell')[1]!.querySelector('[title]')?.getAttribute('title')
    expect(tip('1a.test')).toMatch(/^Recunoscut automat: sursa/)
    expect(tip('competitor1.test')).toMatch(/^Recunoscut automat: domeniul unui competitor/)
    expect(tip('emag.test')).toBe('Clasificat de echipa agenției.')
    expect(tip('necunoscut.test')).toBe('Echipa agenției nu a clasificat încă acest domeniu.')
  })

  it('o listă lungă se paginează pe loc: 10 domenii pe pagină, „a-b din n”, fără o nouă cerere', async () => {
    const cited = vi.fn(async () => ready(citedLong(25)))
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, ai: { ...b.ai, citedSources: cited } }) })
    await open()
    const s = section('Surse citate')
    expect(tableRows()).toHaveLength(10)
    expect(within(s).getByText('1-10 din 25')).toBeInTheDocument()
    expect(within(s).getByText('sursa-01.test')).toBeInTheDocument()
    const calls = cited.mock.calls.length
    await userEvent.click(within(s).getByRole('button', { name: 'Înainte' }))
    expect(within(s).getByText('11-20 din 25')).toBeInTheDocument()
    expect(within(s).getByText('sursa-11.test')).toBeInTheDocument()
    expect(within(s).queryByText('sursa-01.test')).toBeNull()
    await userEvent.click(within(s).getByRole('button', { name: 'Înainte' }))
    expect(tableRows()).toHaveLength(5)
    expect(within(s).getByRole('button', { name: 'Înainte' })).toBeDisabled()
    expect(cited.mock.calls.length).toBe(calls)
  })

  it('previzualizarea: răspunsuri descrescătoare, fiecare rând cu tipul lui', async () => {
    renderApp({ route: ROUTE })
    await open()
    const rows = tableRows()
    expect(rows.length).toBeGreaterThan(3)
    const counts = rows.map((r) => Number(within(r).getAllByRole('cell')[2]!.textContent))
    expect(counts).toEqual([...counts].sort((a, b) => b - a))
    for (const r of rows) expect(within(r).getAllByRole('cell')[1]!.textContent).toMatch(/^(Retailer|Publicație|Forum|Competitor|Site propriu|Altele|Neclasificat)$/)
  })
})

describe('AI Visibility: cine este citat în răspunsuri (decizia AZ)', () => {
  const withCited = (c: AiCited) => (b: DataProviders): DataProviders => ({ ...b, ai: { ...b.ai, citedSources: async () => ready(c) } })

  it('inelul: un arc pe tip cu citări, în ordinea legendei, cu ponderile serverului; numărul de domenii în mijloc', async () => {
    renderApp({ route: ROUTE, role: 'client_viewer', wrap: withCited(citedSample()) })
    await open()
    const s = section('Cine este citat în răspunsuri')
    expect(s).toHaveTextContent('Tipurile de surse pe care se sprijină răspunsurile AI din categorie.')
    expect(within(s).getByRole('img', { name: '7 domenii citate, pe tipuri de surse' })).toBeInTheDocument()
    // „Altele” are zero citări: nu ocupă loc în inel și nici în legendă.
    expect(within(s).getAllByTestId('type-arc').map((a) => a.getAttribute('data-type'))).toEqual(['retailer', 'publication', 'forum', 'competitor', 'own', 'unclassified'])
    const legend = within(within(s).getByRole('list', { name: 'Citări pe tipuri de surse' })).getAllByRole('listitem')
    expect(legend.map((l) => plain(l.textContent))).toEqual(['Retaileri40 %', 'Publicații și presă10 %', 'Forumuri și comunități10 %', 'Site-uri ale competitorilor20 %', 'Site-ul propriu10 %', 'Neclasificate încă10 %'])
    expect(legend[0]).toHaveAttribute('title', '4 citări, din 1 domeniu')
    expect(s).toHaveTextContent('Ponderea din 10 de citări în răspunsurile valide ale perioadei. Un domeniu nu are încă un tip.')
  })

  it('arcele au lungimea ponderii: 40 % din citări ocupă 40 % din cerc (minus golul dintre segmente)', async () => {
    renderApp({ route: ROUTE, wrap: withCited(citedSample()) })
    await open()
    const arcs = within(section('Cine este citat în răspunsuri')).getAllByTestId('type-arc')
    const circumference = 2 * Math.PI * 42
    const drawn = (a: HTMLElement) => Number(a.getAttribute('stroke-dasharray')!.split(' ')[0])
    expect(drawn(arcs[0]!)).toBeCloseTo(0.4 * circumference - 1.6, 3)
    expect(drawn(arcs[1]!)).toBeCloseTo(0.1 * circumference - 1.6, 3)
    // Fiecare arc pornește unde s-a terminat cel dinainte.
    expect(Number(arcs[1]!.getAttribute('stroke-dashoffset'))).toBeCloseTo(-0.4 * circumference, 3)
  })

  it('drumul spre clasificare apare doar pentru cine poate clasifica', async () => {
    for (const [role, shown] of [['agency_admin', true], ['strategist', true], ['account', false], ['client_viewer', false]] as const) {
      renderApp({ route: ROUTE, role, wrap: withCited(citedSample()) })
      await open()
      const link = within(section('Cine este citat în răspunsuri')).queryByRole('link', { name: 'Clasifică domeniile' })
      if (shown) expect(link, role).toHaveAttribute('href', '/brands/brand-urinal/domains')
      else expect(link, role).toBeNull()
      cleanup()
    }
  })

  it('fără nicio citare, blocul spune asta; nu desenează un inel gol', async () => {
    const c = citedSample()
    renderApp({ route: ROUTE, wrap: withCited({ ...c, domains_total: 0, citations_total: 0, sources: [], types: c.types.map((t) => ({ ...t, domains: 0, citations: 0, share: null })) }) })
    await open()
    const s = section('Cine este citat în răspunsuri')
    expect(s).toHaveTextContent('Răspunsurile valide din filtrele alese nu citează surse.')
    expect(within(s).queryByRole('img')).toBeNull()
    expect(within(section('Surse citate')).queryByRole('table')).toBeNull()
  })

  it('cu toate domeniile clasificate, nu rămâne nicio mențiune despre neclasificate', async () => {
    const c = citedSample()
    const types = c.types.map((t) => (t.type === 'unclassified' ? { ...t, domains: 0, citations: 0, share: 0 } : t.type === 'other' ? { ...t, domains: 1, citations: 1, share: 10 } : t))
    renderApp({ route: ROUTE, wrap: withCited({ ...c, types }) })
    await open()
    const s = section('Cine este citat în răspunsuri')
    expect(s).not.toHaveTextContent(/Neclasificate|nu are încă un tip/)
    expect(within(s).queryByRole('link', { name: 'Clasifică domeniile' })).toBeNull()
    expect(within(s).getAllByTestId('type-arc').map((a) => a.getAttribute('data-type'))).toContain('other')
  })
})

describe('AI Visibility: izolarea secțiunilor și providerul real', () => {
  it('matricea căzută: mesaj cu „Reîncearcă", iar restul secțiunilor se încarcă', async () => {
    let n = 0
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, ai: { ...b.ai, topicMatrix: async (c, f) => (++n === 1 ? failed('Matrice indisponibilă.') : b.ai.topicMatrix(c, f)) } }) })
    await screen.findByRole('heading', { level: 1, name: 'Vizibilitate în AI' })
    expect(await screen.findByText('Matrice indisponibilă.')).toBeInTheDocument()
    expect(within(section('Answer Explorer')).getAllByRole('listitem').length).toBeGreaterThan(0)
    expect(within(section('Surse citate')).getAllByRole('row').length).toBeGreaterThan(1)
    expect(within(section('Cine este citat în răspunsuri')).getAllByTestId('type-arc').length).toBeGreaterThan(0)
    await userEvent.click(within(section('Subiecte și competitori')).getByRole('button', { name: 'Reîncearcă' }))
    expect(await within(section('Subiecte și competitori')).findByRole('table')).toBeInTheDocument()
  })

  it('cu providerul real (neconectat), fiecare secțiune explică lipsa sursei, fără date inventate', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, ai: createSupabaseProviders().ai }) })
    await open()
    expect(await missingWith('Datele pentru Vizibilitate în AI nu sunt încă disponibile pentru acest brand.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText(/supabase|stack/i)).toBeNull()
  })

  it('un brand nepermis nu declanșează nicio cerere AI', async () => {
    const { providers } = renderApp({ route: '/brands/brand-strain/ai' })
    const spies = [vi.spyOn(providers.ai, 'engines'), vi.spyOn(providers.ai, 'answers'), vi.spyOn(providers.ai, 'topicMatrix')]
    expect(await screen.findByRole('heading', { name: 'Spațiu de brand indisponibil' })).toBeInTheDocument()
    for (const s of spies) expect(s).not.toHaveBeenCalled()
  })

  it('un provider care ar întoarce date pentru alt brand nu poate fi cerut cu id-ul altui brand din URL', async () => {
    const { providers } = renderApp({ route: ROUTE })
    const spy = vi.spyOn(providers.ai, 'answers')
    await open()
    for (const call of spy.mock.calls) expect(call[0].brandId).toBe('brand-urinal')
    expect(spy).toHaveBeenCalled()
  })
})

export type { DataProviders }
