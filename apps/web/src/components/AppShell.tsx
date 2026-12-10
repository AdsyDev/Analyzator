import {
  BuildingsIcon,
  CaretDoubleLeftIcon,
  CaretDoubleRightIcon,
  ChartLineUpIcon,
  ChatCircleTextIcon,
  CursorClickIcon,
  EarIcon,
  FileTextIcon,
  FirstAidKitIcon,
  ListIcon,
  ListMagnifyingGlassIcon,
  MagnifyingGlassIcon,
  MegaphoneSimpleIcon,
  MoonIcon,
  NotebookIcon,
  PlugsConnectedIcon,
  TagIcon,
  ScalesIcon,
  SlidersHorizontalIcon,
  SparkleIcon,
  SquaresFourIcon,
  StackIcon,
  SunIcon,
  UserListIcon,
  UsersThreeIcon,
  XIcon,
  type Icon,
} from '@phosphor-icons/react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { MissingDataProvider } from './MissingData'
import { NavLink, useLocation, useSearchParams } from 'react-router-dom'
import type { Brand, IsoDate, IsoDateTime, ProviderResult, Role, SessionUser } from '../contracts'
import { ROLES, isAgencyRole } from '../contracts'
import { cn } from '../lib/cn'
import { formatDate, formatRelative } from '../lib/format'
import { PORTFOLIO_PATH, ROLE_LABELS, adminItemsFor, adminPath, brandNavGroupsFor, brandPath, type NavItem } from '../lib/navigation'
import { sharedSearch } from '../lib/period'
import { useTheme } from '../theme/ThemeProvider'
import { AudienceProvider } from './Audience'
import { ScrollWave } from './ScrollWave'
import { Avatar } from './ui/Avatar'
import { BrandMark } from './ui/BrandMark'
import { Menu } from './ui/Menu'

const ICONS: Record<string, Icon> = {
  SquaresFour: SquaresFourIcon,
  ChatCircleText: ChatCircleTextIcon,
  CursorClick: CursorClickIcon,
  MagnifyingGlass: MagnifyingGlassIcon,
  ListMagnifyingGlass: ListMagnifyingGlassIcon,
  ChartLineUp: ChartLineUpIcon,
  MegaphoneSimple: MegaphoneSimpleIcon,
  UsersThree: UsersThreeIcon,
  Ear: EarIcon,
  FirstAidKit: FirstAidKitIcon,
  Scales: ScalesIcon,
  Notebook: NotebookIcon,
  FileText: FileTextIcon,
  Sparkle: SparkleIcon,
  Stack: StackIcon,
  Buildings: BuildingsIcon,
  PlugsConnected: PlugsConnectedIcon,
  Tag: TagIcon,
  UserList: UserListIcon,
  SlidersHorizontal: SlidersHorizontalIcon,
}

const SIDEBAR_KEY = 'az-sidebar'
function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === 'collapsed'
  } catch {
    return false
  }
}

export interface AppShellProps {
  user: SessionUser
  /** `null` cât timp se încarcă lista de branduri. */
  brands: ProviderResult<Brand[]> | null
  brandId: string | null
  onBrandChange: (brandId: string) => void
  title: string
  /** Rândul mic de deasupra titlului: grupul din meniu și, când titlul paginii diferă de numele modulului, și modulul. */
  eyebrow?: string
  /** Acțiunile paginii, în dreapta titlului. */
  actions?: ReactNode
  /** Sidebarul din dreapta (AdSy AI): pagina își montează conținutul în elementul primit prin `ref`. */
  rightPanel?: { ref: (el: HTMLElement | null) => void; onClose: () => void }
  subtitle?: string
  /** „Date până la" și „Ultimul refresh" ale brandului curent. */
  dataAsOf: IsoDate | null
  lastRefreshAt: IsoDateTime | null
  onSignOut: () => void
  /** Doar în modul de previzualizare: comută vederea între roluri. */
  roleSwitcher?: { role: Role; onChange: (role: Role) => void }
  filterBar?: ReactNode
  now?: Date
  children: ReactNode
}

