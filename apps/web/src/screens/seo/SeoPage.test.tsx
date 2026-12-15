import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { failed, notConnected, ready, type DataProviders, type RankCounts, type RankWeek } from '../../contracts'
import { createSupabaseProviders } from '../../data/supabase/providers'
import { pageReady, renderApp, where } from '../../test/renderApp'
import { expectNoSourceDisconnected, missingNotice, missingWith } from '../../test/missing'
import { shareSample, splitSample } from '../../test/searchShare'

const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!
const ROUTE = '/brands/brand-urinal/seo'
const open = () => pageReady('Căutări și SEO')
const kwRows = () => within(within(section('Cuvinte-cheie urmărite')).getByRole('table')).getAllByRole('row').slice(1)

describe('SEO și Search: KPI din registru', () => {
  it('cardurile cu sursă, cu etichetele din registru; cel fără sursă e numit în mesajul paginii (decizia AG)', async () => {
    renderApp({ route: ROUTE })
    await open()
    const grid = screen.getByTestId('kpi-grid')
    expect(within(grid).getAllByRole('article')).toHaveLength(6)
    expect(await missingNotice()).toHaveTextContent('Vizibilitate în căutări')
    for (const n of ['Clickuri', 'Afișări', 'Rata de click', 'Poziția medie', 'Cuvinte în Top 3', 'Cuvinte în Top 10']) {
      expect(within(grid).getByRole('article', { name: n })).toBeInTheDocument()
    }
  })

  it('stările parțial, învechit și neconectat, cu definiția din registru chiar și când sursa lipsește', async () => {
    renderApp({ route: ROUTE })
    await open()
    expect(screen.getByRole('article', { name: 'Rata de click' })).toHaveAttribute('data-status', 'partial')
    expect(screen.getByRole('article', { name: 'Afișări' })).toHaveAttribute('data-status', 'stale')
    // Fără sursă: cardul nu apare; pagina îl numește, cu motivul în tooltip (decizia AG).
    expect(screen.queryByRole('article', { name: 'Vizibilitate în căutări' })).toBeNull()
    const missing = await missingWith(/Canalul „Poziții în căutări” nu are încă o colectare activă/)
    expect(missing).toHaveTextContent('Vizibilitate în căutări')
    expect(missing.getAttribute('title')).not.toMatch(/SEOmonitor/)
    expectNoSourceDisconnected()
  })

  it('CTR-ul e în procente, iar variația lui în puncte procentuale', async () => {
    renderApp({ route: ROUTE })
    await open()
    const c = screen.getByRole('article', { name: 'Rata de click' })
    expect(within(c).getByText(/^\d+(,\d)?\s%$/)).toBeInTheDocument()
    expect(within(c).getByText(/p\.p\./)).toBeInTheDocument()
  })

  it('Proenzi: CTR-ul fără numitor e „Nu se poate calcula", nu 0', async () => {
    renderApp({ route: '/brands/brand-proenzi/seo' })
    await open()
    const c = screen.getByRole('article', { name: 'Rata de click' })
    expect(within(c).getByText('Nu se poate calcula')).toBeInTheDocument()
    expect(within(c).queryByText(/^0/)).toBeNull()
  })

  it('un KPI deschide EvidenceDrawer cu pagina „SEO și Search"', async () => {
    renderApp({ route: ROUTE })
    await open()
    await userEvent.click(within(screen.getByRole('article', { name: 'Clickuri' })).getByRole('button', { name: /Deschide dovezile/ }))
    const dlg = await screen.findByRole('dialog', { name: 'Dovezi' })
    expect(dlg).toHaveTextContent('Căutări și SEO')
    expect(await within(dlg).findByText(/Cele mai recente 10 din/)).toBeInTheDocument()
  })
})

