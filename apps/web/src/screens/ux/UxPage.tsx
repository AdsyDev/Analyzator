import type { Brand, QueryContext } from '../../contracts'
import { useProviders } from '../../data/DataProvidersContext'
import { ctxKey, useDefinitions, useMetrics } from '../../data/hooks'
import { useAsync } from '../../data/useAsync'
import { useLayout } from '../../routing/AppLayout'
import { BehaviorSection } from './BehaviorSection'
import { FrustrationPages } from './FrustrationPages'
import { FrustrationTrend } from './FrustrationTrend'
import { CLARITY_KEYS } from './slots'

/**
 * Experiența pe site (E-1, varianta a; macheta din decembrie 2026, decizia AP): indicatorii de comportament din registru,
 * pe dispozitiv, evoluția semnelor de frustrare pe săptămâni și paginile cu cele mai multe semne. Fiecare secțiune are
 * stările ei (sursă neconectată, colectare cu probleme, perioadă fără date).
 */
export function UxPage() {
  const { brand, ctx, user } = useLayout()
  if (!brand || !ctx) return null
  return <UxContent brand={brand} ctx={ctx} canManageSources={user.role === 'agency_admin'} />
}

function UxContent({ brand, ctx, canManageSources }: { brand: Brand; ctx: QueryContext; canManageSources: boolean }) {
  const providers = useProviders()
  const key = ctxKey(ctx)
  const metrics = useMetrics(ctx, CLARITY_KEYS)
  const { byKey } = useDefinitions(CLARITY_KEYS)
  const clarity = useAsync(() => providers.traffic.clarityDevices(ctx), [providers, key])
  const trend = useAsync(() => providers.traffic.uxTrend(ctx), [providers, key])
  const pages = useAsync(() => providers.traffic.uxPages(ctx), [providers, key])
  const sources = useAsync(() => providers.sources.statuses(brand.id), [providers, brand.id])

  const items = metrics.state.status === 'done' ? metrics.state.value.items : []
  const clarityStatus = sources.state.status === 'done' && sources.state.value.kind === 'ready' ? (sources.state.value.data.find((s) => s.provider === 'clarity') ?? null) : null

  return (
    <div className="flex flex-col gap-5">
      <div className="az-grid az-pair">
        <BehaviorSection devices={clarity.state} items={items} definitions={byKey} source={clarityStatus} canManageSources={canManageSources} onRetry={clarity.reload} className="az-s7" />
        <FrustrationTrend state={trend.state} onRetry={trend.reload} className="az-s5" />
      </div>
      <FrustrationPages state={pages.state} onRetry={pages.reload} />
    </div>
  )
}