function SidebarLink({ item, to, collapsed }: { item: NavItem; to: { pathname: string; search: string } | null; collapsed: boolean }) {
  const Glyph = ICONS[item.icon] ?? SquaresFourIcon
  // Submeniul (Farmacovigilență sub Listening): indentat și mai mic; restrâns, rămâne doar iconița.
  // Restrângerea se aplică doar pe desktop (`lg`); pe ecrane mici meniul e un sertar cu etichete întregi.
  const base = cn(
    'flex items-center gap-2.5 rounded-[9px] font-medium transition-colors',
    item.parent ? 'h-11 text-[13.5px] lg:h-8 lg:text-[13.5px]' : 'h-11 text-[14.5px] lg:h-[34px]',
    item.parent ? 'pl-8 pr-2.5' : 'px-2.5',
    collapsed && 'lg:justify-center lg:px-0',
  )
  const content = (
    <>
      <Glyph size={item.parent ? 15 : 17} aria-hidden="true" className="flex-none" />
      <span className={collapsed ? 'lg:sr-only' : undefined}>{item.label}</span>
    </>
  )
  if (!to) {
    return (
      <span aria-disabled="true" title="Alege un spațiu de brand" className={cn(base, 'cursor-not-allowed text-side-text opacity-55')}>
        {content}
      </span>
    )
  }
  return (
    <NavLink
      to={to}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) => cn(base, isActive ? 'bg-[var(--nav-active)] text-[var(--nav-active-text)]' : 'text-side-text hover:bg-[var(--nav-hover)] hover:text-side-strong')}
    >
      {content}
    </NavLink>
  )
}

/** Titlul unui grup din meniu. Restrâns (doar pe desktop), rămâne o linie care desparte grupurile. */
/** Linia de proveniență din bara de sus: legătură spre „Starea datelor” când e ales un brand, altfel text simplu. */
function SyncLine({ to, children }: { to: { pathname: string; search: string } | null; children: ReactNode }) {
  if (!to) return <>{children}</>
  return (
    <NavLink to={to} title="Vezi starea datelor pe fiecare canal" className="rounded-md underline-offset-2 hover:underline focus-visible:underline">
      {children}
    </NavLink>
  )
}

function GroupLabel({ id, collapsed, children }: { id?: string; collapsed: boolean; children: ReactNode }) {
  return (
    <>
      <p id={id} className={cn('px-2.5 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-side-label', collapsed && 'lg:sr-only')}>
        {children}
      </p>
      {collapsed && <span aria-hidden="true" className="mx-3 my-2 hidden border-t border-[var(--side-border)] lg:block" />}
    </>
  )
}

