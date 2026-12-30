import type { DiseaseSection, IntelligenceType, Role } from '../contracts'

export interface NavItem {
  /** Segmentul din URL: `/brands/:brandId/<segment>` sau `/admin/<segment>`. */
  segment: string
  label: string
  icon: string
  /** Submeniu: segmentul modulului sub care apare (de ex. Farmacovigilență sub Listening). */
  parent?: string
  /** Doar pentru aceste roluri; fără listă, pentru toți. UI-ul ascunde și redirecționează; RLS rămâne autoritatea. */
  roles?: readonly Role[]
}

export interface AdminNavItem extends NavItem {
  /** Rolurile care accesează pagina. UI-ul ascunde și redirecționează; RLS rămâne autoritatea. */
  roles: readonly Role[]
}

/**
 * Grupurile meniului: cele șase straturi ale serviciului (decizia AJ-5, `05-mapare-ecrane.md`), plus „Administrare”, unde
 * stă ecranul de brand „Starea datelor” (decizia AY) lângă paginile de administrare. Rutele nu se schimbă.
 */
export type NavGroupId = 'summary' | 'visibility' | 'site' | 'patient' | 'communication' | 'market' | 'decisions' | 'admin'

export const NAV_GROUPS: ReadonlyArray<{ id: NavGroupId; label: string }> = [
  { id: 'summary', label: 'Sinteză' },
  { id: 'visibility', label: 'Vizibilitate' },
  { id: 'site', label: 'Site' },
  { id: 'patient', label: 'Pacient' },
  { id: 'communication', label: 'Comunicare' },
  { id: 'market', label: 'Piață' },
  { id: 'decisions', label: 'Decizii' },
  { id: 'admin', label: 'Administrare' },
]

export interface BrandNavItem extends NavItem {
  group: NavGroupId
}

/** Modulele de brand, în ordinea meniului: pe grupuri, cu submeniurile imediat după părinte. */
export const BRAND_NAV: readonly BrandNavItem[] = [
  { segment: 'overview', label: 'Imagine de ansamblu', icon: 'SquaresFour', group: 'summary' },
  { segment: 'ai', label: 'Vizibilitate în AI', icon: 'ChatCircleText', group: 'visibility' },
  { segment: 'seo', label: 'Căutări și SEO', icon: 'MagnifyingGlass', group: 'visibility' },
  { segment: 'indexing', label: 'Indexare și crawling', icon: 'ListMagnifyingGlass', group: 'visibility' },
  { segment: 'traffic', label: 'Trafic și conversii', icon: 'ChartLineUp', group: 'site' },
  { segment: 'ux', label: 'Experiența pe site', icon: 'CursorClick', group: 'site' },
  { segment: 'social', label: 'Social media', icon: 'UsersThree', group: 'communication' },
  { segment: 'listening', label: 'Social listening', icon: 'Ear', group: 'communication' },
  // Jurnalul PV e doar pentru agency_admin (B7-14, brief cap. 6); clientul nu îl vede.
  { segment: 'pharmacovigilance', label: 'Farmacovigilență', icon: 'FirstAidKit', parent: 'listening', roles: ['agency_admin'], group: 'communication' },
  { segment: 'paid', label: 'Paid media', icon: 'MegaphoneSimple', group: 'communication' },
  { segment: 'competition', label: 'Competiție', icon: 'Scales', group: 'market' },
  { segment: 'insights', label: 'Analize și acțiuni', icon: 'Notebook', group: 'decisions' },
  { segment: 'reports', label: 'Rapoarte', icon: 'FileText', group: 'decisions' },
  { segment: 'assistant', label: 'AdSy AI', icon: 'Sparkle', group: 'decisions' },
  // Starea datelor (decizia AY): informații despre sincronizare, deci doar echipa agenției (deciziile AH și AV).
  { segment: 'sources', label: 'Starea datelor', icon: 'PlugsConnected', group: 'admin', roles: ['agency_admin', 'strategist', 'account'] },
  // Clasificarea domeniilor citate în răspunsurile AI (decizia AZ): întreținută de agenție; account-ul o vede, fără să o schimbe.
  { segment: 'domains', label: 'Domenii citate', icon: 'Tag', group: 'admin', roles: ['agency_admin', 'strategist', 'account'] },
]

