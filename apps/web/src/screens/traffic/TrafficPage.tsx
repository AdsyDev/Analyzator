import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { Brand, Device, QueryContext } from '../../contracts'
import { DEVICES } from '../../contracts'
import { useProviders } from '../../data/DataProvidersContext'
import { ctxKey, useDefinitions, useMetrics, useTrends } from '../../data/hooks'
import { useAsync } from '../../data/useAsync'
import { brandPath } from '../../lib/navigation'
import { sharedSearch } from '../../lib/period'
import { useLayout } from '../../routing/AppLayout'
import { DEVICE_FILTER } from '../../routing/modules'
import { EvidenceHost, type EvidenceTarget } from '../shared/EvidenceHost'
import { KpiGrid } from '../shared/KpiGrid'
import { AiReferralsSection } from './AiReferralsSection'
import { AiWeeksChart } from './AiWeeksChart'
import { ChannelBars } from './ChannelBars'
import { ChannelsSection } from './ChannelsSection'
import { DevicesSection } from './DevicesSection'
import { FunnelSection } from './FunnelSection'
import { SessionsChart } from './SessionsChart'
import { TRAFFIC_KPI_KEYS, TRAFFIC_KPI_SLOTS } from './slots'
import { TrackingSection } from './TrackingSection'

export function deviceFrom(ctx: QueryContext): Device | null {
  const d = ctx.filters.device
  return (DEVICES as readonly string[]).includes(d ?? '') ? (d as Device) : null
}

/**
 * Trafic și conversii (spec cap. 16, macheta din decembrie 2026, deciziile AN și BD): KPI din registru, sesiuni pe zi cu
 * comparație, dispozitive, canale (bare și tabel, filtrabile pe dispozitiv), treptele de la vizită la acțiune, vizitele din asistenții AI pe săptămâni și pe sursă,
 * calitatea măsurării. Comportamentul pe site are meniul lui (E-1). Fiecare secțiune are stările ei.
 */
export function TrafficPage() {
  const { brand, ctx, user } = useLayout()
  if (!brand || !ctx) return null
  return <TrafficContent brand={brand} ctx={ctx} canManageSources={user.role === 'agency_admin'} />
}

function TrafficContent({ brand, ctx, canManageSources }: { brand: Brand; ctx: QueryContext; canManageSources: boolean }) {
  const providers = useProviders()
  const [params] = useSearchParams()
  const [target, setTarget] = useState<EvidenceTarget | null>(null)
  const device = deviceFrom(ctx)
  const key = ctxKey(ctx)

  const metrics = useMetrics(ctx, TRAFFIC_KPI_KEYS)
  const { byKey, loaded: registryLoaded } = useDefinitions(TRAFFIC_KPI_KEYS)
  const sparks = useTrends(ctx, TRAFFIC_KPI_KEYS, { comparison: true })
  const channels = useAsync(() => providers.traffic.channels(ctx, device), [providers, key])
  const referrals = useAsync(() => providers.traffic.aiReferrals(ctx), [providers, key])
  const referralWeeks = useAsync(() => providers.traffic.aiReferralWeeks(ctx), [providers, key])
  const devices = useAsync(() => providers.traffic.devices(ctx, device), [providers, key])
  const tracking = useAsync(() => providers.traffic.trackingQuality(ctx), [providers, key])
  const deviceLabel = device ? (DEVICE_FILTER.options.find((o) => o.value === device)?.label ?? device) : null

  return (
    <div className="flex flex-col gap-5">
      <KpiGrid slots={TRAFFIC_KPI_SLOTS} page="Trafic și conversii" metrics={metrics.state} definitions={byKey} registryLoaded={registryLoaded} trends={sparks.state} onRetry={metrics.reload} onOpen={setTarget} />
      <div className="az-grid az-pair">
        <SessionsChart ctx={ctx} trends={sparks.state} onRetry={sparks.reload} deviceLabel={deviceLabel} className="az-s8" />
        <DevicesSection state={devices.state} onRetry={devices.reload} deviceLabel={deviceLabel} className="az-s4" />
      </div>
      <div className="az-grid az-pair">
        <ChannelBars state={channels.state} onRetry={channels.reload} deviceLabel={deviceLabel} className="az-s6" />
        <FunnelSection state={devices.state} onRetry={devices.reload} deviceLabel={deviceLabel} className="az-s6" />
      </div>
      <ChannelsSection state={channels.state} onRetry={channels.reload} deviceLabel={deviceLabel} />
      <div className="az-grid az-pair">
        <AiWeeksChart state={referralWeeks.state} onRetry={referralWeeks.reload} className="az-s7" />
        <AiReferralsSection state={referrals.state} onRetry={referrals.reload} className="az-s5" />
      </div>
      <TrackingSection state={tracking.state} onRetry={tracking.reload} />
      <p className="text-[12.5px] text-text-2">
        Comportamentul vizitatorilor pe site (clickuri repetate, clickuri fără efect, întoarceri rapide, derulare) e în{' '}
        <Link to={{ pathname: brandPath(brand.id, 'ux'), search: sharedSearch(params) }} className="font-medium text-accent-text underline-offset-2 hover:underline">
          Experiența pe site
        </Link>
        .
      </p>
      <EvidenceHost brand={brand} target={target} onClose={() => setTarget(null)} canManageSources={canManageSources} />
    </div>
  )
}
