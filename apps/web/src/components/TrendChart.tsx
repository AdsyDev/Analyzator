import { ChartLineIcon, TableIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { ChartFormat, ChartSeries } from '../lib/chartData'
import { placeEvents } from '../lib/chartEvents'
import { continuousRuns, coveredDays, linePath, seriesMaxStep } from '../lib/chartPath'
import { niceScale } from '../lib/chartScale'
import { cn } from '../lib/cn'
import { formatCompact, formatDate } from '../lib/format'
import { useChartEvents } from './ChartEvents'
import { Button } from './ui/Button'
import { MissingData } from './MissingData'

const RO = new Intl.NumberFormat('ro-RO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const RO0 = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 0 })

/** Valoare în tooltip și tabel. `null` e „Fără date", niciodată 0. */
function fmtValue(v: number | null, f: ChartFormat): string {
  if (v === null) return 'Fără date'
  if (f === 'pct') return `${RO.format(v)} %`
  if (f === 'idx') return RO.format(v)
  return RO0.format(Math.round(v))
}
function fmtAxis(v: number, f: ChartFormat, decimals: number): string {
  if (f === 'int') return formatCompact(v)
  const text = new Intl.NumberFormat('ro-RO', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v)
  return f === 'pct' ? `${text}%` : text
}

export interface TrendChartProps {
  /** Titlul graficului; folosit ca nume accesibil și ca titlu al tabelului alternativ. */
  title: string
  series: ChartSeries[]
  labels: string[]
  height?: number
  format?: ChartFormat
  note?: string
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  /** Motivul când sursa lipsește (status not_connected/unavailable al seriilor). */
  unavailableReason?: string | null
  /** Curbe netede între puncte (macheta din propunere); valorile și golurile rămân aceleași. */
  smooth?: boolean
  /** Puncte la primul și la ultimul punct al fiecărei serii pline și eticheta ultimei valori a seriei principale. */
  endMarkers?: boolean
  /** Umple, în degrade, aria de sub seria principală. Golurile rămân goluri. */
  area?: boolean
  /**
   * Cel mai rar ritm de colectare așteptat, în zile (7 pentru AI, decizia D-15). Peste 1, fiecare serie își ia pragul
   * din distanțele dintre propriile valori, plafonat la acest ritm: linia unește colectările consecutive, iar hașura și
   * ruptura liniei apar doar când lipsește o colectare a acelei serii. Un engine zilnic se rupe la prima zi lipsă, unul
   * săptămânal doar la o săptămână lipsă. Tooltipul sare din colectare în colectare.
   */
  cadenceDays?: number
  /**
   * Când punctele nu sunt zile (de ex. săptămâni): numele coloanei din tabelul alternativ, cuvântul din eticheta pentru
   * tastatură și, opțional, etichetele lungi (intervalul întreg) din tooltip și din tabel. Axa păstrează `labels`.
   */
  step?: { column: string; plural: string; longLabels?: string[] }
  /** `false` ascunde butoanele de serii: un grafic cu o singură serie, numită de titlul blocului, nu are ce comuta. */
  legend?: boolean
  /**
   * Ziua fiecărui punct, ISO, în ordinea din `labels`. Cu ele, graficul își desenează evenimentele notate de echipă
   * (decizia BB) ca linii verticale punctate, cu etichetă. Fără ele, graficul nu are cum să le așeze și nu le arată.
   */
  dates?: readonly string[]
  /** Câte zile ține un punct (7 pentru puncte săptămânale): un eveniment din ultima săptămână stă pe ultimul punct. */
  dateSpanDays?: number
}

export function TrendChart({ title, series, labels, height = 240, format = 'int', note, loading = false, error = null, onRetry, unavailableReason = null, smooth = false, endMarkers = false, area = false, cadenceDays = 1, step, legend = true, dates, dateSpanDays = 1 }: TrendChartProps) {
  const long = (i: number) => step?.longLabels?.[i] ?? labels[i]
  const [hidden, setHidden] = useState<Record<string, boolean>>({})
  const [hover, setHover] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)
  const uid = useId()
  const n = labels.length

  const visible = useMemo(() => series.filter((s) => !hidden[s.key]), [series, hidden])
  const allValues = useMemo(() => visible.flatMap((s) => s.values).filter((v): v is number => v !== null), [visible])
  const hasAnyData = series.some((s) => s.values.some((v) => v !== null))
  const events = useChartEvents()
  const placed = useMemo(() => (dates && dates.length === n && events.length > 0 ? placeEvents(dates, events, Math.max(0, dateSpanDays - 1)) : []), [dates, n, events, dateSpanDays])

  if (loading) {
    return <div role="status" aria-label="Se încarcă graficul" className="rounded-xl bg-skeleton" style={{ height }} />
  }
  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-surface px-6 py-10 text-center" style={{ minHeight: height }}>
        <WarningCircleIcon size={22} className="text-neg-text" aria-hidden="true" />
        <p className="text-[15px] font-semibold">Nu am putut încărca graficul</p>
        <p className="text-[13px] text-text-2">{error}</p>
        {onRetry && <Button onClick={onRetry}>Reîncearcă</Button>}
      </div>
    )
  }
  // Fără sursă: graficul nu se desenează; cutia din jur dispare și pagina o numește (decizia AG).
  if (unavailableReason && (!hasAnyData || n === 0)) return <MissingData reason={unavailableReason} />
  if (!hasAnyData || n === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong px-6 py-10 text-center" style={{ minHeight: height }}>
        <ChartLineIcon size={22} className="text-text-3" aria-hidden="true" />
        <p className="text-[15px] font-semibold">Fără date pentru perioada selectată</p>
        <p className="max-w-[46ch] text-[13px] text-text-2">Nu există observații în perioada selectată.</p>
      </div>
    )
  }

  const scale = niceScale(allValues, format)
  const { min, max } = scale
  const span = max - min || 1
  // Distanța maximă, în zile, între două valori unite de linie, pe fiecare serie după ritmul ei.
  const stepOf = (values: Array<number | null>) => seriesMaxStep(values, cadenceDays)
  const observed = (values: Array<number | null>) => values.flatMap((v, i) => (v === null || v === undefined ? [] : [i]))
  const X = (i: number) => (n > 1 ? (i / (n - 1)) * 1000 : 500)
  const xp = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50)
  const Y = (v: number) => height - ((v - min) / span) * height

  const pointsOf = (values: Array<number | null>, idx: number[]) => idx.map((i) => ({ x: X(i), y: Y(values[i] as number) }))
  const pathFor = (values: Array<number | null>) => continuousRuns(values, stepOf(values)).map((idx) => linePath(pointsOf(values, idx), smooth)).join(' ')
  /** Aria de sub linie, pe fiecare porțiune continuă: linia, apoi închiderea pe baza graficului. */
  const areaFor = (values: Array<number | null>) =>
    continuousRuns(values, stepOf(values))
      .filter((idx) => idx.length > 1)
      .map((idx) => `${linePath(pointsOf(values, idx), smooth)} L${X(idx[idx.length - 1]!).toFixed(1)} ${height} L${X(idx[0]!).toFixed(1)} ${height} Z`)
      .join(' ')
  /** Primul și ultimul punct cu valoare al unei serii. */
  const endsOf = (values: Array<number | null>) => {
    const idx = observed(values)
    return idx.length === 0 ? [] : [...new Set([idx[0]!, idx[idx.length - 1]!])]
  }
  /**
   * Punctele desenate: valorile fără vecin în ziua dinainte sau de după. O serie colectată săptămânal are astfel un punct
   * la fiecare colectare, una zilnică rămâne o linie curată, iar o valoare izolată nu dispare (o linie de un punct nu se vede).
   */
  const dotsOf = (values: Array<number | null>) => {
    const has = (i: number) => values[i] !== null && values[i] !== undefined
    const ends = endMarkers ? new Set(endsOf(values)) : new Set<number>()
    return observed(values).filter((i) => !has(i - 1) && !has(i + 1) && !ends.has(i))
  }

  // Goluri: zilele pe care nicio serie plină vizibilă nu le acoperă, hașurate. Seriile egale (de ex. engine-urile) se
  // acoperă una pe alta; seria de comparație (punctată) e secundară și nu ascunde golul. Fiecare serie acoperă zilele
  // dintre colectările ei consecutive după propriul ritm (`seriesMaxStep`), deci hașura apare doar unde lipsește o
  // colectare a tuturor seriilor.
  const gaps: Array<{ left: number; width: number }> = []
  const half = n > 1 ? 50 / (n - 1) : 50
  const primary = visible[0]
  const solid = visible.filter((s) => !s.dashed)
  const gapSource = solid.length ? solid : primary ? [primary] : []
  const covers = gapSource.map((s) => coveredDays(s.values.slice(0, n), stepOf(s.values)))
  let start = -1
  for (let i = 0; i <= n; i++) {
    const empty = i < n && !covers.some((c) => c[i])
    if (empty && start < 0) start = i
    if (!empty && start >= 0) {
      const left = Math.max(0, xp(start) - half)
      const right = Math.min(100, xp(i - 1) + half)
      gaps.push({ left, width: right - left })
      start = -1
    }
  }

  const grid = scale.ticks.map((v) => ({ top: Y(v), label: fmtAxis(v, format, scale.decimals) }))
  const tickIdx = [...new Set([0, Math.round((n - 1) * 0.25), Math.round((n - 1) * 0.5), Math.round((n - 1) * 0.75), n - 1])]

  const hi = hover !== null && hover < n ? hover : null
  // Pe o serie periodică, hoverul și tastatura merg din colectare în colectare (zilele dintre ele n-au valoare proprie).
  const stops = cadenceDays > 1 ? [...new Set(visible.flatMap((s) => observed(s.values)))].sort((a, b) => a - b) : []

  function onMove(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    if (r.width === 0) return
    const ratio = (e.clientX - r.left) / r.width
    const raw = Math.max(0, Math.min(n - 1, Math.round(ratio * (n - 1))))
    setHover(stops.length ? stops.reduce((best, i) => (Math.abs(i - raw) < Math.abs(best - raw) ? i : best)) : raw)
  }
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const cur = hover ?? -1
    if (stops.length) {
      if (e.key === 'ArrowRight') setHover(stops.find((i) => i > cur) ?? stops[stops.length - 1]!)
      else if (e.key === 'ArrowLeft') setHover(cur < 0 ? stops[stops.length - 1]! : ([...stops].reverse().find((i) => i < cur) ?? stops[0]!))
      else if (e.key === 'Home') setHover(stops[0]!)
      else if (e.key === 'End') setHover(stops[stops.length - 1]!)
      else if (e.key === 'Escape') setHover(null)
      else return
    } else if (e.key === 'ArrowRight') setHover(Math.min(n - 1, cur + 1))
    else if (e.key === 'ArrowLeft') setHover(Math.max(0, (cur < 0 ? n : cur) - 1))
    else if (e.key === 'Home') setHover(0)
    else if (e.key === 'End') setHover(n - 1)
    else if (e.key === 'Escape') setHover(null)
    else return
    e.preventDefault()
  }

  return (
    <figure className="flex w-full flex-col gap-3.5" aria-label={title}>
      <div className="flex flex-wrap items-center gap-1.5">
        {legend && (
          <div role="group" aria-label="Serii afișate" className="flex flex-wrap items-center gap-1.5">
            {series.map((s) => {
              const on = !hidden[s.key]
              return (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setHidden((h) => ({ ...h, [s.key]: !h[s.key] }))}
                  className={cn(
                    'inline-flex h-7 items-center gap-2 whitespace-nowrap rounded-[10px] border border-border px-2.5 text-[12.5px] font-medium transition-colors',
                    on ? 'bg-surface text-text' : 'bg-transparent text-text-3',
                  )}
                >
                  <span aria-hidden="true" className="w-3.5 border-t-2" style={{ borderColor: s.color, borderTopStyle: s.dashed ? 'dashed' : 'solid', opacity: on ? 1 : 0.4 }} />
                  {s.name}
                </button>
              )
            })}
          </div>
        )}
        <span className="flex-1" />
        <Button variant="ghost" aria-pressed={asTable} icon={asTable ? <ChartLineIcon size={14} aria-hidden="true" /> : <TableIcon size={14} aria-hidden="true" />} onClick={() => setAsTable((t) => !t)}>
          {asTable ? 'Vezi graficul' : 'Vezi ca tabel'}
        </Button>
        {note && <span className="basis-full text-[12px] leading-snug text-text-2">{note}</span>}
      </div>

      {placed.length > 0 && (
        <ul aria-label="Evenimente notate" className={cn('flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-text-2', !asTable && 'sr-only')}>
          {placed.map((e) => (
            <li key={e.id}>
              <span className="font-mono text-[12px]">{formatDate(e.date)}</span>: {e.label}
            </li>
          ))}
        </ul>
      )}
      {asTable ? (
        <div className="relative max-h-[360px] overflow-auto rounded-xl border border-border bg-surface">
          <table className="w-full border-collapse text-[13px]">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr className="sticky top-0 bg-surface-2 text-left text-[12px] text-text-2">
                <th scope="col" className="px-4 py-2 font-semibold">{step?.column ?? 'Dată'}</th>
                {visible.map((s) => (
                  <th key={s.key} scope="col" className="px-4 py-2 text-right font-semibold">{s.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map((l, i) => (
                <tr key={`${l}-${i}`} className="border-t border-border">
                  <th scope="row" className="whitespace-nowrap px-4 py-1.5 text-left font-mono text-[12px] font-normal text-text-2">{long(i)}</th>
                  {visible.map((s) => {
                    const v = s.values[i] ?? null
                    return (
                      <td key={s.key} className={cn('px-4 py-1.5 text-right tabular-nums', v === null && 'text-text-3')}>
                        {fmtValue(v, format)}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative pl-11">
          <div
            role="group"
            tabIndex={0}
            aria-label={`${title}. Folosește săgețile pentru a parcurge ${step?.plural ?? 'zilele'}.`}
            aria-describedby={`${uid}-hint`}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            onKeyDown={onKey}
            onBlur={() => setHover(null)}
            className="relative cursor-crosshair rounded-md"
            style={{ height }}
          >
            <span id={`${uid}-hint`} className="sr-only">Tabelul alternativ e disponibil din butonul „Vezi ca tabel".</span>
            {grid.map((g, i) => (
              <div key={i}>
                <div className="absolute inset-x-0 border-t border-grid" style={{ top: g.top }} />
                <span className="absolute -left-11 w-9 -translate-y-1/2 text-right font-mono text-[11px] leading-none text-text-3" style={{ top: g.top }}>
                  {g.label}
                </span>
              </div>
            ))}
            {gaps.map((g, i) => (
              <div
                key={i}
                data-testid="chart-gap"
                className="absolute inset-y-0 rounded"
                style={{ left: `${g.left}%`, width: `${g.width}%`, background: 'repeating-linear-gradient(135deg, var(--gap-a) 0 6px, transparent 6px 12px)' }}
              >
                {g.width > 9 && <span className="absolute left-1/2 top-1.5 -translate-x-1/2 whitespace-nowrap text-[11px] font-medium text-text-3">Fără date</span>}
              </div>
            ))}
            {placed.map((e, k) => {
              const left = n > 1 ? (e.position / (n - 1)) * 100 : 50
              return (
                <div key={e.id} aria-hidden="true" data-testid="chart-event" data-date={e.date} className="pointer-events-none absolute inset-y-0 border-l border-dashed border-text-2" style={{ left: `${left}%` }}>
                  {/* Etichetele alăturate coboară pe trei rânduri, ca să nu se acopere; lângă marginea dreaptă trec în stânga liniei. */}
                  <span
                    className={cn('absolute max-w-[14rem] truncate whitespace-nowrap rounded border border-border bg-surface px-1.5 py-[3px] text-[10.5px] font-medium leading-none text-text-2', left > 70 ? 'right-1' : 'left-1')}
                    style={{ top: 4 + (k % 3) * 19 }}
                  >
                    {e.label}
                  </span>
                </div>
              )
            })}
            <svg viewBox={`0 0 1000 ${height}`} preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
              {area && primary && !primary.dashed && (
                <>
                  <defs>
                    <linearGradient id={`${uid}-area`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" style={{ stopColor: primary.color, stopOpacity: 0.28 }} />
                      <stop offset="100%" style={{ stopColor: primary.color, stopOpacity: 0 }} />
                    </linearGradient>
                  </defs>
                  <path data-testid="chart-area" d={areaFor(primary.values)} stroke="none" fill={`url(#${uid}-area)`} />
                </>
              )}
              {[...visible].reverse().map((s, j, arr) => (
                <path
                  key={s.key}
                  d={pathFor(s.values)}
                  vectorEffect="non-scaling-stroke"
                  fill="none"
                  strokeWidth={j === arr.length - 1 ? 2 : 1.5}
                  strokeDasharray={s.dashed ? '5 5' : undefined}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  style={{ stroke: s.color }}
                />
              ))}
            </svg>
            {visible
              .filter((s) => !s.dashed)
              .flatMap((s) =>
                dotsOf(s.values).map((i) => (
                  <span key={`${s.key}-dot-${i}`} aria-hidden="true" data-testid="chart-point" className="pointer-events-none absolute -ml-[3.5px] -mt-[3.5px] size-[7px] rounded-full ring-2 ring-surface" style={{ left: `${xp(i)}%`, top: Y(s.values[i] as number), background: s.color }} />
                )),
              )}
            {endMarkers &&
              visible
                .filter((s) => !s.dashed)
                .flatMap((s) =>
                  endsOf(s.values).map((i) => (
                    <span key={`${s.key}-${i}`} aria-hidden="true" data-testid="chart-end-marker" className="pointer-events-none absolute -ml-[5px] -mt-[5px] size-2.5 rounded-full ring-2 ring-surface" style={{ left: `${xp(i)}%`, top: Y(s.values[i] as number), background: s.color }} />
                  )),
                )}
            {endMarkers && hi === null && primary && !primary.dashed && (() => {
              const last = endsOf(primary.values).at(-1)
              if (last === undefined) return null
              // Lângă marginea de sus, eticheta coboară sub punct, ca să nu iasă din grafic.
              const top = Y(primary.values[last] as number)
              return (
                <span aria-hidden="true" className={cn('pointer-events-none absolute -translate-x-full whitespace-nowrap', top < 36 ? 'translate-y-[10px]' : '-translate-y-[calc(100%+10px)]', 'rounded-md border border-border-strong bg-surface-2 px-2 py-1 font-mono text-[11px] text-text')} style={{ left: `${xp(last)}%`, top }}>
                  {labels[last]} · {fmtValue(primary.values[last] ?? null, format)}
                </span>
              )
            })()}
            {hi !== null && (
              <>
                <div className="pointer-events-none absolute inset-y-0 border-l border-dashed border-border-strong" style={{ left: `${xp(hi)}%` }} />
                {visible.map((s) => {
                  const v = s.values[hi] ?? null
                  return v === null ? null : (
                    <span
                      key={s.key}
                      className="pointer-events-none absolute -ml-1 -mt-1 size-2 rounded-full border-2 bg-surface"
                      style={{ left: `${xp(hi)}%`, top: Y(v), borderColor: s.color }}
                    />
                  )
                })}
                <div
                  role="tooltip"
                  className="glass-strong pointer-events-none absolute top-2 flex min-w-48 flex-col gap-1.5 rounded-xl px-3 py-2.5"
                  style={{ left: `${xp(hi)}%`, transform: xp(hi) > 60 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)' }}
                >
                  <span className="whitespace-nowrap font-mono text-[11.5px] text-text-2">{long(hi)}</span>
                  {visible.map((s) => {
                    const v = s.values[hi] ?? null
                    return (
                      <div key={s.key} className="flex items-center gap-2 text-[12.5px]">
                        <span aria-hidden="true" className="w-2.5 border-t-2" style={{ borderColor: s.color, borderTopStyle: s.dashed ? 'dashed' : 'solid' }} />
                        <span className="flex-1 whitespace-nowrap">{s.name}</span>
                        <span className={cn('font-semibold tabular-nums', v === null && 'font-normal text-text-3')}>{fmtValue(v, format)}</span>
                      </div>
                    )
                  })}
                  {placed
                    .filter((e) => e.index === hi)
                    .map((e) => (
                      <div key={e.id} className="flex items-baseline gap-2 border-t border-border pt-1.5 text-[12px] text-text-2">
                        <span className="whitespace-nowrap">Eveniment</span>
                        <span className="flex-1 text-right font-medium text-text">{e.label}</span>
                      </div>
                    ))}
                </div>
              </>
            )}
          </div>
          <div className="relative mt-1.5 h-[22px]">
            {tickIdx.map((i, j) => (
              <span
                key={i}
                className="absolute top-1 whitespace-nowrap font-mono text-[11px] leading-none text-text-3"
                style={{ left: `${xp(i)}%`, transform: j === 0 ? 'none' : j === tickIdx.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)' }}
              >
                {labels[i]}
              </span>
            ))}
          </div>
        </div>
      )}
    </figure>
  )
}
