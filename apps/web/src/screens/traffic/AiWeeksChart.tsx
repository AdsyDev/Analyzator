import type { AiReferralWeeks, ProviderResult } from '../../contracts'
import { TrendChart } from '../../components/TrendChart'
import type { AsyncState } from '../../data/useAsync'
import type { ChartSeries } from '../../lib/chartData'
import { formatDayMonth, formatInteger, formatRange } from '../../lib/format'
import { daysBetween } from '../../lib/period'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

/**
 * Culoarea nu ține de locul în clasament: se dă în ordinea alfabetică a surselor afișate, deci două surse care își
 * schimbă locul între ele de la o perioadă la alta își păstrează culorile. Lista surselor vine doar de la server.
 * Trei culori (serverul trimite cel mult trei surse cu linie proprie; restul vin adunate și se spun în text).
 */
const COLORS = ['var(--accent)', 'var(--text)', 'var(--s3)']

export function aiSeriesColors(domains: readonly string[]): Map<string, string> {
  const ordered = [...domains].sort((a, b) => a.localeCompare(b))
  return new Map(ordered.map((d, i) => [d, COLORS[i % COLORS.length]!]))
}

const NOTE = 'Arătăm doar partea identificabilă. Traficul fără referrer ajunge în Direct, iar cel din AI Overviews vine ca Google organic.'

/** „Vizite din asistenții AI”: sesiunile pe săptămâni și pe sursă. Săptămânile și sumele vin de la server. */
export function AiWeeksChart({ state, onRetry, className }: { state: AsyncState<ProviderResult<AiReferralWeeks>>; onRetry: () => void; className?: string }) {
  return (
    <Section id="ai-referral-weeks" title="Vizite din asistenții AI" description="Sesiunile venite din linkurile asistenților AI, pe săptămâni." className={className}>
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă vizitele din asistenții AI, pe săptămâni" skeletonClass="h-64">
        {(d) => {
          const collected = d.weeks.some((w) => w.collected_days > 0)
          if (!collected) return <Empty text="Traficul pe site nu are zile colectate în perioada aleasă." />
          if (d.series.length === 0) return <Empty text="Nicio vizită din asistenții AI în perioada aleasă." />
          // O săptămână tăiată la capătul perioadei are mai puține zile: scăderea de la margine nu e o scădere reală.
          const clipped = d.weeks.length > 1 && [d.weeks[0]!, d.weeks.at(-1)!].some((w) => daysBetween(w.week_start, w.week_end) < 6)
          const colors = aiSeriesColors(d.series.map((s) => s.domain))
          const series: ChartSeries[] = d.series.map((s) => ({ key: s.domain, name: s.domain, color: colors.get(s.domain) ?? COLORS[0]!, values: s.values }))
          return (
            <div className="flex flex-col gap-2.5">
              <TrendChart
                title="Vizite din asistenții AI, pe săptămâni"
                labels={d.weeks.map((w) => formatDayMonth(w.week_start))}
                dates={d.weeks.map((w) => w.week_start)}
                dateSpanDays={7}
                step={{ column: 'Săptămână', plural: 'săptămânile', longLabels: d.weeks.map((w) => formatRange(w.week_start, w.week_end)) }}
                series={series}
                height={220}
                format="int"
              />
              <p className="text-[12px] leading-snug text-text-2">
                {d.other && (
                  <>
                    {d.other.domains === 1 ? 'Încă o sursă a adus' : `Alte ${formatInteger(d.other.domains)} surse au adus`} <strong className="font-semibold text-text">{formatInteger(d.other.sessions)}</strong> {d.other.sessions === 1 ? 'sesiune' : 'sesiuni'}; {d.other.domains === 1 ? 'o găsești' : 'le găsești'} în tabelul „Surse AI”.{' '}
                  </>
                )}
                {clipped && 'Săptămânile de la capetele perioadei pot fi incomplete, deci mai mici. '}
                {NOTE}
              </p>
            </div>
          )
        }}
      </Resolved>
    </Section>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="rounded-xl border border-dashed border-border-strong px-4 py-8 text-center text-[13.5px] text-text-2">{text}</p>
      <p className="text-[12px] leading-snug text-text-2">{NOTE}</p>
    </div>
  )
}