describe('SEO și Search: tabelul de keywords', () => {
  it('coloanele din spec și 8 rânduri pe pagină din 12', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Cuvinte-cheie urmărite')
    for (const h of ['Cuvânt-cheie', 'Volum', 'Rank mobil', 'Rank desktop', 'Trend mobil', 'Competitor prezent']) expect(within(s).getByRole('columnheader', { name: new RegExp(h) })).toBeInTheDocument()
    expect(kwRows()).toHaveLength(8)
    expect(within(s).getByText('1-8 din 12')).toBeInTheDocument()
  })

  it('rank absent e „Fără rank", niciodată 100', async () => {
    renderApp({ route: ROUTE })
    await open()
    await userEvent.click(within(section('Cuvinte-cheie urmărite')).getByRole('button', { name: 'Înainte' }))
    const s = section('Cuvinte-cheie urmărite')
    expect(within(s).getAllByText('Fără rank').length).toBeGreaterThan(0)
    expect(within(s).queryByText(/^100$/)).toBeNull()
    expect(within(s).queryByText('Peste 100')).toBeNull()
  })

  it('sortare după rank mobil: crescător cu „Fără rank" la sfârșit, și în sens descrescător', async () => {
    renderApp({ route: '/brands/brand-minimartieni/seo' })
    await open()
    const s = section('Cuvinte-cheie urmărite')
    const th = within(s).getByRole('columnheader', { name: /Rank mobil/ })
    await userEvent.click(within(th).getByRole('button'))
    let cells = kwRows().map((r) => within(r).getAllByRole('cell')[2]!.textContent)
    expect(cells).toEqual(['1', '1', '3', '7', '11', 'Fără rank'])
    await userEvent.click(within(th).getByRole('button'))
    cells = kwRows().map((r) => within(r).getAllByRole('cell')[2]!.textContent)
    expect(cells).toEqual(['11', '7', '3', '1', '1', 'Fără rank'])
  })

  it('competitorul prezent cu numele din set, eticheta și poziția; „Niciun competitor prezent" când lipsește', async () => {
    renderApp({ route: ROUTE })
    await open()
    const rows = kwRows()
    expect(within(rows[3]!).getByText(/Uronova/)).toBeInTheDocument() // „urinal pret": C1 pe poziția 2
    expect(within(rows[3]!).getByText(/poziția 2/)).toBeInTheDocument()
    expect(within(rows[0]!).getByText('Niciun competitor prezent')).toBeInTheDocument()
  })

  it('trendul are text pentru cititoare de ecran (poziții câștigate / pierdute) și „—" fără comparație', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Cuvinte-cheie urmărite')
    expect(within(s).getAllByText(/poziții câștigate/).length).toBeGreaterThan(0)
    expect(within(s).getAllByText(/poziții pierdute/).length).toBeGreaterThan(0)
    await userEvent.click(within(s).getByRole('button', { name: 'Înainte' }))
    expect(within(s).getAllByTitle('Fără comparație').length).toBeGreaterThan(0)
  })

  it('URL-ul partajat între branduri e marcat', async () => {
    renderApp({ route: ROUTE })
    await open()
    await userEvent.click(within(section('Cuvinte-cheie urmărite')).getByRole('button', { name: 'Înainte' }))
    expect(within(section('Cuvinte-cheie urmărite')).getByText('URL partajat')).toBeInTheDocument()
  })

  it('volumul se afișează formatat, cu data furnizorului în tooltip', async () => {
    renderApp({ route: ROUTE })
    await open()
    const cell = within(kwRows()[0]!).getAllByRole('cell')[1]!
    expect(cell).toHaveTextContent('5.400')
    expect(cell.querySelector('[title^="Volum furnizor"]')).not.toBeNull()
  })

  it('filtrul brand/nonbrand vine din URL și din meniu', async () => {
    renderApp({ route: `${ROUTE}?kw=brand` })
    await open()
    expect(within(await screen.findByRole('group', { name: 'Filtre active' })).getByText('Cuvinte-cheie: Brand')).toBeInTheDocument()
    await waitFor(() => expect(kwRows()).toHaveLength(4))
    await userEvent.click(screen.getByRole('button', { name: 'Cuvinte-cheie' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Generice' }))
    await waitFor(() => expect(where()).toBe('/brands/brand-urinal/seo?kw=nonbrand'))
    await waitFor(() => expect(kwRows()).toHaveLength(8))
    expect(within(section('Cuvinte-cheie urmărite')).queryByRole('navigation', { name: 'Paginare' })).toBeNull()
  })

  it('o valoare necunoscută a filtrului e ignorată', async () => {
    renderApp({ route: `${ROUTE}?kw=evil` })
    await open()
    expect(screen.queryByRole('group', { name: 'Filtre active' })).toBeNull()
    expect(within(section('Cuvinte-cheie urmărite')).getByText('1-8 din 12')).toBeInTheDocument()
  })

  it('niciun keyword pentru filtru: stare goală explicată', async () => {
    renderApp({ route: `${ROUTE}?kw=brand`, wrap: (b) => ({ ...b, search: { ...b.search, keywords: async () => ({ kind: 'ready', data: [] }) } }) })
    await open()
    expect(await within(section('Cuvinte-cheie urmărite')).findByText('Niciun cuvânt-cheie pentru filtrele alese.')).toBeInTheDocument()
  })
})

describe('SEO și Search: landing pages', () => {
  it('rânduri cu clicks, impressions, CTR, poziție; „Nemapat" pentru key events nevalidate, nu 0', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Pagini de destinație din căutări')
    const rows = within(within(s).getByRole('table')).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(5)
    const byUrl = (u: string) => rows.find((r) => within(r).queryByText(u) !== null)!
    expect(within(byUrl('/sfaturi/infectia-urinara')).getByText('Nemapat')).toBeInTheDocument()
    expect(within(byUrl('/produse/urinal-akut')).queryByText('Nemapat')).toBeNull()
    expect(within(byUrl('/despre-stada')).getByText('URL partajat')).toBeInTheDocument()
    expect(within(byUrl('/')).getAllByRole('cell')[3]).toHaveTextContent(/\d+(,\d)?\s%/)
  })

  it('se sortează după clickuri', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Pagini de destinație din căutări')
    const th = within(s).getByRole('columnheader', { name: /Clickuri/ })
    await userEvent.click(within(th).getByRole('button'))
    const vals = within(within(s).getByRole('table')).getAllByRole('row').slice(1).map((r) => Number(within(r).getAllByRole('cell')[1]!.textContent!.replace(/\./g, '')))
    expect(vals).toEqual([...vals].sort((a, b) => a - b))
  })
})

