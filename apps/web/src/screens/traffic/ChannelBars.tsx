import type { ProviderResult, TrafficChannels } from '../../contracts'
import type { AsyncState } from '../../data/useAsync'
import { formatInteger, formatMetricValue } from '../../lib/format'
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
          const max = shown[0]!.sessions
          return (
            <div className="flex flex-col gap-2.5">
              <ul aria-label="Sesiuni pe canale" className="flex flex-col gap-1">
                {shown.map((c) => {
                  const share = formatMetricValue(c.share_pct, 'percent')
                  return (
                    <li key={c.channel} data-testid="channel-bar" className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto] items-center gap-2.5 py-1 text-[13px]">
                      <span className="truncate" title={c.channel}>{c.channel}</span>
                      <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-neutral-soft">
                        {/* Un canal cu sesiuni rămâne vizibil și lângă unul de o sută de ori mai mare. */}
                        {c.sessions > 0 && <span className="block h-full min-w-[3px] rounded-full bg-accent" style={{ width: `${max > 0 ? (c.sessions / max) * 100 : 0}%` }} />}
                      </span>
                      <span className="whitespace-nowrap text-right tabular-nums">
                        {formatInteger(c.sessions)}
                        {share && <span className="ml-1.5 text-[12px] text-text-2">{share}</span>}
                      </span>
                    </li>
                  )
                })}
              </ul>
              {rows.length > shown.length && <p className="text-[12px] leading-snug text-text-2">Primele {shown.length} canale după sesiuni. Toate cele {rows.length} sunt în tabelul „Canale”.</p>}
            </div>
          )
        }}
      </Resolved>
    </Section>
  )
}
