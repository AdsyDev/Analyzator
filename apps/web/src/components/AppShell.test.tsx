import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { notConnected, ready, type Brand, type ProviderResult, type SessionUser } from '../contracts'
import { ThemeProvider } from '../theme/ThemeProvider'
import { AppShell, type AppShellProps } from './AppShell'
import { MissingData } from './MissingData'

const NOW = new Date('2026-10-06T07:00:00Z')
const agency: SessionUser = { id: 'u1', name: 'Ioana Popescu', email: 'ioana@adsymphony.ro', role: 'agency_admin', organization: 'AdSymphony' }
const strategist: SessionUser = { ...agency, id: 'u3', role: 'strategist' }
const client: SessionUser = { id: 'u2', name: 'Elena Dobre', email: 'elena@stada.ro', role: 'client_viewer', organization: 'STADA' }
const brands = (): ProviderResult<Brand[]> =>
  ready([
    { id: 'b1', tenant_id: 't1', tenant_name: 'STADA România', is_demo: false, name: 'Urinal', category: 'Sănătate urinară', domain: 'urinal.ro' },
    { id: 'b2', tenant_id: 't1', tenant_name: 'STADA România', is_demo: false, name: 'Minimartieni', category: 'Vitamine pentru copii', domain: null },
  ])

function setup(over: Partial<AppShellProps> = {}, route = '/brands/b1/overview?period=7d&device=mobile') {
  const props: AppShellProps = {
    user: agency,
    brands: brands(),
    brandId: 'b1',
    onBrandChange: vi.fn(),
    title: 'Imagine de ansamblu',
    subtitle: 'Starea brandului pe toate canalele.',
    dataAsOf: '2026-10-05',
    lastRefreshAt: '2026-10-06T07:30:00+03:00',
    onSignOut: vi.fn(),
    now: NOW,
    children: <p>conținut</p>,
    ...over,
  }
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[route]}>
        <AppShell {...props} />
      </MemoryRouter>
    </ThemeProvider>,
  )
  return props
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
})