describe('SEO și Search: content gaps', () => {
  it('căutări cu volum formatat, competitor cu nume și poziție', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Subiecte acoperite de competitori')
    expect(within(s).getAllByRole('listitem')).toHaveLength(4)
    expect(within(s).getByText('d-manoza sau merisor').closest('li')).toHaveTextContent(/2\.400 căutări pe lună/)
    expect(within(s).getByText('d-manoza sau merisor').closest('li')).toHaveTextContent(/Cisticare.*C2.*poziția 4/)
    expect(within(s).getByText(/iar Urinal nu are pagină/)).toBeInTheDocument()
  })
})

describe('Căutări și SEO: blocurile din macheta din decembrie 2026 (decizia AM)', () => {
  const week = (start: string, end: string, c: Partial<RankCounts> | null): RankWeek => {
    if (!c) return { week_start: start, week_end: end, observed_on: null, counts: null }
    const counts = { top3: 0, top10: 0, top20: 0, beyond: 0, unranked: 0, unreadable: 0, ...c }
    return { week_start: start, week_end: end, observed_on: end, counts: { ...counts, total: counts.top3 + counts.top10 + counts.top20 + counts.beyond + counts.unranked + counts.unreadable } }
  }
  const withDistribution = (weeks: RankWeek[], device: 'desktop' | 'mobile' = 'desktop') => (b: DataProviders): DataProviders => ({ ...b, search: { ...b.search, rankDistribution: async () => ready({ device, weeks }) } })
  const THREE_WEEKS = [week('2026-11-02', '2026-11-08', { top3: 1, top10: 2, top20: 1, beyond: 1, unranked: 1 }), week('2026-11-09', '2026-11-15', null), week('2026-11-16', '2026-11-22', { top3: 2, top10: 2, unranked: 1 })]

  it('cardul „Poziția medie” vine din registru, cu cel mult o zecimală și explicația lui', async () => {
    renderApp({ route: ROUTE })
    await open()
    const c = screen.getByRole('article', { name: 'Poziția medie' })
    // Valoarea de test depinde de ziua curentă; într-o zi în care iese rotundă se afișează fără zecimală („8”, nu „8,0”: `formatMetricValue`).
    expect(within(c).getByText(/^\d+(,\d)?$/)).toBeInTheDocument()
    expect(within(c).getByText('Average position')).toBeInTheDocument()
  })

  it('graficul de clickuri: perioada aleasă și perioada anterioară, cu comutator de indicator', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Clickuri din căutări')
    const series = await within(s).findByRole('group', { name: 'Serii afișate' })
    expect(within(series).getAllByRole('button').map((b) => b.textContent)).toEqual(['Perioada aleasă', 'Perioada anterioară'])
    expect(s).toHaveTextContent(/Pe zi, față de perioada anterioară \(.+, linia punctată\)\./)
    const pick = within(s).getByRole('group', { name: 'Indicatorul din grafic' })
    expect(within(pick).getByRole('button', { name: 'Clickuri' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(within(pick).getByRole('button', { name: 'Rata de click' }))
    const ctr = section('Rata de click în căutări')
    expect(screen.queryByRole('heading', { level: 2, name: 'Clickuri din căutări' })).toBeNull()
    await userEvent.click(within(ctr).getByRole('button', { name: 'Vezi ca tabel' }))
    const cells = within(within(ctr).getByRole('table')).getAllByRole('cell').map((c) => c.textContent ?? '')
    expect(cells.some((t) => /^\d+,\d\s%$/.test(t))).toBe(true)
    expect(cells.every((t) => t === 'Fără date' || /%$/.test(t))).toBe(true)

    await userEvent.click(within(ctr).getByRole('group', { name: 'Indicatorul din grafic' }).querySelector('button:nth-child(2)')!)
    expect(section('Afișări în căutări')).toBeInTheDocument()
  })

  it('graficul de clickuri: comparația cu anul trecut își spune numele', async () => {
    renderApp({ route: `${ROUTE}?compare=year_ago` })
    await open()
    const s = section('Clickuri din căutări')
    expect(await within(s).findByRole('button', { name: 'Aceeași perioadă, anul trecut' })).toBeInTheDocument()
    expect(s).toHaveTextContent(/față de aceeași perioadă de anul trecut/)
  })

  it('graficul de clickuri: fără date în perioada de comparație nu apare a doua linie și textul nu o promite', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, metrics: { ...b.metrics, trends: async (c, k, o) => (await b.metrics.trends(c, k, o)).map((t) => ({ ...t, comparison_points: null })) } }) })
    await open()
    const s = section('Clickuri din căutări')
    const series = await within(s).findByRole('group', { name: 'Serii afișate' })
    expect(within(series).getAllByRole('button').map((b) => b.textContent)).toEqual(['Perioada aleasă'])
    expect(s).not.toHaveTextContent(/linia punctată/)
  })

  it('graficul de clickuri: fără colectare nu se desenează, iar pagina îl numește', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, metrics: { ...b.metrics, trends: async (c, k, o) => (await b.metrics.trends(c, k, o)).map((t) => (t.metric_key.startsWith('gsc_') ? { ...t, points: [], comparison_points: null, status: 'not_connected' as const } : t)) } }) })
    await open()
    expect(await missingNotice()).toHaveTextContent('Clickuri din căutări')
    expect(screen.getByRole('heading', { level: 2, name: 'Clickuri din căutări', hidden: true }).closest('section')).not.toBeVisible()
    expectNoSourceDisconnected()
  })

  it('distribuția pozițiilor: o coloană pe săptămână, legenda intervalelor și dispozitivul spus în text', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Distribuția pozițiilor')
    await within(s).findByRole('list', { name: 'Legendă' })
    expect(within(within(s).getByRole('list', { name: 'Legendă' })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Top 3', 'Pozițiile 4-10', 'Pozițiile 11-20', 'Peste 20', 'Fără poziție'])
    expect(within(s).getAllByTestId('rank-week').length).toBeGreaterThanOrEqual(4)
    expect(s).toHaveTextContent('Poziții pe desktop, la ultima colectare a fiecărei săptămâni.')
  })

  it('distribuția pozițiilor: săptămâna fără colectare e hașurată și „Fără colectare” în tabel, nu zero', async () => {
    renderApp({ route: ROUTE, wrap: withDistribution(THREE_WEEKS) })
    await open()
    const s = section('Distribuția pozițiilor')
    await within(s).findByRole('list', { name: 'Legendă' })
    const cols = within(s).getAllByTestId('rank-week')
    expect(cols).toHaveLength(3)
    expect(within(cols[1]!).getByTestId('rank-gap')).toBeInTheDocument()
    // Un interval cu zero cuvinte nu desenează segment; celelalte apar de jos în sus, în ordinea pozițiilor.
    expect([...cols[2]!.querySelectorAll('[data-bucket]')].map((e) => e.getAttribute('data-bucket'))).toEqual(['top3', 'top10', 'unranked'])
    expect(within(s).getByText('O săptămână fără colectare apare hașurată, nu ca zero.')).toBeInTheDocument()

    await userEvent.click(within(s).getByRole('button', { name: 'Vezi ca tabel' }))
    const rows = within(within(s).getByRole('table')).getAllByRole('row').slice(1)
    expect(within(rows[0]!).getAllByRole('cell').map((c) => c.textContent)).toEqual(['1', '2', '1', '1', '1', '6'])
    expect(within(rows[1]!).getAllByRole('cell').map((c) => c.textContent)).toEqual(['Fără colectare'])
    expect(within(rows[2]!).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2', '2', '0', '0', '1', '5'])
  })

  it('distribuția pozițiilor: cu tastatura, fiecare săptămână își arată numerele', async () => {
    renderApp({ route: ROUTE, wrap: withDistribution(THREE_WEEKS) })
    await open()
    const s = section('Distribuția pozițiilor')
    const plot = await within(s).findByRole('group', { name: /Folosește săgețile pentru a parcurge săptămânile/ })
    plot.focus()
    await userEvent.keyboard('{ArrowRight}')
    const tip = within(s).getByRole('tooltip')
    expect(tip).toHaveTextContent(/Top 3\s*1/)
    expect(tip).toHaveTextContent(/Cuvinte urmărite\s*6/)
    await userEvent.keyboard('{ArrowRight}')
    expect(within(s).getByRole('tooltip')).toHaveTextContent('Fără colectare în această săptămână.')
    await userEvent.keyboard('{Escape}')
    expect(within(s).queryByRole('tooltip')).toBeNull()
  })

  it('distribuția pozițiilor: pozițiile necitite apar separat doar când există; pe mobil, textul spune mobil', async () => {
    renderApp({ route: ROUTE, wrap: withDistribution([week('2026-11-02', '2026-11-08', { top3: 1, unreadable: 2 })], 'mobile') })
    await open()
    const s = section('Distribuția pozițiilor')
    expect(await within(s).findByText('Poziție necitită')).toBeInTheDocument()
    expect(s).toHaveTextContent('Poziții pe mobil')
  })

  it('distribuția pozițiilor: nicio colectare în perioadă e spusă, fără grafic gol; fără colectare activă, blocul dispare', async () => {
    renderApp({ route: ROUTE, wrap: withDistribution([week('2026-11-02', '2026-11-08', null)]) })
    await open()
    expect(await within(section('Distribuția pozițiilor')).findByText('Nicio colectare a pozițiilor în perioada aleasă.')).toBeInTheDocument()
    expect(screen.queryByTestId('rank-week')).toBeNull()
    cleanup()

    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, search: { ...b.search, rankDistribution: async () => notConnected('Pozițiile în căutări nu sunt încă colectate pentru acest brand.') } }) })
    await open()
    await waitFor(async () => expect(await missingNotice()).toHaveTextContent('Distribuția pozițiilor'))
    expect(screen.getByRole('heading', { level: 2, name: 'Distribuția pozițiilor', hidden: true }).closest('section')).not.toBeVisible()
  })

  it('distribuția pozițiilor: eroarea are „Reîncearcă” și nu oprește restul paginii', async () => {
    let n = 0
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, search: { ...b.search, rankDistribution: async (c) => (++n === 1 ? failed('Distribuția nu a putut fi citită.') : b.search.rankDistribution(c)) } }) })
    await open()
    const s = section('Distribuția pozițiilor')
    expect(await within(s).findByText('Distribuția nu a putut fi citită.')).toBeInTheDocument()
    expect(kwRows().length).toBeGreaterThan(0)
    await userEvent.click(within(s).getByRole('button', { name: 'Reîncearcă' }))
    expect(await within(s).findByRole('list', { name: 'Legendă' })).toBeInTheDocument()
  })

  it('„Ce caută oamenii”: interogările după clickuri, cu nota despre interogările neraportate; fără termeni de brand, fără coloana „Tip”', async () => {
    renderApp({ route: '/brands/brand-proenzi/seo' })
    await open()
    const s = section('Ce caută oamenii')
    const table = await within(s).findByRole('table')
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent?.replace(/[^\p{L} ]/gu, '').trim())).toEqual(['Interogare', 'Clickuri', 'Afișări', 'Rata de click', 'Poziție'])
    const clicks = within(table).getAllByRole('row').slice(1).map((r) => Number(within(r).getAllByRole('cell')[1]!.textContent!.replace(/\./g, '')))
    expect(clicks).toHaveLength(3)
    expect(clicks).toEqual([...clicks].sort((a, b) => b - a))
    expect(s).toHaveTextContent(/Primele 3 interogări după clickuri, din \d+\. Google nu raportează interogările rare/)
  })

  it('„Ce caută oamenii”: poziția lipsă e „Fără date”, zero clickuri rămâne 0; fără total mai mare, nota nu spune „primele”', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, search: { ...b.search, queries: async () => ready({ total_queries: 2, terms_configured: false, rows: [{ query: 'urinal', is_brand: null, clicks: 20, impressions: 500, ctr: 4, position: 4.8 }, { query: 'fara clickuri', is_brand: null, clicks: 0, impressions: 40, ctr: 0, position: null }] }) } }) })
    await open()
    const s = section('Ce caută oamenii')
    const rows = within(await within(s).findByRole('table')).getAllByRole('row').slice(1)
    const cellsOf = (r: HTMLElement) => within(r).getAllByRole('cell').map((c) => (c.textContent ?? '').replace(/\u00a0/g, ' '))
    expect(cellsOf(rows[0]!)).toEqual(['urinal', '20', '500', '4 %', '4,8'])
    expect(cellsOf(rows[1]!)).toEqual(['fara clickuri', '0', '40', '0 %', 'Fără date'])
    expect(s).not.toHaveTextContent(/Primele/)
    expect(s).toHaveTextContent('Google nu raportează interogările rare')
  })

  it('„Ce caută oamenii”: fără colectare, blocul dispare și pagina îl numește; perioadă fără interogări e o stare goală', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, search: { ...b.search, queries: async () => notConnected('Căutările Google nu sunt încă colectate pentru acest brand.') } }) })
    await open()
    await waitFor(async () => expect(await missingNotice()).toHaveTextContent('Ce caută oamenii'))
    cleanup()

    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, search: { ...b.search, queries: async () => ready({ total_queries: 0, terms_configured: false, rows: [] }) } }) })
    await open()
    expect(await within(section('Ce caută oamenii')).findByText('Nicio interogare cu date în perioada aleasă.')).toBeInTheDocument()
  })
})