function UserMenu({ user, roleSwitcher, onSignOut }: Pick<AppShellProps, 'user' | 'roleSwitcher' | 'onSignOut'>) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={root} className="relative">
      <button type="button" aria-label={`Contul ${user.name}`} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-full p-1 hover:bg-neutral-soft lg:pr-3">
        <Avatar name={user.name} tone="accent" />
        <span className="hidden text-left leading-tight lg:block">
          <span className="block text-[13px] font-semibold">{user.name}</span>
          <span className="block text-[11.5px] text-text-2">{ROLE_LABELS[user.role]}</span>
        </span>
      </button>
      {open && (
        <div role="group" aria-label="Meniul contului" className="glass-strong absolute right-0 top-[calc(100%+6px)] z-40 w-[min(18rem,calc(100vw-2rem))] rounded-xl p-3">
          <div className="flex items-center gap-3 border-b border-border pb-3">
            <Avatar name={user.name} size="lg" tone="accent" />
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-semibold">{user.name}</p>
              <p className="text-[12px] text-text-2">
                {ROLE_LABELS[user.role]}, {user.organization}
              </p>
              <p className="truncate font-mono text-[11.5px] text-text-2">{user.email}</p>
            </div>
          </div>
          {roleSwitcher && (
            <fieldset className="mt-3 border-b border-border pb-3">
              <legend className="mb-1.5 text-[12px] font-semibold text-text-2">Vezi interfața ca</legend>
              <div role="radiogroup" aria-label="Vezi interfața ca" className="flex flex-col gap-1">
                {ROLES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={roleSwitcher.role === r}
                    onClick={() => roleSwitcher.onChange(r)}
                    className={cn('rounded-lg px-2.5 py-1.5 text-left text-[12.5px]', roleSwitcher.role === r ? 'bg-accent-soft text-accent-text' : 'hover:bg-neutral-soft')}
                  >
                    {ROLE_LABELS[r]}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <button type="button" onClick={onSignOut} className="mt-2 w-full rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-neutral-soft">
            Ieși din cont
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Marcajul clientului demonstrativ (decizia CA, excepția de la regula 1): pe fiecare pagină a unui brand demo, deasupra
 * conținutului și la tipărire. Cifrele sunt fictive; nimeni nu trebuie să le poată lua drept reale.
 */
function DemoDataNote() {
  return (
    <p role="note" data-testid="demo-data-note" className="rounded-lg border border-warn/40 bg-warn-soft px-3.5 py-2.5 text-[13px] leading-snug text-warn-text">
      <strong className="font-semibold">Date demonstrative.</strong> Brandul, competitorii și toate cifrele de pe această pagină sunt fictive și servesc doar la prezentarea aplicației.
    </p>
  )
}

export function AppShell({ user, brands, brandId, onBrandChange, title, eyebrow, actions, rightPanel, subtitle, dataAsOf, lastRefreshAt, onSignOut, roleSwitcher, filterBar, now, children }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(readCollapsed)
  // Sertarul de navigare de pe ecranele sub `lg` (telefon, tabletă). Pe desktop bara laterală e mereu vizibilă.
  const [navOpen, setNavOpen] = useState(false)
  const navId = useId()
  const navButton = useRef<HTMLButtonElement>(null)
  const drawer = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const { theme, toggleTheme } = useTheme()
  const search = sharedSearch(params)
  const adminItems = adminItemsFor(user.role)
  // „Administrare” adună ecranele de brand ale grupului (Starea datelor, doar pentru agenție) și paginile de administrare.
  const navGroups = brandNavGroupsFor(user.role)
  const adminBrandItems = navGroups.find((g) => g.id === 'admin')?.items ?? []

  function toggleSidebar() {
    setCollapsed((c) => {
      try {
        window.localStorage.setItem(SIDEBAR_KEY, c ? 'expanded' : 'collapsed')
      } catch {
        // Stocarea poate fi blocată; starea rămâne valabilă pentru sesiune.
      }
      return !c
    })
  }

  // Navigarea închide sertarul; Esc îl închide și întoarce focusul pe butonul de meniu.
  useEffect(() => setNavOpen(false), [pathname])
  useEffect(() => {
    if (!navOpen) return
    drawer.current?.querySelector<HTMLElement>('button, a[href]')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setNavOpen(false)
      navButton.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [navOpen])
  function closeNav() {
    setNavOpen(false)
    navButton.current?.focus()
  }

  const brandList = brands?.kind === 'ready' ? brands.data : []
  const current = brandList.find((b) => b.id === brandId) ?? null
  const themeLabel = theme === 'dark' ? 'Comută la tema deschisă' : 'Comută la tema închisă'

  return (
    <div className="relative z-10 min-h-screen pt-[var(--banner-h,0px)]">
      <a href="#main" className="glass-strong sr-only z-[80] rounded-lg px-3 py-2 text-[13px] font-semibold focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Sari la conținut
      </a>
      {navOpen && <div data-testid="nav-scrim" aria-hidden="true" className="fixed inset-x-0 bottom-0 top-[var(--banner-h,0px)] z-[25] lg:hidden" style={{ background: 'var(--scrim)' }} onClick={closeNav} />}
      <aside
        ref={drawer}
        id={navId}
        aria-label="Navigare principală"
        className={cn(
          'az-side fixed bottom-0 left-0 top-[var(--banner-h,0px)] z-30 flex w-[min(280px,85vw)] flex-col overflow-y-auto overscroll-contain bg-side px-3.5 pb-4 pt-[22px] text-side-text duration-200 print:hidden',
          // Deschis: vizibil imediat (focusul intră în sertar). Închis: rămâne vizibil cât alunecă, apoi iese din ordinea de tab.
          navOpen ? 'transition-[width,translate] max-lg:shadow-drawer' : 'transition-[width,translate,visibility] max-lg:invisible max-lg:-translate-x-full',
          collapsed ? 'lg:w-[72px]' : 'lg:w-[var(--side-w)]',
        )}
      >
        <div className={cn('mb-2 flex h-11 flex-none items-center gap-2.5 px-2.5', collapsed && 'lg:justify-center lg:px-0')}>
          <span aria-hidden="true" className="size-3 flex-none rounded-full bg-accent-light" />
          <span className={cn('flex-1 font-display text-[26px] leading-none text-side-strong', collapsed && 'lg:hidden')}>Analyzator</span>
          <button type="button" onClick={closeNav} aria-label="Închide meniul" className="grid size-10 flex-none place-items-center rounded-[9px] text-side-text hover:bg-[var(--nav-hover)] lg:hidden">
            <XIcon size={18} aria-hidden="true" />
          </button>
        </div>
        {/* Portofoliul are sens de la două branduri în sus; cu unul singur, Overview spune același lucru. */}
        {brandList.length > 1 && (
          <nav aria-label="Portofoliu" className="flex flex-col gap-0.5">
            <SidebarLink item={{ segment: 'portfolio', label: 'Portofoliu', icon: 'Stack' }} collapsed={collapsed} to={{ pathname: PORTFOLIO_PATH, search }} />
          </nav>
        )}
        {/* Modulele, grupate pe straturile serviciului (decizia AJ-5). Rutele sunt cele de dinainte. */}
        <nav aria-label="Module" className="flex flex-col">
          {navGroups.filter((g) => g.id !== 'admin').map((group) => (
            <div key={group.id} role="group" aria-labelledby={`${navId}-${group.id}`} className="flex flex-col gap-0.5">
              <GroupLabel id={`${navId}-${group.id}`} collapsed={collapsed}>{group.label}</GroupLabel>
              {group.items.map((item) => (
                <SidebarLink key={item.segment} item={item} collapsed={collapsed} to={brandId ? { pathname: brandPath(brandId, item.segment), search } : null} />
              ))}
            </div>
          ))}
        </nav>
        {adminBrandItems.length + adminItems.length > 0 && (
          <nav aria-label="Administrare" className="flex flex-col gap-0.5">
            <GroupLabel collapsed={collapsed}>Administrare</GroupLabel>
            {adminBrandItems.map((item) => (
              <SidebarLink key={item.segment} item={item} collapsed={collapsed} to={brandId ? { pathname: brandPath(brandId, item.segment), search } : null} />
            ))}
            {adminItems.map((item) => (
              <SidebarLink key={item.segment} item={item} collapsed={collapsed} to={{ pathname: adminPath(item.segment), search: '' }} />
            ))}
          </nav>
        )}
        <span className="flex-1" />
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={collapsed ? 'Extinde bara laterală' : 'Restrânge bara laterală'}
          aria-expanded={!collapsed}
          className={cn('mt-3 flex h-9 flex-none items-center gap-2.5 rounded-[9px] border-t border-[var(--side-border)] text-[13px] text-side-text hover:bg-[var(--nav-hover)] hover:text-side-strong max-lg:hidden', collapsed ? 'justify-center' : 'px-2.5')}
        >
          {collapsed ? <CaretDoubleRightIcon size={16} aria-hidden="true" /> : <CaretDoubleLeftIcon size={16} aria-hidden="true" />}
          {!collapsed && <span>Restrânge</span>}
        </button>
      </aside>

      {/* La tipărire rămâne doar conținutul paginii: fără meniu, fără bara de sus și fără filtre. */}
      <div className={cn('transition-[margin] duration-200 print:!ml-0 print:!mr-0', collapsed ? 'lg:ml-[72px]' : 'lg:ml-[var(--side-w)]', rightPanel && 'xl:mr-[380px]')}>
        {/* Pe ecrane mici, linia „Date până la" coboară pe al doilea rând al barei de sus, ca să rămână vizibilă. */}
        <header className="glass-bar sticky top-[var(--banner-h,0px)] z-20 border-x-0 border-t-0 print:hidden">
          <div className="flex min-h-14 flex-wrap items-center gap-x-2 px-3 pt-2 sm:gap-x-3 sm:px-8 md:h-14 md:flex-nowrap md:pt-0">
          <button
            ref={navButton}
            type="button"
            onClick={() => setNavOpen(true)}
            aria-label="Deschide meniul"
            aria-controls={navId}
            aria-expanded={navOpen}
            className="-ml-1 grid size-10 flex-none place-items-center rounded-full text-text hover:bg-neutral-soft lg:hidden"
          >
            <ListIcon size={20} aria-hidden="true" />
          </button>
          {brands === null ? (
            <span className="h-8 w-40 rounded-lg bg-skeleton" role="status" aria-label="Se încarcă brandurile" />
          ) : brands.kind !== 'ready' ? (
            <span className="text-[13px] text-text-2" title={brands.kind === 'not_connected' ? brands.reason : brands.message}>
              {brands.kind === 'error' ? 'Nu am putut încărca brandurile' : 'Niciun spațiu de brand disponibil'}
            </span>
          ) : brandList.length === 0 ? (
            <span className="text-[13px] text-text-2">Nu ai acces la niciun spațiu de brand</span>
          ) : (
            <Menu
              label="Spațiu de brand"
              value={brandId ?? ''}
              options={brandList.map((b) => ({ value: b.id, label: b.name, hint: b.category ?? undefined }))}
              onSelect={onBrandChange}
              footer={
                adminItems.some((i) => i.segment === 'clients') ? (
                  <NavLink to={adminPath('clients')} className="mt-1 flex items-center gap-2 border-t border-border px-3 pb-1.5 pt-2.5 text-[13px] font-medium text-accent-text hover:underline">
                    <BuildingsIcon size={15} aria-hidden="true" />
                    Clienți și site-uri
                  </NavLink>
                ) : undefined
              }
              triggerClassName="h-10 min-w-0 max-w-[50vw] rounded-full border border-border bg-surface pl-1.5 pr-3.5 text-[14px] font-semibold hover:border-border-strong sm:max-w-none"
              trigger={
                <>
                  <BrandMark name={current?.name ?? '?'} domain={current?.domain} size="sm" />
                  <span className="truncate">{current?.name ?? 'Alege brandul'}</span>
                </>
              }
            />
          )}
          <span className="flex-1" />
          {/* Proveniența (până când sunt datele, ultimul refresh) e informație de sincronizare: doar pentru agenție (decizia AH). */}
          {isAgencyRole(user.role) && (
            <p className="order-last basis-full pb-2 text-[11.5px] text-text-2 md:order-none md:basis-auto md:pb-0 md:text-[12px]">
              {/* Linia duce la „Starea datelor” a brandului ales (decizia AY), unde stă detaliul pe fiecare canal. */}
              <SyncLine to={brandId ? { pathname: brandPath(brandId, 'sources'), search } : null}>
                {dataAsOf || lastRefreshAt ? (
                  <>
                    {dataAsOf && (
                      <>
                        Date până la <span className="font-mono text-[11.5px] text-text">{formatDate(dataAsOf)}</span>
                      </>
                    )}
                    {dataAsOf && lastRefreshAt && <span aria-hidden="true"> · </span>}
                    {lastRefreshAt && (
                      <>
                        Ultimul refresh <span className="text-text">{formatRelative(lastRefreshAt, now)}</span>
                      </>
                    )}
                  </>
                ) : (
                  'Nicio sursă nu a importat date încă'
                )}
              </SyncLine>
            </p>
          )}
          <button type="button" onClick={toggleTheme} aria-label={themeLabel} title={themeLabel} className="grid size-10 flex-none place-items-center rounded-full text-text hover:bg-neutral-soft md:size-9">
            {theme === 'dark' ? <SunIcon size={18} aria-hidden="true" /> : <MoonIcon size={18} aria-hidden="true" />}
          </button>
          <UserMenu user={user} roleSwitcher={roleSwitcher} onSignOut={onSignOut} />
          </div>
          <ScrollWave />
        </header>

        <main id="main" tabIndex={-1} className="flex max-w-[1384px] flex-col gap-5 px-4 pb-14 pt-6 outline-none sm:px-8 sm:pb-[72px] sm:pt-[34px]">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div className="min-w-0 flex-1 basis-80">
              {eyebrow && <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.16em] text-accent-text">{eyebrow}</p>}
              <h1 className="font-display text-[34px] leading-[1.05] md:text-[44px]">{title}</h1>
              {subtitle && <p className="mt-2.5 max-w-[68ch] text-[15px] leading-normal text-text-2 sm:text-[17px]">{subtitle}</p>}
            </div>
            {actions}
          </div>
          {filterBar && <div className="print:hidden">{filterBar}</div>}
          {current?.is_demo && <DemoDataNote />}
          <AudienceProvider agency={isAgencyRole(user.role)}>
            <MissingDataProvider showReason={isAgencyRole(user.role)}>{children}</MissingDataProvider>
          </AudienceProvider>
        </main>
      </div>
      {rightPanel && (
        <>
          {/* Pe ecrane late sidebarul stă lângă conținut; pe cele înguste îl acoperă, cu fundal pe care apeși ca să-l închizi. */}
          <div data-testid="panel-scrim" aria-hidden="true" className="fixed inset-x-0 bottom-0 top-[var(--banner-h,0px)] z-[35] xl:hidden print:hidden" style={{ background: 'var(--scrim)' }} onClick={rightPanel.onClose} />
          <div ref={rightPanel.ref} tabIndex={-1} className="glass-strong fixed bottom-0 right-0 top-[var(--banner-h,0px)] z-40 flex w-[min(380px,100vw)] flex-col border-y-0 border-r-0 outline-none xl:z-30 print:hidden" />
        </>
      )}
    </div>
  )
}
