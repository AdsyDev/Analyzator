import type { PaidBreakdown, PaidCampaign, ProviderResult } from '../../contracts'
import { SortableTable, type Column } from '../../components/ui/SortableTable'
import type { AsyncState } from '../../data/useAsync'
import { formatCurrency, formatInteger, formatMetricValue } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { useExportName } from '../shared/useExportName'
import { PLATFORM } from './PaidTable'

const dash = <span className="text-text-3">Fără date</span>
const n = (v: number | null) => (v === null ? dash : formatInteger(v))

/** Cu o singură monedă, ea stă în antet; cu mai multe, lângă fiecare sumă. */
function columns(currency: string | null): Column<PaidCampaign>[] {
  return [
    { key: 'campaign', header: 'Campanie', cardTitle: true, sortValue: (r) => r.campaign, render: (r) => <span className="font-medium">{r.campaign}</span> },
    { key: 'platform', header: 'Platformă', sortValue: (r) => r.platform, render: (r) => PLATFORM[r.platform] },
    { key: 'account', header: 'Cont', sortValue: (r) => r.account, render: (r) => r.account },
    { key: 'days', header: 'Zile cu date', align: 'right', sortValue: (r) => r.days, render: (r) => formatInteger(r.days) },
    { key: 'spend', header: currency ? `Cost (${currency})` : 'Cost', align: 'right', sortValue: (r) => r.spend, render: (r) => formatCurrency(r.spend, r.currency, 2) ?? dash },
    { key: 'impressions', header: 'Afișări', align: 'right', sortValue: (r) => r.impressions, render: (r) => n(r.impressions) },
    { key: 'clicks', header: 'Clickuri', align: 'right', sortValue: (r) => r.clicks, render: (r) => n(r.clicks) },
    { key: 'ctr', header: 'Rata de click', align: 'right', sortValue: (r) => r.ctr, render: (r) => formatMetricValue(r.ctr, 'percent') ?? dash },
    { key: 'cpc', header: 'Cost pe click', align: 'right', sortValue: (r) => r.cpc, render: (r) => formatCurrency(r.cpc, r.currency, 2) ?? <span className="text-text-3" title="Campania nu are clickuri în perioadă">Fără date</span> },
    { key: 'share', header: 'Pondere din cost', align: 'right', sortValue: (r) => r.share_pct, render: (r) => formatMetricValue(r.share_pct, 'percent') ?? <span className="text-text-3" title="Fără un cost total în aceeași monedă">Fără date</span> },
  ]
}

/** „Campanii, pe toată perioada” (decizia AR): un rând pe campanie, cu totalurile calculate de server. */
export function CampaignsTable({ state, onRetry }: { state: AsyncState<ProviderResult<PaidBreakdown>>; onRetry: () => void }) {
  const exportName = useExportName('campanii paid media')
  return (
    <Section id="paid-campaigns" title="Campanii, pe toată perioada" description="Câte un rând pe campanie, cu totalurile perioadei. Ratele sunt recalculate din totaluri, iar ponderea e din costul total al filtrelor alese.">
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă campaniile" skeletonClass="h-60">
        {(d) => (
          <div className="flex flex-col gap-2">
            <SortableTable
              caption="Campanii Paid media, cu totalurile perioadei"
              exportFileName={exportName}
              columns={columns(d.mixed_currency ? null : d.currency)}
              rows={d.campaigns}
              rowKey={(r) => `${r.platform}|${r.account}|${r.campaign_id}|${r.currency}`}
              pageSize={10}
              emptyText="Nicio campanie cu rânduri importate pentru filtrele și perioada alese."
            />
            {d.total_campaigns > d.campaigns.length && (
              <p className="text-[12px] text-text-2">
                Primele {formatInteger(d.campaigns.length)} campanii după cost, din {formatInteger(d.total_campaigns)}.
              </p>
            )}
          </div>
        )}
      </Resolved>
    </Section>
  )
}
