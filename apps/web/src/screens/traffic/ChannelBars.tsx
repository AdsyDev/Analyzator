import type { ProviderResult, TrafficChannels } from '../../contracts'
import type { AsyncState } from '../../data/useAsync'
import { formatInteger, formatMetricValue } from '../../lib/format'
import { BarList } from '../shared/BarList'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

/** Câte canale încap în card; restul rămân în tabelul „Canale”. */
const MAX_BARS = 7

interface Props {
  state: AsyncState<ProviderResult<TrafficChannels>>
  onRetry: () => void
  deviceLabel: string | null
  className?: string
}

/**
 * „Sesiuni pe canale”: aceleași rânduri ca tabelul „Canale”, ca bare. Lungimea barei e scara graficului (cel mai mare
 * canal umple lățimea); numărul de sesiuni și ponderea sunt cele trimise de server.
 */
export function ChannelBars({ state, onRetry, deviceLabel, className }: Props) {
  return (
    <Section id="channel-bars" title="Sesiuni pe canale" description={deviceLabel ? `Pe grupuri de canale, filtrat pe dispozitiv: ${deviceLabel}.` : 'Sesiunile, pe grupuri de canale.'} className={className}>
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă sesiunile pe canale" skeletonClass="h-64">
        {(d) => {
          const rows = d.channels.flatMap((c) => (c.sessions === null ? [] : [{ ...c, sessions: c.sessions }])).sort((a, b) => b.sessions - a.sessions || a.channel.localeCompare(b.channel, 'ro'))
          if (rows.length === 0) return <p className="text-[13.5px] text-text-2">Niciun canal cu date în perioada aleasă.</p>
          const shown = rows.slice(0, MAX_BARS)
          return (
            <div className="flex flex-col gap-2.5">
              <BarList label="Sesiuni pe canale" testId="channel-bar" format={formatInteger} items={shown.map((c) => ({ key: c.channel, label: c.channel, value: c.sessions, detail: formatMetricValue(c.share_pct, 'percent') }))} />
              {rows.length > shown.length && <p className="text-[12px] leading-snug text-text-2">Primele {shown.length} canale după sesiuni. Toate cele {rows.length} sunt în tabelul „Canale”.</p>}
            </div>
          )
        }}
      </Resolved>
    </Section>
  )
}