describe('AppShell', () => {
  it('titlu, subtitlu, conținut și linia de proveniență', () => {
    setup()
    expect(screen.getByRole('heading', { level: 1, name: 'Imagine de ansamblu' })).toBeInTheDocument()
    expect(screen.getByText('Starea brandului pe toate canalele.')).toBeInTheDocument()
    expect(screen.getByText('conținut')).toBeInTheDocument()
    expect(screen.getByText(/Date până la/)).toHaveTextContent(/5 oct\.?\s2026/)
    expect(screen.getByText(/Ultimul refresh/)).toHaveTextContent('acum 2 ore')
  })

  it('brandul unui client demonstrativ poartă pe fiecare pagină nota „Date demonstrative” (decizia CA), și la tipărire; un brand real nu o are', () => {
    const demo = (): ProviderResult<Brand[]> =>
      ready([
        { id: 'b1', tenant_id: 't1', tenant_name: 'STADA România', is_demo: false, name: 'Urinal', category: null, domain: 'urinal.ro' },
        { id: 'b9', tenant_id: 't9', tenant_name: 'Demo', is_demo: true, name: 'Cont Demo', category: null, domain: 'cont-demo.example' },
      ])
    setup({ brands: demo(), brandId: 'b9', user: client }, '/brands/b9/overview')
    const note = screen.getByRole('note')
    expect(note).toHaveTextContent('Date demonstrative.')
    expect(note).toHaveTextContent('sunt fictive')
    // Nota stă în zona de conținut și nu e ascunsă la tipărire: un PDF exportat o poartă și el.
    expect(screen.getByRole('main')).toContainElement(note)
    expect(note.closest('.print\\:hidden')).toBeNull()
    cleanup()
    setup({ brands: demo(), brandId: 'b1', user: client })
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it('clientul nu primește linia de proveniență: nici dată, nici „nicio sursă” (decizia AH)', () => {
    // AppLayout îi trimite clientului `null` la ambele; fără gardă, bara ar spune fals că nu s-a importat nimic.
    setup({ user: client, dataAsOf: null, lastRefreshAt: null })
    expect(screen.queryByText('Nicio sursă nu a importat date încă')).toBeNull()
    expect(screen.queryByText(/Date până la|Ultimul refresh/)).toBeNull()
  })

  it('fără nicio dată importată nu inventează o dată', () => {
    setup({ dataAsOf: null, lastRefreshAt: null })
    expect(screen.getByText('Nicio sursă nu a importat date încă')).toBeInTheDocument()
  })

  it('navigarea are cele 14 module pentru agency_admin și păstrează perioada, nu filtrele modulului', () => {
    setup()
    const nav = screen.getByRole('navigation', { name: 'Module' })
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Imagine de ansamblu', 'Vizibilitate în AI', 'Căutări și SEO', 'Indexare și crawling', 'Trafic și conversii', 'Experiența pe site', 'Social media', 'Social listening', 'Farmacovigilență', 'Paid media', 'Competiție', 'Analize și acțiuni', 'Rapoarte', 'AdSy AI',
    ])
    expect(within(nav).getByRole('link', { name: 'Farmacovigilență' })).toHaveAttribute('href', '/brands/b1/pharmacovigilance?period=7d')
    const ai = within(nav).getByRole('link', { name: 'Vizibilitate în AI' })
    expect(ai).toHaveAttribute('href', '/brands/b1/ai?period=7d')
    expect(within(nav).getByRole('link', { name: 'Imagine de ansamblu' })).toHaveAttribute('aria-current', 'page')
  })

  it('modulele sunt grupate pe straturile serviciului, în ordinea din machetă (decizia AJ-5)', () => {
    setup()
    const nav = screen.getByRole('navigation', { name: 'Module' })
    const groups = within(nav).getAllByRole('group')
    expect(groups.map((g) => [g.getAttribute('aria-labelledby') && document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent, within(g).getAllByRole('link').map((a) => a.textContent)])).toEqual([
      ['Sinteză', ['Imagine de ansamblu']],
      ['Vizibilitate', ['Vizibilitate în AI', 'Căutări și SEO', 'Indexare și crawling']],
      ['Site', ['Trafic și conversii', 'Experiența pe site']],
      ['Comunicare', ['Social media', 'Social listening', 'Farmacovigilență', 'Paid media']],
      ['Piață', ['Competiție']],
      ['Decizii', ['Analize și acțiuni', 'Rapoarte', 'AdSy AI']],
    ])
    // Gruparea nu schimbă rutele.
    expect(within(nav).getByRole('link', { name: 'Indexare și crawling' })).toHaveAttribute('href', '/brands/b1/indexing?period=7d')
    expect(within(nav).getByRole('link', { name: 'Paid media' })).toHaveAttribute('href', '/brands/b1/paid?period=7d')
  })

  it('contururile din bara laterală sunt decor, ascunse cititoarelor de ecran; sigla are nume', () => {
    setup()
    const side = screen.getByRole('navigation', { name: 'Module' }).closest('aside')!
    expect(side.querySelector('img[alt=""]')).toHaveAttribute('aria-hidden', 'true')
    expect(within(side).getByRole('img', { name: 'Analyzator' })).toBeInTheDocument()
  })

  it('agency_admin vede Administrare', () => {
    setup()
    const admin = screen.getByRole('navigation', { name: 'Administrare' })
    // „Starea datelor” (decizia AY) și „Domenii citate” (decizia AZ) sunt ecranele de brand ale grupului; restul sunt paginile de administrare.
    expect(within(admin).getAllByRole('link').map((a) => a.textContent)).toEqual(['Starea datelor', 'Domenii citate', 'Clienți și site-uri', 'Utilizatori', 'Configurare'])
    // Ca orice legătură de brand din meniu, păstrează perioada aleasă (la întoarcerea pe un ecran cu perioadă, ea rămâne).
    expect(within(admin).getByRole('link', { name: 'Starea datelor' })).toHaveAttribute('href', '/brands/b1/sources?period=7d')
  })

  it('strategist și account văd în Administrare doar ecranele de brand ale agenției, nu paginile de administrare (spec cap. 28: sunt ale lui Agency admin)', () => {
    for (const role of ['strategist', 'account'] as const) {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <AppShell user={{ ...strategist, role }} brands={brands()} brandId="b1" onBrandChange={() => {}} title="t" dataAsOf={null} lastRefreshAt={null} onSignOut={() => {}} now={NOW}>x</AppShell>
          </MemoryRouter>
        </ThemeProvider>,
      )
      const admin = screen.getByRole('navigation', { name: 'Administrare' })
      expect(within(admin).getAllByRole('link').map((a) => a.textContent), role).toEqual(['Starea datelor', 'Domenii citate'])
      unmount()
    }
  })

  it('motivul tehnic al datelor lipsă: agenția îl are în tooltip, clientul vede doar numele (decizia AJ-2)', () => {
    const children = <MissingData label="Trafic din asistenți AI" reason="Colectarea a eșuat la ultima rulare." />
    setup({ children })
    expect(screen.getByText('Trafic din asistenți AI')).toHaveAttribute('title', 'Colectarea a eșuat la ultima rulare.')
    cleanup()
    setup({ user: client, children })
    expect(screen.getByRole('status')).toHaveTextContent('Pentru perioada selectată nu avem date pentru Trafic din asistenți AI.')
    expect(screen.getByText('Trafic din asistenți AI')).not.toHaveAttribute('title')
  })

  it('clientul nu vede Administrare', () => {
    setup({ user: client })
    expect(screen.queryByRole('navigation', { name: 'Administrare' })).toBeNull()
    expect(screen.queryByText('Surse')).toBeNull()
  })

  it('fără brand ales, modulele sunt dezactivate, nu duc la /brands/null', () => {
    setup({ brandId: null })
    const nav = screen.getByRole('navigation', { name: 'Module' })
    expect(within(nav).queryAllByRole('link')).toHaveLength(0)
    expect(nav.querySelectorAll('[aria-disabled="true"]')).toHaveLength(14)
  })

  it('Farmacovigilență (submeniul Listening) e doar pentru agency_admin (B7-14)', () => {
    for (const user of [strategist, { ...strategist, role: 'account' as const }, client]) {
      setup({ user })
      const nav = screen.getByRole('navigation', { name: 'Module' })
      expect(within(nav).getAllByRole('link')).toHaveLength(13)
      expect(within(nav).queryByRole('link', { name: 'Farmacovigilență' }), user.role).toBeNull()
      cleanup()
    }
  })

  it('sidebar colapsabil, cu stare persistată și etichete păstrate pentru cititoare de ecran', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Restrânge bara laterală' }))
    expect(screen.getByRole('button', { name: 'Extinde bara laterală' })).toHaveAttribute('aria-expanded', 'false')
    expect(window.localStorage.getItem('az-sidebar')).toBe('collapsed')
    expect(screen.getByRole('link', { name: 'Vizibilitate în AI' })).toBeInTheDocument()
  })

  it('ecrane mici: butonul de meniu deschide sertarul, Esc îl închide și întoarce focusul', async () => {
    setup()
    const toggle = screen.getByRole('button', { name: 'Deschide meniul' })
    expect(toggle).toHaveAttribute('aria-controls', screen.getByRole('complementary', { name: 'Navigare principală' }).id)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Închide meniul' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
  })

  it('ecrane mici: sertarul se închide la click pe fundal și la navigare', async () => {
    setup()
    const toggle = screen.getByRole('button', { name: 'Deschide meniul' })
    await userEvent.click(toggle)
    await userEvent.click(screen.getByTestId('nav-scrim'))
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(toggle)
    await userEvent.click(screen.getByRole('link', { name: 'Vizibilitate în AI' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('nav-scrim')).toBeNull()
    expect(screen.getByRole('link', { name: 'Vizibilitate în AI' })).toHaveAttribute('aria-current', 'page')
  })

  it('selectorul de brand listează brandurile permise și apelează onBrandChange', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Spațiu de brand' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Minimartieni/ }))
    expect(props.onBrandChange).toHaveBeenCalledWith('b2')
  })

  it('meniul de brand are linkul „Clienți și site-uri" doar pentru agency_admin', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Spațiu de brand' }))
    expect(within(screen.getByRole('menu', { name: 'Spațiu de brand' })).getByRole('link', { name: 'Clienți și site-uri' })).toHaveAttribute('href', '/admin/clients')
  })

  it('clientul nu primește linkul „Clienți și site-uri" în meniul de brand', async () => {
    setup({ user: client })
    await userEvent.click(screen.getByRole('button', { name: 'Spațiu de brand' }))
    expect(within(screen.getByRole('menu', { name: 'Spațiu de brand' })).queryByRole('link')).toBeNull()
  })

  it('branduri neconectate: spune asta, fără meniu', () => {
    setup({ brands: notConnected('Nu există acces configurat.') })
    expect(screen.getByText('Niciun spațiu de brand disponibil')).toHaveAttribute('title', 'Nu există acces configurat.')
    expect(screen.queryByRole('button', { name: 'Spațiu de brand' })).toBeNull()
  })

  it('lista de branduri în încărcare și goală au stări proprii', () => {
    setup({ brands: null })
    expect(screen.getByRole('status', { name: 'Se încarcă brandurile' })).toBeInTheDocument()
  })

  it('utilizator fără brand: mesaj explicit', () => {
    setup({ brands: ready([]) , brandId: null })
    expect(screen.getByText('Nu ai acces la niciun spațiu de brand')).toBeInTheDocument()
  })

  it('comută tema', async () => {
    setup()
    // Fără o alegere salvată, aplicația pornește pe tema deschisă (decizia AJ-1).
    await userEvent.click(screen.getByRole('button', { name: 'Comută la tema închisă' }))
    expect(document.documentElement.getAttribute('data-az-theme')).toBe('dark')
    expect(screen.getByRole('button', { name: 'Comută la tema deschisă' })).toBeInTheDocument()
  })

  it('meniul contului: date, ieșire din cont, fără comutator de rol în afara previzualizării', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Contul Ioana Popescu' }))
    const menu = screen.getByRole('group', { name: 'Meniul contului' })
    expect(menu).toHaveTextContent('ioana@adsymphony.ro')
    expect(menu).toHaveTextContent('Agenție, administrator, AdSymphony')
    expect(within(menu).queryByRole('radiogroup')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Ieși din cont' }))
    expect(props.onSignOut).toHaveBeenCalled()
  })

  it('în previzualizare: „Vezi interfața ca" comută rolul', async () => {
    const onChange = vi.fn()
    setup({ roleSwitcher: { role: 'agency_admin', onChange } })
    await userEvent.click(screen.getByRole('button', { name: 'Contul Ioana Popescu' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Client, cititor' }))
    expect(onChange).toHaveBeenCalledWith('client_viewer')
  })

  it('slot pentru FilterBar și link „Sari la conținut" către zona principală', () => {
    setup({ filterBar: <div>filtre</div> })
    expect(screen.getByText('filtre')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sari la conținut' })).toHaveAttribute('href', '#main')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
  })
})
