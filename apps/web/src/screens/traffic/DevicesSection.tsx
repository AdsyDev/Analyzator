import type { DeviceGroup, ProviderResult, TrafficDevices } from '../../contracts'
import type { AsyncState } from '../../data/useAsync'
import { formatInteger, formatMetricValue } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { ShareRing, type RingPart } from '../shared/ShareRing'

/** Numele și culoarea țin de dispozitiv, nu de locul lui în clasament: aceeași culoare în orice perioadă. */
export const DEVICE_GROUP: Record<DeviceGroup, { label: string; color: string }> = {
  mobile: { label: 'Mobil', color: 'var(--accent)' },
  desktop: { label: 'Desktop', color: 'var(--lav)' },
  tablet: { label: 'Tabletă', color: 'var(--s3)' },
  other: { label: 'Alte dispozitive', color: 'var(--c3)' },
}

const sessionsText = (n: number) => `${formatInteger(n)} ${n === 1 ? 'sesiune' : n !== 0 && (n % 100 === 0 || n % 100 >= 20) ? 'de sesiuni' : 'sesiuni'}`

interface Props {
  state: AsyncState<ProviderResult<TrafficDevices>>
  onRetry: () => void
  /** Filtrul de dispozitiv al paginii, dacă e activ: blocul rămâne pe toate dispozitivele și o spune. */
  deviceLabel: string | null
  className?: string
}

/**
 * „Dispozitive” (decizia BD): de pe ce vin vizitele. Sesiunile și ponderile vin de la server, din raportul pe
 * dispozitive. Fără acoperire completă a perioadei, blocul nu se desenează (pagina îl numește în mesajul ei).
 */
export function DevicesSection({ state, onRetry, deviceLabel, className }: Props) {
  return (
    <Section id="traffic-devices" title="Dispozitive" description="De pe ce vin vizitele." className={className}>
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă sesiunile pe dispozitive" skeletonClass="h-56">
        {(d) => {
          const drawn = d.devices.filter((x): x is typeof x & { share_pct: number } => x.share_pct !== null && x.share_pct > 0)
          const parts: RingPart[] = drawn.map((x) => ({ key: x.device, label: DEVICE_GROUP[x.device].label, share: x.share_pct, color: DEVICE_GROUP[x.device].color, title: `${DEVICE_GROUP[x.device].label}: ${formatMetricValue(x.share_pct, 'percent')}` }))
          const top = d.devices[0]
          const hasOther = d.devices.some((x) => x.device === 'other')
          return (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                <ShareRing
                  arcTestId="device-arc"
                  label={top && top.share_pct !== null ? `${formatMetricValue(top.share_pct, 'percent')} din sesiuni vin de pe ${DEVICE_GROUP[top.device].label.toLowerCase()}` : 'Sesiuni pe dispozitive'}
                  center={{ value: d.sessions === null ? '' : formatInteger(d.sessions), label: d.sessions === 1 ? 'sesiune' : 'sesiuni' }}
                  parts={parts}
                />
                <ul aria-label="Sesiuni pe dispozitive" className="flex min-w-[11rem] flex-1 flex-col gap-2 text-[13px]">
                  {d.devices.map((x) => (
                    <li key={x.device} data-testid="device-row" className="flex items-baseline gap-2">
                      <span aria-hidden="true" className="size-2.5 flex-none self-center rounded-full" style={{ background: DEVICE_GROUP[x.device].color }} />
                      <span className="flex-1">{DEVICE_GROUP[x.device].label}</span>
                      {x.sessions === null ? (
                        <span className="text-text-3">Fără date</span>
                      ) : (
                        <>
                          <span className="tabular-nums text-text-2">{sessionsText(x.sessions)}</span>
                          <span className="w-[4rem] text-right font-semibold tabular-nums">{formatMetricValue(x.share_pct, 'percent') ?? <span className="font-normal text-text-3">Fără date</span>}</span>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
              {(deviceLabel || hasOther) && (
                <p className="text-[12px] leading-snug text-text-2">
                  {deviceLabel ? `Împărțirea rămâne pe toate dispozitivele, chiar dacă pagina e filtrată pe ${deviceLabel}. ` : ''}
                  {hasOther ? '„Alte dispozitive” adună ce nu e telefon, calculator sau tabletă (de exemplu televizoare).' : ''}
                </p>
              )}
            </div>
          )
        }}
      </Resolved>
    </Section>
  )
}
