import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { failed, notConnected, ready, type AiCrawler, type AiCrawlerAccess, type IndexStatus, type ProviderResult } from '../../contracts'
import { pageReady, renderApp } from '../../test/renderApp'
import { missingNotice, missingWith } from '../../test/missing'

const ROUTE = '/brands/brand-urinal/indexing'
const open = () => pageReady('Indexare și crawling')
const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!

const STATUS: IndexStatus = {
  inspected_on: '2026-11-10',
  summary: { total: 3, indexed: 1, not_indexed: 1, unknown: 1, canonical_mismatch: 1 },
  crawl: { within_7: 1, within_14: 0, within_30: 0, older: 0, unknown: 2, recent: 1 },
  urls: [
    { url: 'https://urinal.example/a', priority: true, state: 'indexed', verdict: 'PASS', coverage_state: 'Trimisă și indexată', indexing_state: 'INDEXING_ALLOWED', robots_txt_state: 'ALLOWED', page_fetch_state: 'SUCCESSFUL', crawled_as: 'MOBILE', last_crawl_time: '2026-11-08T04:00:00+00:00', crawl_age_days: 2, crawl_bucket: 'within_7', google_canonical: 'https://urinal.example/a-canonic', user_canonical: 'https://urinal.example/a', canonical_matches: false, rich_checked: true, rich_verdict: 'PASS', rich_valid: true, rich_types: ['Breadcrumbs', 'Organization'], inspected_on: '2026-11-10' },
    { url: 'https://urinal.example/b', priority: false, state: 'not_indexed', verdict: 'NEUTRAL', coverage_state: 'Accesată cu crawlere, momentan neindexată', indexing_state: null, robots_txt_state: null, page_fetch_state: null, crawled_as: null, last_crawl_time: null, crawl_age_days: null, crawl_bucket: 'unknown', google_canonical: null, user_canonical: null, canonical_matches: null, rich_checked: true, rich_verdict: 'FAIL', rich_valid: false, rich_types: ['FAQ'], inspected_on: '2026-11-10' },
    { url: 'javascript:alert(1)', priority: false, state: 'unknown', verdict: null, coverage_state: null, indexing_state: null, robots_txt_state: null, page_fetch_state: null, crawled_as: null, last_crawl_time: null, crawl_age_days: null, crawl_bucket: 'unknown', google_canonical: null, user_canonical: null, canonical_matches: null, rich_checked: false, rich_verdict: null, rich_valid: null, rich_types: [], inspected_on: '2026-11-10' },
  ],
  structured_data: { checked: 2, detected: 2, valid: 1, types: [{ type: 'Breadcrumbs', urls: 1 }, { type: 'FAQ', urls: 1 }, { type: 'Organization', urls: 1 }] },
  sitemaps: {
    checked_on: '2026-11-10',
    items: [
      { path: 'https://urinal.example/sitemap.xml', is_index: true, type: 'sitemap', state: 'ok', last_submitted: '2026-10-01T08:00:00+00:00', last_downloaded: '2026-11-09T04:10:00+00:00', errors: 0, warnings: 0, urls_submitted: 120 },
      { path: 'https://urinal.example/blog.xml', is_index: false, type: 'sitemap', state: 'errors', last_submitted: null, last_downloaded: '2026-11-05T04:10:00+00:00', errors: 2, warnings: 5, urls_submitted: 40 },
      { path: 'https://urinal.example/nou.xml', is_index: null, type: null, state: 'pending', last_submitted: null, last_downloaded: null, errors: null, warnings: null, urls_submitted: null },
    ],
  },
  priority_urls: [{ id: 'p1', url: 'https://urinal.example/a', inspected: true }, { id: 'p2', url: 'https://urinal.example/nou', inspected: false }],
}
const NO_CHECKS: Pick<IndexStatus, 'structured_data' | 'sitemaps'> = { structured_data: { checked: 0, detected: 0, valid: 0, types: [] }, sitemaps: { checked_on: null, items: [] } }
const withStatus = (s: IndexStatus) => (b: Parameters<NonNullable<Parameters<typeof renderApp>[0]['wrap']>>[0]) => ({ ...b, search: { ...b.search, indexStatus: async () => ready(s) } })