describe('Căutări și SEO: cota de căutare și căutările de brand (decizia BA)', () => {
  const text = (el: Element) => (el.textContent ?? '').replace(/ /g, ' ')
  const withShare = (share: DataProviders['search']['shareOfSearch']) => (b: DataProviders): DataProviders => ({ ...b, search: { ...b.search, shareOfSearch: share } })
  const withSplit = (split: DataProviders['search']['brandSplit']) => (b: DataProviders): DataProviders => ({ ...b, search: { ...b.search, brandSplit: split } })

  it('cota de căutare: cota brandului, locul și barele vin de la server, în ordinea cotei; brandul e marcat', async () => {
    renderApp({ route: ROUTE, wrap: withShare(async () => ready(shareSample())) })
    await open()
    const s = section('Cota de căutare')
    expect(text(await within(s).findByTestId('sos-own'))).toBe('42,9 %')
    expect(s).toHaveTextContent('din căutările după brandurile din set. Locul 2 din 2.')
    const bars = within(within(s).getByRole('list', { name: 'Cota de căutare pe branduri' })).getAllByRole('listitem')
    expect(bars.map((b) => text(b))).toEqual(['Competitor 157,1 %2.000 de căutări pe lună', 'Brand 1A42,9 %1.500 de căutări pe lună'])
    // Lățimea barei e doar desen, raportată la cea mai mare cotă; culoarea de accent e a brandului, nu a locului întâi.
    const fills = within(s).getAllByTestId('sos-bar')
    expect(fills.map((f) => f.getAttribute('data-own'))).toEqual([null, 'true'])
    expect(fills[0]!.style.width).toBe('100%')
    expect(parseFloat(fills[1]!.style.width)).toBeCloseTo(75, 0)
    expect(s).toHaveTextContent('Indicator de direcție: arată interesul pentru brand, nu vânzările.')
    expect(s).toHaveTextContent('Suma căutărilor lunare după termenii de brand ai fiecăruia, la 21 nov. 2026.')
    expect(s).toHaveTextContent('Cota e calculată doar între brandurile cu volum de căutare.')
  })

  it('cota de căutare: competitorii fără volum sunt numiți separat, fără bară și fără zero; motivul îl vede doar agenția', async () => {
    renderApp({ route: ROUTE, wrap: withShare(async () => ready(shareSample())) })
    await open()
    const left = () => within(within(section('Cota de căutare')).getByRole('list', { name: 'Branduri fără volum de căutare' })).getAllByRole('listitem').map((li) => text(li))
    await waitFor(() => expect(left()).toEqual(['Competitor 2Termenii de brand ai competitorului nu au volum de căutare.', 'Competitor 3Competitorul nu are termeni de brand configurați.']))
    expect(within(section('Cota de căutare')).getAllByTestId('sos-bar')).toHaveLength(2)
    expect(within(section('Cota de căutare')).getByRole('link', { name: 'Editează termenii de brand' })).toHaveAttribute('href', '/admin/config#brand-terms')
    cleanup()

    renderApp({ route: ROUTE, role: 'client_viewer', wrap: withShare(async () => ready(shareSample())) })
    await open()
    await waitFor(() => expect(left()).toEqual(['Competitor 2Fără date', 'Competitor 3Fără date']))
    expect(section('Cota de căutare')).not.toHaveTextContent(/termeni de brand configurați|Editează/)
    expect(within(section('Cota de căutare')).queryByRole('link')).toBeNull()
    cleanup()

    // Strategistul vede motivul, dar nu are ecranul de configurare, deci nici linkul spre el.
    renderApp({ route: ROUTE, role: 'strategist', wrap: withShare(async () => ready(shareSample())) })
    await open()
    await waitFor(() => expect(left()[1]).toBe('Competitor 3Competitorul nu are termeni de brand configurați.'))
    expect(within(section('Cota de căutare')).queryByRole('link')).toBeNull()
  })

  it('cota de căutare: toți din set au volum → fără lista de lipsuri și fără nota despre ea', async () => {
    const full = { ...shareSample(), status: 'ok' as const, reason: null, entities: shareSample().entities.slice(0, 2) }
    renderApp({ route: ROUTE, wrap: withShare(async () => ready(full)) })
    await open()
    const s = section('Cota de căutare')
    await within(s).findByTestId('sos-own')
    expect(within(s).queryByRole('list', { name: 'Branduri fără volum de căutare' })).toBeNull()
    expect(s).not.toHaveTextContent('Cota e calculată doar între')
  })

  it('cota de căutare: când nu se poate calcula, blocul nu se desenează și pagina îl numește cu motivul (decizia AG); eroarea are „Reîncearcă”', async () => {
    renderApp({ route: ROUTE, wrap: withShare(async () => notConnected('Brandul nu are încă termeni de brand configurați.')) })
    await open()
    expect(await missingWith(/nu are încă termeni de brand configurați/)).toHaveTextContent('Cota de căutare')
    expect(screen.queryByTestId('sos-own')).toBeNull()
    expect(screen.queryByTestId('sos-bar')).toBeNull()
    // Blocul vecin rămâne pe pagină.
    expect(await within(section('Căutări de brand și căutări generice')).findByRole('list', { name: 'Clickuri pe tipuri de căutări' })).toBeInTheDocument()
    cleanup()

    let n = 0
    renderApp({ route: ROUTE, wrap: (b) => withShare(async (c) => (++n === 1 ? failed('Cota nu a putut fi citită.') : b.search.shareOfSearch(c)))(b) })
    await open()
    expect(await within(section('Cota de căutare')).findByText('Cota nu a putut fi citită.')).toBeInTheDocument()
    await userEvent.click(within(section('Cota de căutare')).getByRole('button', { name: 'Reîncearcă' }))
    expect(await within(section('Cota de căutare')).findByTestId('sos-own')).toBeInTheDocument()
  })

  it('brand și generic: trei părți cu clickuri și ponderi de la server; „Nespecificat” e parte separată', async () => {
    renderApp({ route: ROUTE, wrap: withSplit(async () => ready(splitSample())) })
    await open()
    const s = section('Căutări de brand și căutări generice')
    const rows = within(await within(s).findByRole('list', { name: 'Clickuri pe tipuri de căutări' })).getAllByRole('listitem').map((li) => text(li))
    expect(rows).toEqual(['Căutări de brand26 de clickuri65 %', 'Căutări generice7 clickuri17,5 %', 'Nespecificat7 clickuri17,5 %'])
    expect(within(s).getAllByTestId('split-arc').map((a) => a.getAttribute('data-part'))).toEqual(['brand', 'generic', 'unspecified'])
    expect(within(s).getByRole('img', { name: /65\s%\sdin clickuri vin din căutări de brand/ })).toBeInTheDocument()
    expect(s).toHaveTextContent('O interogare e de brand dacă conține unul dintre cei 3 termeni de brand.')
    expect(s).toHaveTextContent('Clickurile lor apar ca „Nespecificat” și nu se redistribuie.')
  })

  it('brand și generic: totalul necunoscut lasă „Nespecificat” pe „Fără date”, nu pe zero; o parte de 0 % nu primește arc', async () => {
    const noTotal = splitSample({ total_clicks: null, brand: { clicks: 4, queries: 2, share: 100 }, generic: { clicks: 0, queries: 1, share: 0 }, unspecified: { clicks: null, share: null } })
    renderApp({ route: ROUTE, wrap: withSplit(async () => ready({ ...noTotal, terms: 1 })) })
    await open()
    const s = section('Căutări de brand și căutări generice')
    const rows = within(await within(s).findByRole('list', { name: 'Clickuri pe tipuri de căutări' })).getAllByRole('listitem').map((li) => text(li))
    expect(rows).toEqual(['Căutări de brand4 clickuri100 %', 'Căutări generice0 clickuri0 %', 'NespecificatFără date'])
    expect(within(s).getAllByTestId('split-arc').map((a) => a.getAttribute('data-part'))).toEqual(['brand'])
    expect(s).toHaveTextContent('O interogare e de brand dacă conține termenul de brand.')
    expect(s).toHaveTextContent('Totalul de clickuri al perioadei nu este disponibil')
  })

  it('brand și generic: interogări fără niciun click sunt o stare goală; fără termeni, blocul dispare și pagina îl numește', async () => {
    const zero = splitSample({ total_clicks: 0, brand: { clicks: 0, queries: 2, share: null }, generic: { clicks: 0, queries: 1, share: null }, unspecified: { clicks: 0, share: null } })
    renderApp({ route: ROUTE, wrap: withSplit(async () => ready(zero)) })
    await open()
    expect(await within(section('Căutări de brand și căutări generice')).findByText('Niciun click pe interogările raportate')).toBeInTheDocument()
    expect(screen.queryByTestId('split-arc')).toBeNull()
    cleanup()

    renderApp({ route: ROUTE, wrap: withSplit(async () => notConnected('Brandul nu are încă termeni de brand configurați.')) })
    await open()
    await waitFor(async () => expect(await missingNotice()).toHaveTextContent('Căutări de brand și căutări generice'))
    expect(screen.queryByRole('list', { name: 'Clickuri pe tipuri de căutări' })).toBeNull()
  })

  it('previzualizare: Urinal are ambele blocuri și coloana „Tip”; Proenzi, fără termeni, nu are niciunul', async () => {
    renderApp({ route: ROUTE })
    await open()
    const share = section('Cota de căutare')
    expect(text(await within(share).findByTestId('sos-own'))).toMatch(/^\d+(,\d)? %$/)
    expect(share).toHaveTextContent('Locul 1 din 3.')
    expect(within(within(share).getByRole('list', { name: 'Branduri fără volum de căutare' })).getAllByRole('listitem').map((li) => text(li))).toEqual(['VitamerinCompetitorul nu are termeni de brand configurați.'])
    // Ponderile celor trei părți vin din aceeași împărțire: împreună fac 100 %.
    const parts = within(await within(section('Căutări de brand și căutări generice')).findByRole('list', { name: 'Clickuri pe tipuri de căutări' })).getAllByRole('listitem')
    const shares = parts.map((li) => Number(/(\d+(?:,\d+)?) %$/.exec(text(li))![1]!.replace(',', '.')))
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 0)
    const table = await within(section('Ce caută oamenii')).findByRole('table')
    expect(within(table).getByRole('columnheader', { name: /Tip/ })).toBeInTheDocument()
    const kinds = within(table).getAllByRole('row').slice(1).map((r) => [text(within(r).getAllByRole('cell')[0]!), text(within(r).getAllByRole('cell')[1]!)])
    expect(kinds.every(([q, k]) => (k === 'Brand') === /(^| )urinal/.test(q!.toLowerCase()) && (k === 'Brand' || k === 'Generic'))).toBe(true)
    expect(kinds.some(([, k]) => k === 'Brand') && kinds.some(([, k]) => k === 'Generic')).toBe(true)
    cleanup()

    renderApp({ route: '/brands/brand-proenzi/seo' })
    await open()
    expect(await missingWith(/nu are încă termeni de brand configurați/)).toHaveTextContent('Cota de căutare')
    const notice = await missingNotice()
    await waitFor(() => expect(notice).toHaveTextContent('Căutări de brand și căutări generice'))
    expect(screen.queryByTestId('sos-own')).toBeNull()
  })

  it('o singură cerere pentru fiecare bloc, pe perioada paginii', async () => {
    const seen: string[] = []
    renderApp({ route: `${ROUTE}?period=custom&from=2026-11-01&to=2026-11-21`, wrap: (b) => ({ ...b, search: { ...b.search, shareOfSearch: async (c) => (seen.push(`share ${c.brandId} ${c.period.to}`), b.search.shareOfSearch(c)), brandSplit: async (c) => (seen.push(`split ${c.brandId} ${c.period.from} ${c.period.to}`), b.search.brandSplit(c)) } }) })
    await open()
    await within(section('Cota de căutare')).findByTestId('sos-own')
    await new Promise((r) => setTimeout(r, 200))
    expect(seen.sort()).toEqual(['share brand-urinal 2026-11-21', 'split brand-urinal 2026-11-01 2026-11-21'])
  })
})