/** Paginile unui spațiu Disease intelligence (decizia CJ): secțiunile raportului, aceleași pentru toate rolurile. */
export const DISEASE_NAV: ReadonlyArray<BrandNavItem & { segment: DiseaseSection }> = [
  { segment: 'overview', label: 'Imagine de ansamblu', icon: 'SquaresFour', group: 'summary' },
  { segment: 'searches', label: 'Căutări în Google', icon: 'MagnifyingGlass', group: 'visibility' },
  { segment: 'ai-answers', label: 'Răspunsurile Google și AI', icon: 'ChatCircleText', group: 'visibility' },
  { segment: 'conversations', label: 'Pacienți și aparținători', icon: 'UsersThree', group: 'patient' },
  { segment: 'journey', label: 'Traseul pacientului', icon: 'Path', group: 'patient' },
  { segment: 'language', label: 'Harta semantică', icon: 'Translate', group: 'patient' },
  { segment: 'press', label: 'Ce s-a publicat', icon: 'Newspaper', group: 'communication' },
  { segment: 'proposal', label: 'Propunerea', icon: 'Lightbulb', group: 'decisions' },
]

/** Modulele de brand vizibile pentru un rol, în ordinea meniului (submeniurile imediat după părinte). */
export const brandNavFor = (role: Role): BrandNavItem[] => BRAND_NAV.filter((i) => !i.roles || i.roles.includes(role))
/** Aceleași module, pe grupuri, după tipul spațiului; un grup fără niciun modul vizibil pentru rol nu apare. */
export const brandNavGroupsFor = (role: Role, type: IntelligenceType = 'brand'): Array<{ id: NavGroupId; label: string; items: BrandNavItem[] }> => {
  const items = type === 'disease' ? DISEASE_NAV : brandNavFor(role)
  return NAV_GROUPS.map((g) => ({ ...g, items: items.filter((i) => i.group === g.id) })).filter((g) => g.items.length > 0)
}
export const canAccessBrandModule = (role: Role, segment: string): boolean => {
  const item = BRAND_NAV.find((i) => i.segment === segment)
  return !item?.roles || item.roles.includes(role)
}

/**
 * Spec cap. 28: clienții, brandurile, invitațiile, sursele și drepturile sunt ale lui Agency admin;
 * `docs/design/screens.md`: sursele (în pagina fiecărui site) sunt doar pentru `agency_admin`. Strategist și account lucrează cu datele
 * și analizele brandurilor alocate, nu cu Administrarea.
 */
const ADMIN_ONLY: readonly Role[] = ['agency_admin']

export const ADMIN_NAV: readonly AdminNavItem[] = [
  { segment: 'clients', label: 'Clienți și site-uri', icon: 'Buildings', roles: ADMIN_ONLY },
  { segment: 'users', label: 'Utilizatori', icon: 'UserList', roles: ADMIN_ONLY },
  { segment: 'config', label: 'Configurare', icon: 'SlidersHorizontal', roles: ADMIN_ONLY },
]

export const adminItemsFor = (role: Role): AdminNavItem[] => ADMIN_NAV.filter((i) => i.roles.includes(role))
export const canAccessAdmin = (role: Role, segment: string): boolean => adminItemsFor(role).some((i) => i.segment === segment)

export const ROLE_LABELS: Record<Role, string> = {
  agency_admin: 'Agenție, administrator',
  strategist: 'Agenție, strategist',
  account: 'Agenție, account',
  client_viewer: 'Client, cititor',
}

/** Portofoliul: toate brandurile permise utilizatorului, pe aceeași perioadă. */
export const PORTFOLIO_PATH = '/portfolio'
export const brandPath = (brandId: string, segment: string) => `/brands/${brandId}/${segment}`
export const adminPath = (segment: string) => `/admin/${segment}`
/** Pagina unui site în Administrare: detaliile și sursele lui. */
export const sitePath = (brandId: string) => `/admin/clients/${brandId}`
