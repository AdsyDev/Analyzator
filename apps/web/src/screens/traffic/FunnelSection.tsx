import { notConnected, type ProviderResult, type TrafficDevices } from '../../contracts'
import type { AsyncState } from '../../data/useAsync'
import { formatInteger, formatMetricValue } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

interface Props {
  state: AsyncState<ProviderResult<TrafficDevices>>
  onRetry: () => void
  /** Filtrul de dispozitiv al paginii, dacă e activ: treptele sunt doar pentru el. */
  deviceLabel: string | null
  className?: string
}

interface Step {
  key: 'sessions' | 'engaged' | 'key_event'
  label: string
  help: string
  value: number | null
  /** Procent din prima treaptă, calculat de server; prima treaptă nu are. */
  pct: number | null
}

/**
 * „De la vizită la acțiune” (decizia BD): sesiuni, sesiuni cu implicare, sesiuni cu cel puțin un eveniment cheie.
 * Numerele și procentele vin de la server; lungimea barei e procentul treptei din sesiuni. O treaptă fără valoare
 * completă pe toată perioada rămâne „Fără date”, nu zero.
 */
export function FunnelSection({ state, onRetry, deviceLabel, className }: Props) {
  // Fără nicio sesiune raportată (de ex. pe dispozitivul ales), treptele nu au ce arăta: blocul dispare și pagina îl numește.
  const empty = state.status === 'done' && state.value.kind === 'ready' && state.value.data.funnel.sessions === null
  const shown: AsyncState<ProviderResult<TrafficDevices>> = empty
    ? { status: 'done', value: notConnected(deviceLabel ? `Nicio sesiune raportată pe dispozitivul ales (${deviceLabel}) în perioada aleasă.` : 'Nicio sesiune raportată pe dispozitive în perioada aleasă.') }
    : state
  return (
    <Section id="traffic-funnel" title="De la vizită la acțiune" description="Câte vizite ajung să fie cu implicare și câte se încheie cu un eveniment cheie." className={className}>
      <Resolved state={shown} onRetry={onRetry} loadingLabel="Se încarcă treptele de la vizită la acțiune" skeletonClass="h-56">
        {(d) => {
          const f = d.funnel
          const steps: Step[] = [
            { key: 'sessions', label: 'Sesiuni', help: 'Toate vizitele din perioadă.', value: f.sessions, pct: null },
            { key: 'engaged', label: 'Sesiuni cu implicare', help: 'Vizite de peste 10 secunde, cu cel puțin două pagini văzute sau cu un eveniment cheie.', value: f.engaged_sessions, pct: f.engaged_pct },
            { key: 'key_event', label: 'Sesiuni cu eveniment cheie', help: 'Vizite în care a avut loc cel puțin o acțiune importantă, de exemplu un formular trimis.', value: f.key_event_sessions, pct: f.key_event_pct },
          ]
          return (
            <div className="flex flex-col gap-3">
              <ol aria-label="Trepte de la vizită la acțiune" className="flex flex-col gap-3">
                {steps.map((s, i) => {
                  const width = s.key === 'sessions' ? 100 : s.pct
                  return (
                    <li key={s.key} data-testid="funnel-step" data-step={s.key} className="flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[13.5px]">
                        <span className="font-medium">
                          <span aria-hidden="true" className="mr-1.5 text-text-3">{i + 1}.</span>
                          {s.label}
                        </span>
                        {s.value === null ? (
                          <span className="text-text-3">Fără date</span>
                        ) : (
                          <span className="whitespace-nowrap tabular-nums">
                            <span className="font-semibold">{formatInteger(s.value)}</span>
                            {s.key !== 'sessions' && s.pct !== null && <span className="ml-1.5 text-[12.5px] text-text-2">{formatMetricValue(s.pct, 'percent')} din sesiuni</span>}
                          </span>
                        )}
                      </div>
                      <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-neutral-soft">
                        {s.value !== null && s.value > 0 && width !== null && <span className="block h-full min-w-[3px] rounded-full bg-accent" style={{ width: `${Math.min(100, width)}%` }} />}
                      </span>
                      <span className="text-[12px] leading-snug text-text-2">{s.help}</span>
                    </li>
                  )
                })}
              </ol>
              <p className="text-[12px] leading-snug text-text-2">
                {deviceLabel ? `Treptele sunt doar pentru dispozitivul ales: ${deviceLabel}. ` : ''}
                {f.key_event_sessions === null
                  ? 'Numărul de sesiuni cu eveniment cheie nu a venit complet pentru toată perioada, așa că nu îl afișăm parțial.'
                  : `Procentele sunt din ${deviceLabel ? 'sesiunile acestui dispozitiv' : 'toate sesiunile'}. O sesiune cu mai multe evenimente cheie se numără o singură dată.`}
              </p>
            </div>
          )
        }}
      </Resolved>
    </Section>
  )
}
