import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from '@phosphor-icons/react'
import type { ProviderResult, TrafficChannel, TrafficChannels } from '../../contracts'
import { SortableTable, type Column } from '../../components/ui/SortableTable'
import type { AsyncState } from '../../data/useAsync'
import { cn } from '../../lib/cn'
import { changeDirection, formatInteger, formatMetricValue, formatRelativeChange } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { useExportName } from '../shared/useExportName'

const num = (v: number | null) => (v === null ? <span className="text-text-3">Fără date</span> : formatInteger(v))

function Change({ value }: { value: number | null }) {
  if (value === null) return <span className="text-text-3" title="Fără comparație">—</span>
  if (changeDirection(value) === 'flat') return <span className="inline-flex items-center gap-1 text-text-2"><MinusIcon size={12} aria-hidden="true" />0 %</span>
  const up = value > 0
  return (
    <span className={cn('inline-flex items-center gap-1 font-semibold', up ? 'text-pos-text' : 'text-neg-text')}>
      {up ? <ArrowUpIcon size={12} weight="bold" aria-hidden="true" /> : <ArrowDownIcon size={12} weight="bold" aria-hidden="true" />}
      {formatRelativeChange(value)}
      <span className="sr-only">{up ? ' creștere' : ' scădere'}</span>
    </span>
  )
}

/** Ponderea trimisă de server, cu o bară de aceeași lungime (0-100 %) lângă cifră. */
function Share({ value }: { value: number | null }) {
  const text = formatMetricValue(value, 'percent')
  if (value === null || text === null) return <span className="text-text-3">Fără date</span>
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span aria-hidden="true" data-testid="share-bar" className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-neutral-soft sm:block">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
      </span>
      <span className="tabular-nums">{text}</span>
    </span>
  )
}

const columns: Column<TrafficChannel>[] = [
  { key: 'channel', header: 'Canal', sortValue: (c) => c.channel, render: (c) => <span className="font-medium">{c.channel}</span> },
  { key: 'sessions', header: 'Sesiuni', align: 'right', sortValue: (c) => c.sessions, render: (c) => num(c.sessions) },
  { key: 'share', header: 'Pondere', align: 'right', sortValue: (c) => c.share_pct, render: (c) => <Share value={c.share_pct} /> },
  { key: 'change', header: 'Variație', align: 'right', sortValue: (c) => c.change_pct, render: (c) => <Change value={c.change_pct} /> },
  { key: 'engagement', header: 'Implicare', align: 'right', sortValue: (c) => c.engagement_rate, render: (c) => formatMetricValue(c.engagement_rate, 'percent') ?? <span className="text-text-3">Fără date</span> },
  { key: 'key_events', header: 'Evenimente cheie', align: 'right', sortValue: (c) => c.key_events, render: (c) => num(c.key_events) },
]

interface Props {
  state: AsyncState<ProviderResult<TrafficChannels>>
  onRetry: () => void
  deviceLabel: string | null
}

export function ChannelsSection({ state, onRetry, deviceLabel }: Props) {
  const exportName = useExportName('canale')
  return (
    <Section
      id="channels"
      title="Canale"
      description={deviceLabel ? `Filtrat pe dispozitiv: ${deviceLabel}. Indicatorii de sus rămân pe toate dispozitivele.` : 'Sesiunile pe grupuri de canale, cu pondere și variație față de perioada de comparație.'}
    >
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă canalele" skeletonClass="h-64">
        {(d) => <SortableTable caption="Canale" exportFileName={exportName} columns={columns} rows={d.channels} rowKey={(c) => c.channel} pageSize={10} emptyText="Niciun canal cu date în perioada aleasă." />}
      </Resolved>
    </Section>
  )
}
