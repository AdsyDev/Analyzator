import { useState } from 'react'
import type { Brand, QueryContext, SearchFilters } from '../../contracts'
import { useProviders } from '../../data/DataProvidersContext'
import { ctxKey, useDefinitions, useMetrics, useTrends } from '../../data/hooks'
import { useAsync } from '../../data/useAsync'
import { adminPath } from '../../lib/navigation'
import { useLayout } from '../../routing/AppLayout'
import { EvidenceHost, type EvidenceTarget } from '../shared/EvidenceHost'
import { KpiGrid } from '../shared/KpiGrid'
import { BrandSplit } from './BrandSplit'
import { ContentGaps } from './ContentGaps'
import { KeywordTable } from './KeywordTable'
import { LandingPages } from './LandingPages'
import { RankDistribution } from './RankDistribution'
import { SearchClicksChart } from './SearchClicksChart'
import { SearchQueries } from './SearchQueries'
import { ShareOfSearch } from './ShareOfSearch'
import { SEO_KPI_KEYS, SEO_KPI_SLOTS } from './slots'

export function seoFiltersFrom(ctx: QueryContext): SearchFilters {
  const t = ctx.filters.kw
  return { keywordType: t === 'brand' || t === 'nonbrand' ? t : null }
}

/**
 * SEO și Search (spec cap. 14). KPI-urile vin din registru (toate cheile există); listele (keywords, landing
 * pages, content gaps) vin din provider, cu stările lor proprii. Din macheta din decembrie 2026 (decizia AM): cardul
 * „Poziția medie”, graficul de clickuri cu perioada de comparație, distribuția pozițiilor și interogările de top; din
 * etapa 5 (decizia BA): cota de căutare și împărțirea clickurilor între căutări de brand și căutări generice.
 */
export function SeoPage() {
  const { brand, ctx, user } = useLayout()
  if (!brand || !ctx) return null
  return <SeoContent brand={brand} ctx={ctx} canManageSources={user.role === 'agency_admin'} agency={user.role !== 'client_viewer'} />
}

function SeoContent({ brand, ctx, canManageSources, agency }: { brand: Brand; ctx: QueryContext; canManageSources: boolean; agency: boolean }) {
  const providers = useProviders()
  const [target, setTarget] = useState<EvidenceTarget | null>(null)
  const f = seoFiltersFrom(ctx)
  const key = ctxKey(ctx)

  const metrics = useMetrics(ctx, SEO_KPI_KEYS)
  const { byKey, loaded: registryLoaded } = useDefinitions(SEO_KPI_KEYS)
  // Aceeași cerere hrănește liniile din carduri și graficul de clickuri (cheile lui sunt printre cele ale cardurilor).
  const sparks = useTrends(ctx, SEO_KPI_KEYS, { comparison: true })
  const keywords = useAsync(() => providers.search.keywords(ctx, f), [providers, key])
  const pages = useAsync(() => providers.search.landingPages(ctx), [providers, key])
  const gaps = useAsync(() => providers.search.contentGaps(ctx), [providers, key])
  const queries = useAsync(() => providers.search.queries(ctx), [providers, key])
  const distribution = useAsync(() => providers.search.rankDistribution(ctx), [providers, key])
  const share = useAsync(() => providers.search.shareOfSearch(ctx), [providers, key])
  const split = useAsync(() => providers.search.brandSplit(ctx), [providers, key])

  return (
    <div className="flex flex-col gap-5">
      <KpiGrid className="grid grid-cols-1 gap-2.5 sm:gap-4 md:grid-cols-2 xl:grid-cols-4" slots={SEO_KPI_SLOTS} page="Căutări și SEO" metrics={metrics.state} definitions={byKey} registryLoaded={registryLoaded} trends={sparks.state} onRetry={metrics.reload} onOpen={setTarget} />
      <div className="az-grid az-pair">
        <SearchClicksChart ctx={ctx} trends={sparks.state} onRetry={sparks.reload} className="az-s7" />
        <RankDistribution state={distribution.state} onRetry={distribution.reload} className="az-s5" />
      </div>
      <div className="az-grid az-pair">
        <ShareOfSearch state={share.state} onRetry={share.reload} showReasons={agency} termsHref={canManageSources ? `${adminPath('config')}#brand-terms` : null} className="az-s6" />
        <BrandSplit state={split.state} onRetry={split.reload} className="az-s6" />
      </div>
      <KeywordTable state={keywords.state} onRetry={keywords.reload} />
      <SearchQueries state={queries.state} onRetry={queries.reload} />
      <LandingPages state={pages.state} onRetry={pages.reload} />
      <ContentGaps brandName={brand.name} state={gaps.state} onRetry={gaps.reload} />
      <EvidenceHost brand={brand} target={target} onClose={() => setTarget(null)} canManageSources={canManageSources} />
    </div>
  )
}
