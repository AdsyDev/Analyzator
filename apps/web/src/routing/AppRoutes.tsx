import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import { DISEASE_SECTIONS, isDiseaseBrand } from '../contracts'
import { BRAND_NAV, canAccessAdmin, canAccessBrandModule, adminItemsFor, brandPath } from '../lib/navigation'
import { AppLayout, useLayout } from './AppLayout'
import { LoginPage } from './LoginPage'
import { ADMIN_MODULES, moduleFor } from './modules'
import { AdminPlaceholder, NotFoundPage } from './pages'
import { RequireAuth } from './RequireAuth'
import { ClientsPage } from '../screens/admin/ClientsPage'
import { ConfigPage } from '../screens/admin/ConfigPage'
import { SitePage, SourcesRedirect } from '../screens/admin/SitePage'
import { UsersPage } from '../screens/admin/UsersPage'
import { DiseasePage } from '../screens/disease/DiseasePage'
import { IndexingPage } from '../screens/indexing/IndexingPage'
import { InsightsPage } from '../screens/insights/InsightsPage'
import { AiPage } from '../screens/ai/AiPage'
import { AssistantPage } from '../screens/assistant/AssistantPage'
import { CompetitionPage } from '../screens/competition/CompetitionPage'
import { ListeningPage } from '../screens/listening/ListeningPage'
import { PharmacovigilancePage } from '../screens/listening/PharmacovigilancePage'
import { OverviewPage } from '../screens/overview/OverviewPage'
import { PaidPage } from '../screens/paid/PaidPage'
import { PortfolioPage } from '../screens/portfolio/PortfolioPage'
import { ReportsPage } from '../screens/reports/ReportsPage'
import { SeoPage } from '../screens/seo/SeoPage'
import { SocialPage } from '../screens/social/SocialPage'
import { DataStatusPage } from '../screens/sources/DataStatusPage'
import { DomainTypesPage } from '../screens/domains/DomainTypesPage'
import { TrafficPage } from '../screens/traffic/TrafficPage'
import { UxPage } from '../screens/ux/UxPage'

/** `/`: spre Overview-ul ultimului brand permis (sau al primului). Fără brand permis, AppLayout arată mesajul. */
function HomeRedirect() {
  const { homeBrandId } = useLayout()
  return homeBrandId ? <Navigate to={brandPath(homeBrandId, 'overview')} replace /> : null
}

function BrandIndexRedirect() {
  const { brandId } = useParams()
  return <Navigate to={brandPath(brandId ?? '', 'overview')} replace />
}

function BrandModulePage() {
  const { segment } = useParams()
  const { brand, user } = useLayout()
  if (!segment || !brand) return <NotFoundPage />
  const type = isDiseaseBrand(brand) ? 'disease' : 'brand'
  const module = moduleFor(type, segment)
  // Pagina există, dar la celălalt tip de spațiu (decizia CJ): spre Imaginea de ansamblu a spațiului.
  if (!module) return moduleFor(type === 'disease' ? 'brand' : 'disease', segment) ? <Navigate to={brandPath(brand.id, 'overview')} replace /> : <NotFoundPage />
  if (type === 'disease') {
    const section = DISEASE_SECTIONS.find((s) => s === module.segment)
    return section ? <DiseasePage segment={section} /> : <NotFoundPage />
  }
  // Modul restrâns la un rol (Farmacovigilență: doar agency_admin; Starea datelor: doar agenția): spre modulul părinte
  // sau spre Imagine de ansamblu, fără să confirmi pagina.
  if (!canAccessBrandModule(user.role, module.segment)) {
    const parent = BRAND_NAV.find((i) => i.segment === module.segment)?.parent ?? 'overview'
    return <Navigate to={brandPath(brand.id, parent)} replace />
  }
  // Ecranele construite înlocuiesc placeholder-ul; restul (UI-3…UI-6) rămân pe starea reală a surselor.
  if (module.segment === 'overview') return <OverviewPage />
  if (module.segment === 'ai') return <AiPage />
  if (module.segment === 'seo') return <SeoPage />
  if (module.segment === 'indexing') return <IndexingPage />
  if (module.segment === 'traffic') return <TrafficPage />
  if (module.segment === 'ux') return <UxPage />
  if (module.segment === 'paid') return <PaidPage />
  if (module.segment === 'social') return <SocialPage />
  if (module.segment === 'listening') return <ListeningPage />
  if (module.segment === 'pharmacovigilance') return <PharmacovigilancePage />
  if (module.segment === 'competition') return <CompetitionPage />
  if (module.segment === 'insights') return <InsightsPage />
  if (module.segment === 'reports') return <ReportsPage />
  if (module.segment === 'assistant') return <AssistantPage />
  if (module.segment === 'sources') return <DataStatusPage />
  if (module.segment === 'domains') return <DomainTypesPage />
  return <NotFoundPage />
}

/**
 * Administrare: doar rolurile din `ADMIN_NAV`. Clientul (și orice rol fără acces) e redirecționat,
 * fără să afle dacă pagina există. Autoritatea rămâne RLS; garda e doar comoditate de interfață.
 */
function AdminModulePage() {
  const { segment } = useParams()
  const { user } = useLayout()
  const module = segment ? ADMIN_MODULES[segment] : undefined
  // Vechea pagină Surse (și ținta întoarcerii OAuth): sursele stau acum în pagina fiecărui site.
  if (segment === 'sources') return canAccessAdmin(user.role, 'clients') ? <SourcesRedirect /> : <Navigate to="/" replace />
  // Fără acces la Administrare (sau la această pagină): redirect, fără să confirmi dacă pagina există.
  if (adminItemsFor(user.role).length === 0 || (module && !canAccessAdmin(user.role, module.segment))) return <Navigate to="/" replace />
  if (module?.segment === 'clients') return <ClientsPage />
  if (module?.segment === 'users') return <UsersPage />
  if (module?.segment === 'config') return <ConfigPage />
  return module ? <AdminPlaceholder module={module} /> : <NotFoundPage />
}

/** Pagina unui site: aceeași gardă ca „Clienți și site-uri”. */
function AdminSitePage() {
  const { user } = useLayout()
  if (!canAccessAdmin(user.role, 'clients')) return <Navigate to="/" replace />
  return <SitePage />
}

function AdminIndexRedirect() {
  const { user } = useLayout()
  const first = adminItemsFor(user.role)[0]
  return <Navigate to={first ? `/admin/${first.segment}` : '/'} replace />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route index element={<HomeRedirect />} />
          <Route path="portfolio" element={<PortfolioPage />} />
          <Route path="brands/:brandId" element={<BrandIndexRedirect />} />
          <Route path="brands/:brandId/:segment" element={<BrandModulePage />} />
          <Route path="admin" element={<AdminIndexRedirect />} />
          <Route path="admin/:segment" element={<AdminModulePage />} />
          <Route path="admin/clients/:brandId" element={<AdminSitePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  )
}