describe('SEO și Search: izolarea secțiunilor și providerul real', () => {
  it('keywords căzute: mesaj cu „Reîncearcă", iar landing pages și content gaps se încarcă', async () => {
    let n = 0
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, search: { ...b.search, keywords: async (c, f) => (++n === 1 ? failed('Furnizor indisponibil.') : b.search.keywords(c, f)) } }) })
    await screen.findByRole('heading', { level: 1, name: 'Căutări și SEO' })
    expect(await screen.findByText('Furnizor indisponibil.')).toBeInTheDocument()
    expect(within(await screen.findByRole('heading', { level: 2, name: 'Subiecte acoperite de competitori' }).then((h) => h.closest('section')!)).getAllByRole('listitem').length).toBeGreaterThan(0)
    await userEvent.click(within(section('Cuvinte-cheie urmărite')).getByRole('button', { name: 'Reîncearcă' }))
    expect(await within(section('Cuvinte-cheie urmărite')).findByRole('table')).toBeInTheDocument()
  })

  it('cu providerul real (neconectat), listele explică lipsa sursei', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, search: createSupabaseProviders().search }) })
    await open()
    expect(await missingWith('Datele din căutări nu sunt încă disponibile pentru acest brand.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('un brand nepermis nu declanșează nicio cerere de search', async () => {
    const { providers } = renderApp({ route: '/brands/brand-strain/seo' })
    const spy = vi.spyOn(providers.search, 'keywords')
    expect(await screen.findByRole('heading', { name: 'Spațiu de brand indisponibil' })).toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()
  })

  it('o singură cerere pe secțiune (filtrul „keywords" nu reia restul)', async () => {
    const calls = { kw: 0, pages: 0, gaps: 0 }
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, search: { ...b.search, keywords: async (c, f) => (calls.kw++, b.search.keywords(c, f)), landingPages: async (c) => (calls.pages++, b.search.landingPages(c)), contentGaps: async (c) => (calls.gaps++, b.search.contentGaps(c)) } }) })
    await open()
    await new Promise((r) => setTimeout(r, 300))
    expect(calls).toEqual({ kw: 1, pages: 1, gaps: 1 })
  })

  it('rolul client vede aceleași date de search (nu există diferențe pe rol aici)', async () => {
    renderApp({ route: ROUTE, role: 'client_viewer' })
    await open()
    expect(kwRows()).toHaveLength(8)
  })
})