describe('Indexare', () => {
  it('e în meniu sub SEO și nu are bară de perioadă (arată ultima stare, nu o perioadă)', async () => {
    renderApp({ route: ROUTE })
    await open()
    const nav = screen.getByRole('navigation', { name: 'Module' })
    expect(within(nav).getByRole('link', { name: 'Indexare și crawling' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('region', { name: 'Filtre' })).toBeNull()
  })

  it('rezumatul: cinci carduri cu ziua inspecției; numerele sunt ale listei inspectate', async () => {
    renderApp({ route: ROUTE, wrap: withStatus(STATUS) })
    await open()
    const s = section('Rezumatul inspecției')
    expect(s.textContent).toMatch(/După inspecția din 10 nov\. 2026/)
    expect(s.textContent).toMatch(/nu din tot site-ul/)
    const tile = (label: string) => within(s).getByText(label).parentElement!
    expect(within(s).getAllByRole('term').map((t) => t.textContent)).toEqual(['URL-uri inspectate', 'În index', 'În afara indexului', 'Canonical diferit', 'Accesate recent'])
    expect(tile('URL-uri inspectate')).toHaveTextContent('3')
    expect(tile('În index')).toHaveTextContent('1')
    expect(tile('În afara indexului')).toHaveTextContent('1')
    expect(tile('Canonical diferit')).toHaveTextContent('1')
    // „Accesate recent” e numărul trimis de server (`crawl.recent`), nu o numărare făcută în pagină.
    expect(tile('Accesate recent')).toHaveTextContent('Accesate recent1Accesate de Google în cele 14 zile dinaintea inspecției.')
  })

  it('„Starea indexării”: cele trei stări cu nume și număr; o stare cu zero pagini rămâne în listă, fără segment în bară', async () => {
    renderApp({ route: ROUTE, wrap: withStatus({ ...STATUS, summary: { total: 4, indexed: 3, not_indexed: 0, unknown: 1, canonical_mismatch: 0 } }) })
    await open()
    const s = section('Starea indexării')
    expect(s).toHaveTextContent('După inspecția din 10 nov. 2026.')
    const rows = within(within(s).getByRole('list', { name: 'Starea indexării, pe stări' })).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual(['În indexGoogle le poate arăta în rezultate.3', 'În afara indexuluiExcluse sau cu erori de indexare.0', 'Stare necunoscutăGoogle nu a dat un verdict la inspecție.1'])
    const parts = within(s).getAllByTestId('state-part')
    expect(parts.map((p) => [p.getAttribute('data-state'), p.style.flexGrow])).toEqual([['indexed', '3'], ['unknown', '1']])
  })

  it('„Prospețimea accesării”: patru intervale numărate de server; paginile fără dată de accesare se spun separat', async () => {
    renderApp({ route: ROUTE, wrap: withStatus({ ...STATUS, crawl: { within_7: 4, within_14: 2, within_30: 0, older: 1, unknown: 2, recent: 6 } }) })
    await open()
    const s = section('Prospețimea accesării')
    expect(s).toHaveTextContent('De când nu a mai trecut Googlebot pe fiecare pagină, la data inspecției ei.')
    const bars = within(s).getAllByTestId('crawl-bar')
    expect(bars.map((b) => b.textContent)).toEqual(['În ultimele 7 zile4', 'Între 8 și 14 zile2', 'Între 15 și 30 de zile0', 'Peste 30 de zile1'])
    const width = (li: HTMLElement) => (li.querySelector('span[aria-hidden] > span') as HTMLElement | null)?.style.width ?? null
    expect(bars.map(width)).toEqual(['100%', '50%', null, '25%'])
    expect(s).toHaveTextContent('2 pagini nu au o dată de accesare raportată de Google.')
    expect(s).toHaveTextContent('Paginile neaccesate de peste 30 de zile merită verificate: linkuri interne, sitemap, viteză.')
    expect(within(s).queryByText(/necunoscut/i)).toBeNull()
  })

  it('„Prospețimea accesării”: o singură pagină fără dată are textul la singular; fără niciuna, rândul lipsește', async () => {
    renderApp({ route: ROUTE, wrap: withStatus({ ...STATUS, crawl: { within_7: 2, within_14: 0, within_30: 0, older: 0, unknown: 1, recent: 2 } }) })
    await open()
    expect(section('Prospețimea accesării')).toHaveTextContent('O pagină nu are o dată de accesare raportată de Google.')
    cleanup()
    renderApp({ route: ROUTE, wrap: withStatus({ ...STATUS, crawl: { within_7: 3, within_14: 0, within_30: 0, older: 0, unknown: 0, recent: 3 } }) })
    await open()
    expect(section('Prospețimea accesării')).not.toHaveTextContent(/dată de accesare raportată/)
  })

  it('tabelul: starea de pe server, motivul Google neschimbat, lipsa ca lipsă; un URL nesigur nu devine link', async () => {
    renderApp({ route: ROUTE, wrap: withStatus(STATUS) })
    await open()
    const table = within(section('URL-uri inspectate')).getByRole('table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(3)
    const [a, b, c] = rows as [HTMLElement, HTMLElement, HTMLElement]
    expect(within(a).getByRole('link', { name: 'https://urinal.example/a' })).toHaveAttribute('rel', 'noopener noreferrer')
    expect(a).toHaveTextContent('În index')
    expect(a).toHaveTextContent('Trimisă și indexată')
    expect(a).toHaveTextContent('Diferit')
    expect(a).toHaveTextContent('https://urinal.example/a-canonic')
    expect(b).toHaveTextContent('În afara indexului')
    expect(within(b).getAllByText('Fără date').length).toBeGreaterThan(0)
    expect(b).toHaveTextContent('Necunoscut')
    expect(within(c).queryByRole('link')).toBeNull()
    expect(c).toHaveTextContent('Necunoscut')
    expect(within(section('URL-uri inspectate')).getByRole('button', { name: 'Exportă CSV: URL-uri inspectate' })).toBeInTheDocument()
  })

  it('fără nicio inspecție: explicația, nu zerouri', async () => {
    renderApp({ route: ROUTE, wrap: withStatus({ inspected_on: null, summary: { total: 0, indexed: 0, not_indexed: 0, unknown: 0, canonical_mismatch: 0 }, crawl: { within_7: 0, within_14: 0, within_30: 0, older: 0, unknown: 0, recent: 0 }, ...NO_CHECKS, urls: [], priority_urls: [] }) })
    await open()
    expect(within(section('Starea indexării')).getByText('Nicio inspecție încă')).toBeInTheDocument()
    expect(within(section('Starea indexării')).queryByText('În index')).toBeNull()
    // Fără inspecție nu există carduri sau bare cu zero.
    expect(screen.queryByRole('heading', { level: 2, name: 'Rezumatul inspecției' })).toBeNull()
    expect(screen.queryByRole('heading', { level: 2, name: 'Prospețimea accesării' })).toBeNull()
    expect(within(section('URL-uri inspectate')).getByText('Niciun URL inspectat încă.')).toBeInTheDocument()
    expect(within(section('URL-uri prioritare')).getByText(/Niciun URL prioritar/)).toBeInTheDocument()
  })

  it('Search Console neconectat: secțiunea nu apare, pagina o numește cu motivul; fără tabel', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, search: { ...b.search, indexStatus: async () => notConnected('Search Console nu este conectat pentru acest brand.') } }) })
    await open()
    expect(await missingWith('Search Console nu este conectat pentru acest brand.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('agenția adaugă și șterge URL-uri prioritare; cel adăugat apare ca neinspectat', async () => {
    renderApp({ route: ROUTE, role: 'strategist' })
    await open()
    const s = section('URL-uri prioritare')
    const before = within(within(s).getByRole('list', { name: 'URL-uri prioritare' })).getAllByRole('listitem').length
    await userEvent.type(within(s).getByLabelText('Adaugă un URL prioritar'), 'urinal.example/fara-schema')
    await userEvent.click(within(s).getByRole('button', { name: 'Adaugă' }))
    expect(await within(s).findByRole('alert')).toHaveTextContent('Adresa trebuie să înceapă cu http:// sau https://')
    await userEvent.clear(within(s).getByLabelText('Adaugă un URL prioritar'))
    await userEvent.type(within(s).getByLabelText('Adaugă un URL prioritar'), 'https://urinal.example/pagina-noua')
    await userEvent.click(within(s).getByRole('button', { name: 'Adaugă' }))
    await waitFor(() => expect(within(section('URL-uri prioritare')).getByRole('list', { name: 'URL-uri prioritare' }).querySelectorAll('li')).toHaveLength(before + 1))
    const added = within(section('URL-uri prioritare')).getByText('https://urinal.example/pagina-noua').closest('li')!
    expect(within(added).getByText('Neinspectat încă')).toBeInTheDocument()
    await userEvent.click(within(added).getByRole('button', { name: 'Șterge https://urinal.example/pagina-noua' }))
    await waitFor(() => expect(within(section('URL-uri prioritare')).queryByText('https://urinal.example/pagina-noua')).toBeNull())
  })

  it('refuzul serverului la adăugare rămâne vizibil, cu mesajul lui', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, search: { ...b.search, addIndexUrl: async () => failed('URL-ul e deja în listă.') } }) })
    await open()
    const s = section('URL-uri prioritare')
    await userEvent.type(within(s).getByLabelText('Adaugă un URL prioritar'), 'https://urinal.example/a')
    await userEvent.click(within(s).getByRole('button', { name: 'Adaugă' }))
    expect(await within(s).findByRole('alert')).toHaveTextContent('URL-ul e deja în listă.')
  })

  it('clientul vede starea și lista, fără formular și fără ștergere', async () => {
    renderApp({ route: ROUTE, role: 'client_viewer', wrap: withStatus(STATUS) })
    await open()
    const s = section('URL-uri prioritare')
    expect(within(s).getAllByRole('listitem')).toHaveLength(2)
    expect(within(s).queryByLabelText('Adaugă un URL prioritar')).toBeNull()
    expect(within(s).queryByRole('button', { name: /Șterge/ })).toBeNull()
    expect(within(section('URL-uri inspectate')).getByRole('table')).toBeInTheDocument()
  })

  describe('Sitemap și date structurate (decizia BC)', () => {
    const checks = () => section('Sitemap și date structurate')
    const check = (name: string) => within(checks()).getByRole('heading', { level: 3, name }).closest('[data-testid="check"]') as HTMLElement
    const mapRow = (file: string) => within(check('Sitemap trimis și citit')).getByText(`https://urinal.example/${file}`).closest('tr')!

    it('sitemapurile: starea dată de server, ultima citire, adresele, erorile și avertismentele', async () => {
      renderApp({ route: ROUTE, wrap: withStatus(STATUS) })
      await open()
      const ok = mapRow('sitemap.xml')
      expect(ok).toHaveTextContent('Citit, fără erori')
      expect(ok).toHaveTextContent('Index de sitemapuri')
      expect(ok).toHaveTextContent('9 nov. 2026')
      expect(within(ok).getAllByRole('cell').map((c) => c.textContent).slice(3)).toEqual(['120', '0', '0'])
      const bad = mapRow('blog.xml')
      expect(bad).toHaveTextContent('Citit, cu erori')
      expect(within(bad).getAllByRole('cell').map((c) => c.textContent).slice(3)).toEqual(['40', '2', '5'])
      expect(check('Sitemap trimis și citit')).toHaveTextContent('După citirea din 10 nov. 2026.')
    })

    it('un sitemap în așteptare: numerele lipsă sunt „Fără date”, nu zero', async () => {
      renderApp({ route: ROUTE, wrap: withStatus(STATUS) })
      await open()
      const pending = mapRow('nou.xml')
      expect(pending).toHaveTextContent('În așteptare')
      expect(within(pending).getAllByRole('cell').map((c) => c.textContent).slice(2)).toEqual(['Fără date', 'Fără date', 'Fără date', 'Fără date'])
      expect(pending).not.toHaveTextContent('Index de sitemapuri')
    })

    it('niciun sitemap trimis e o constatare; nicio citire e lipsă de date', async () => {
      renderApp({ route: ROUTE, wrap: withStatus({ ...STATUS, sitemaps: { checked_on: '2026-11-10', items: [] } }) })
      await open()
      expect(check('Sitemap trimis și citit')).toHaveTextContent('Niciun sitemap trimis')
      expect(check('Sitemap trimis și citit')).toHaveTextContent('La citirea din 10 nov. 2026')
      expect(within(checks()).queryByRole('table', { name: 'Sitemapuri trimise' })).toBeNull()
      cleanup()
      renderApp({ route: ROUTE, wrap: withStatus({ ...STATUS, sitemaps: { checked_on: null, items: [] } }) })
      await open()
      expect(check('Sitemap trimis și citit')).toHaveTextContent('Fără date. Lista de sitemapuri nu a fost citită încă')
      expect(check('Sitemap trimis și citit')).not.toHaveTextContent('Niciun sitemap trimis')
    })

    it('datele structurate: numărătorile serverului și tipurile cu numele sursei', async () => {
      renderApp({ route: ROUTE, wrap: withStatus(STATUS) })
      await open()
      const c = check('Date structurate detectate')
      const tile = (label: string) => within(c).getByText(label).closest('div')!
      expect(tile('Pagini verificate')).toHaveTextContent('2')
      expect(tile('Cu date structurate')).toHaveTextContent('2')
      expect(tile('Valide')).toHaveTextContent('1')
      expect(within(within(c).getByRole('list', { name: 'Tipuri de date structurate detectate' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Breadcrumbso pagină', 'FAQo pagină', 'Organizationo pagină'])
      expect(c).toHaveTextContent('O pagină are doar o inspecție mai veche, fără această verificare.')
    })

    it('zero pagini cu date structurate e o constatare; zero pagini verificate e lipsă de date', async () => {
      renderApp({ route: ROUTE, wrap: withStatus({ ...STATUS, structured_data: { checked: 3, detected: 0, valid: 0, types: [] } }) })
      await open()
      expect(check('Date structurate detectate')).toHaveTextContent('Google nu a detectat date structurate pe nicio pagină verificată.')
      expect(check('Date structurate detectate')).not.toHaveTextContent('inspecție mai veche')
      cleanup()
      renderApp({ route: ROUTE, wrap: withStatus({ ...STATUS, structured_data: { checked: 0, detected: 0, valid: 0, types: [] } }) })
      await open()
      expect(check('Date structurate detectate')).toHaveTextContent('Fără date. Inspecțiile de până acum nu au citit datele structurate')
      expect(within(check('Date structurate detectate')).queryByText('Pagini verificate')).toBeNull()
    })

    it('fără nicio verificare, secțiunea nu se desenează', async () => {
      renderApp({ route: ROUTE, wrap: withStatus({ ...STATUS, ...NO_CHECKS }) })
      await open()
      await screen.findByRole('heading', { level: 2, name: 'URL-uri inspectate' })
      expect(screen.queryByRole('heading', { level: 2, name: 'Sitemap și date structurate' })).toBeNull()
    })

    it('tabelul de URL-uri: tipurile, „Cu probleme” când serverul spune că nu sunt valide, „Niciunul” și „Fără date”', async () => {
      renderApp({ route: ROUTE, wrap: withStatus({ ...STATUS, urls: [...STATUS.urls, { ...STATUS.urls[0]!, url: 'https://urinal.example/d', rich_verdict: null, rich_valid: null, rich_types: [] }] }) })
      await open()
      const table = within(section('URL-uri inspectate')).getByRole('table')
      expect(within(table).getByRole('columnheader', { name: /Date structurate/ })).toBeInTheDocument()
      const cell = (url: string) => {
        const row = within(table).getByText(url).closest('tr')!
        const i = within(table).getAllByRole('columnheader').findIndex((h) => h.textContent?.startsWith('Date structurate'))
        return within(row).getAllByRole('cell')[i]!
      }
      expect(cell('https://urinal.example/a')).toHaveTextContent('Breadcrumbs, Organization')
      expect(cell('https://urinal.example/a')).not.toHaveTextContent('Cu probleme')
      expect(cell('https://urinal.example/b')).toHaveTextContent('FAQCu probleme')
      expect(cell('https://urinal.example/d')).toHaveTextContent('Niciunul')
      expect(cell('javascript:alert(1)')).toHaveTextContent('Fără date')
    })

    it('clientul vede aceleași verificări; previzualizarea le are pe amândouă', async () => {
      renderApp({ route: ROUTE, role: 'client_viewer' })
      await open()
      expect(within(checks()).getByRole('table', { name: 'Sitemapuri trimise' })).toBeInTheDocument()
      expect(within(check('Date structurate detectate')).getByText('Pagini verificate')).toBeInTheDocument()
    })
  })
  describe('Accesul roboților AI (decizia BG)', () => {
    const crawler = (o: Partial<AiCrawler> & Pick<AiCrawler, 'robot'>): AiCrawler => ({ operator: 'Operator', purpose: null, status: 'allowed', general_effect: null, rules: [], rules_total: 0, previous: null, ...o })
    const ACCESS: AiCrawlerAccess = {
      checked_on: '2026-12-08',
      file_found: true,
      robots_url: 'https://urinal.example/robots.txt',
      robots: [
        crawler({ robot: 'GPTBot', operator: 'OpenAI', purpose: 'pentru antrenare', status: 'blocked', rules: [{ type: 'disallow', path: '/' }], rules_total: 1, previous: { status: 'allowed', general_effect: null, changed_on: '2026-12-01' } }),
        crawler({ robot: 'OAI-SearchBot', operator: 'OpenAI', purpose: 'pentru căutare' }),
        crawler({ robot: 'Google-Extended', operator: 'Google', purpose: 'pentru modelele Gemini', status: 'unspecified', general_effect: 'blocked', rules: [{ type: 'disallow', path: '/' }], rules_total: 1, previous: { status: 'unspecified', general_effect: 'allowed', changed_on: '2026-12-08' } }),
        crawler({ robot: 'ClaudeBot', operator: 'Anthropic', status: 'partial', rules: [{ type: 'disallow', path: '/cont' }, { type: 'allow', path: '/cont/ajutor' }, { type: 'disallow', path: '/cos' }, { type: 'disallow', path: '/cautare' }], rules_total: 12 }),
        crawler({ robot: 'PerplexityBot', operator: 'Perplexity', status: 'unspecified', general_effect: 'partial', rules: [{ type: 'disallow', path: '/cont' }], rules_total: 1 }),
      ],
    }
    type Wrap = NonNullable<Parameters<typeof renderApp>[0]['wrap']>
    const withRobots = (robots: () => Promise<ProviderResult<AiCrawlerAccess>>, index?: IndexStatus | null): Wrap => (b) => ({
      ...b,
      search: { ...b.search, aiCrawlerAccess: robots, ...(index === undefined ? {} : { indexStatus: async () => (index === null ? notConnected('Search Console nu este conectat pentru acest brand.') : ready(index)) }) },
    })
    const rows = () => within(section('Accesul roboților AI')).getAllByTestId('ai-crawler')
    const row = (name: string) => rows().find((r) => within(r).queryByText(name))!

    it('fiecare robot cu starea hotărâtă de server, operatorul și explicația; blocul stă în rând cu celelalte două', async () => {
      renderApp({ route: ROUTE, wrap: withRobots(async () => ready(ACCESS), STATUS) })
      await open()
      await waitFor(() => expect(rows()).toHaveLength(5))
      expect(rows().map((r) => [r.getAttribute('data-status'), within(r).getByText(/^(Permis|Blocat parțial|Blocat|Nespecificat)$/).textContent])).toEqual([
        ['blocked', 'Blocat'], ['allowed', 'Permis'], ['unspecified', 'Nespecificat'], ['partial', 'Blocat parțial'], ['unspecified', 'Nespecificat'],
      ])
      expect(row('GPTBot')).toHaveTextContent('OpenAI, pentru antrenare. O regulă Disallow blochează tot site-ul.')
      expect(row('OAI-SearchBot')).toHaveTextContent('OpenAI, pentru căutare. Fișierul îl numește și nu îi interzice nimic.')
      expect(row('ClaudeBot')).toHaveTextContent('Anthropic. Regulile lui blochează o parte din site.')
      // Un robot nenumit nu e „permis”: se spune ce face regula generală.
      expect(row('Google-Extended')).toHaveTextContent('Fișierul nu îl numește. Regula generală blochează tot site-ul.')
      expect(row('PerplexityBot')).toHaveTextContent('Fișierul nu îl numește. Regula generală blochează o parte din site.')
      // Eticheta își explică starea (regula 7).
      expect(within(row('GPTBot')).getByText('Blocat').parentElement).toHaveAttribute('title', 'Fișierul numește robotul și îi interzice tot site-ul.')
      expect(within(row('PerplexityBot')).getByText('Nespecificat').parentElement).toHaveAttribute('title', expect.stringContaining('regula generală'))

      const s = section('Accesul roboților AI')
      expect(s).toHaveTextContent('Ce spune fișierul robots.txt al site-ului despre roboții asistenților AI.')
      expect(s).toHaveTextContent('După citirea din 8 dec. 2026.')
      expect(within(s).getByRole('link', { name: 'https://urinal.example/robots.txt' })).toHaveAttribute('rel', 'noopener noreferrer')
      const grid = s.parentElement!
      expect(grid).toHaveClass('az-grid', 'az-trio')
      expect([...grid.children].map((c) => c.querySelector('h2')?.textContent)).toEqual(['Starea indexării', 'Prospețimea accesării', 'Accesul roboților AI'])
      for (const c of grid.children) expect(c).toHaveClass('az-s4')
    })

    it('regulile se arată cum sunt în fișier, doar unde restrâng o parte din site; restul se numără', async () => {
      renderApp({ route: ROUTE, wrap: withRobots(async () => ready(ACCESS), STATUS) })
      await open()
      await waitFor(() => expect(rows()).toHaveLength(5))
      const rules = (name: string) => within(within(row(name)).getByRole('list', { name: `Reguli pentru ${name}` })).getAllByRole('listitem').map((li) => li.textContent)
      expect(rules('ClaudeBot')).toEqual(['Disallow: /cont', 'Allow: /cont/ajutor', 'Disallow: /cos', 'și încă 9 reguli'])
      expect(rules('PerplexityBot')).toEqual(['Disallow: /cont'])
      for (const name of ['GPTBot', 'OAI-SearchBot', 'Google-Extended']) expect(within(row(name)).queryByRole('list')).toBeNull()
    })

    it('ultima schimbare: ziua citirii și starea de dinainte, și pentru regula generală', async () => {
      renderApp({ route: ROUTE, wrap: withRobots(async () => ready(ACCESS), STATUS) })
      await open()
      await waitFor(() => expect(rows()).toHaveLength(5))
      expect(row('GPTBot')).toHaveTextContent('Schimbat la citirea din 1 dec. 2026. Înainte: Permis.')
      expect(row('Google-Extended')).toHaveTextContent('Schimbat la citirea din 8 dec. 2026. Înainte: Nespecificat (regula generală nu interzicea nimic).')
      expect(row('ClaudeBot')).not.toHaveTextContent('Schimbat')
    })

    it('fără nicio citire: blocul nu se desenează, pagina îl numește cu motivul, iar celelalte două împart rândul', async () => {
      renderApp({ route: ROUTE, wrap: withRobots(async () => notConnected('Fișierul robots.txt al site-ului nu a fost citit încă. Se citește săptămânal.'), STATUS) })
      await open()
      const named = await missingWith('Fișierul robots.txt al site-ului nu a fost citit încă.')
      expect(named).toHaveTextContent('Accesul roboților AI')
      expect(screen.getByRole('heading', { level: 2, name: 'Accesul roboților AI', hidden: true }).closest('section')).not.toBeVisible()
      expect(section('Starea indexării')).toBeVisible()
      expect(section('Prospețimea accesării')).toBeVisible()
      // Nicio stare inventată în locul celei lipsă.
      expect(screen.queryByText('Permis')).toBeNull()
    })

    it('nu depinde de Search Console: fără inspecție, blocul apare, iar pagina numește doar inspecția ca lipsă', async () => {
      renderApp({ route: ROUTE, wrap: withRobots(async () => ready(ACCESS), null) })
      await open()
      await waitFor(() => expect(rows()).toHaveLength(5))
      const notice = await missingNotice()
      expect(notice).toHaveTextContent('Pentru perioada selectată nu avem date pentru Starea indexării.')
      expect(notice).not.toHaveTextContent('Accesul roboților AI')
      expect(await missingWith('Search Console nu este conectat pentru acest brand.')).toHaveTextContent('Starea indexării')
      expect(screen.queryByRole('heading', { level: 2, name: 'URL-uri inspectate' })).toBeNull()
    })

    it('înainte de prima inspecție, blocul apare sub explicație, pe toată lățimea', async () => {
      const empty: IndexStatus = { inspected_on: null, summary: { total: 0, indexed: 0, not_indexed: 0, unknown: 0, canonical_mismatch: 0 }, crawl: { within_7: 0, within_14: 0, within_30: 0, older: 0, unknown: 0, recent: 0 }, ...NO_CHECKS, urls: [], priority_urls: [] }
      renderApp({ route: ROUTE, wrap: withRobots(async () => ready(ACCESS), empty) })
      await open()
      await waitFor(() => expect(rows()).toHaveLength(5))
      expect(within(section('Starea indexării')).getByText('Nicio inspecție încă')).toBeInTheDocument()
      expect(section('Accesul roboților AI')).not.toHaveClass('az-s4')
      expect(screen.getAllByRole('heading', { level: 2, name: 'Accesul roboților AI' })).toHaveLength(1)
    })

    it('site fără robots.txt: se spune o dată, iar roboții rămân nespecificați, fără restricții', async () => {
      const none: AiCrawlerAccess = { ...ACCESS, file_found: false, robots: ACCESS.robots.map((r) => crawler({ robot: r.robot, operator: r.operator, purpose: r.purpose, status: 'unspecified', general_effect: 'allowed' })) }
      renderApp({ route: ROUTE, wrap: withRobots(async () => ready(none), STATUS) })
      await open()
      await waitFor(() => expect(rows()).toHaveLength(5))
      expect(section('Accesul roboților AI')).toHaveTextContent('Site-ul nu are fișier robots.txt: niciun robot nu are restricții.')
      for (const r of rows()) {
        expect(r).toHaveAttribute('data-status', 'unspecified')
        expect(r).toHaveTextContent('Fără fișier, nu are nicio restricție.')
      }
      expect(screen.queryByText('Permis')).toBeNull()
    })

    it('o eroare la citire rămâne vizibilă, cu „Reîncearcă”, și nu atinge restul paginii', async () => {
      let calls = 0
      renderApp({ route: ROUTE, wrap: withRobots(async () => (++calls === 1 ? failed('Nu am putut citi datele. Reîncearcă.') : ready(ACCESS)), STATUS) })
      await open()
      const s = await waitFor(() => section('Accesul roboților AI'))
      expect(await within(s).findByText('Nu am putut citi datele. Reîncearcă.')).toBeInTheDocument()
      expect(section('Starea indexării')).toBeVisible()
      expect(screen.getByRole('table', { name: 'URL-uri inspectate' })).toBeInTheDocument()
      await userEvent.click(within(s).getByRole('button', { name: 'Reîncearcă' }))
      await waitFor(() => expect(rows()).toHaveLength(5))
    })

    it('clientul vede aceleași stări, fără motivul tehnic al lipsei; previzualizarea are blocul', async () => {
      renderApp({ route: ROUTE, role: 'client_viewer', wrap: withRobots(async () => ready(ACCESS), STATUS) })
      await open()
      await waitFor(() => expect(rows()).toHaveLength(5))
      expect(row('GPTBot')).toHaveTextContent('Blocat')
      cleanup()
      renderApp({ route: ROUTE, role: 'client_viewer', wrap: withRobots(async () => notConnected('Fișierul robots.txt al site-ului nu a fost citit încă. Se citește săptămânal.'), STATUS) })
      await open()
      const notice = await missingNotice()
      expect(notice).toHaveTextContent('Accesul roboților AI')
      expect(notice.querySelector('[title]')).toBeNull()
      cleanup()
      renderApp({ route: ROUTE })
      await open()
      await waitFor(() => expect(rows()).toHaveLength(5))
    })
  })
})
