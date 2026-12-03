import type { ProviderResult, SocialFollowers } from '../../contracts'
import { TrendChart } from '../../components/TrendChart'
import type { AsyncState } from '../../data/useAsync'
import { formatDate, formatDayMonth, formatInteger, formatRange } from '../../lib/format'
import { daysBetween } from '../../lib/period'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { PLATFORM_LABELS } from './labels'

/**
 * „Evoluția urmăritorilor” (decizia AQ): urmăritorii fiecărei platforme la sfârșitul fiecărei săptămâni. Suma pe
 * conturi, săptămânile și golurile vin de la server; o săptămână în care lipsește un cont rămâne gol în linie.
 *
 * Un panou pe platformă, fiecare cu scara lui: urmăritorii se schimbă cu zeci sau sute pe săptămână, iar platformele
 * diferă între ele cu mii, deci pe o axă comună toate liniile ar ieși drepte. Platforma e numită de titlul panoului,
 * nu de o culoare, așa că numărul platformelor nu e limitat de paletă.
 */
export function FollowersChart({ state, onRetry, className }: { state: AsyncState<ProviderResult<SocialFollowers>>; onRetry: () => void; className?: string }) {
  return (
    <Section id="social-followers" title="Evoluția urmăritorilor" description="Pe fiecare platformă, pe săptămâni." className={className}>
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă evoluția urmăritorilor" skeletonClass="h-64">
        {(d) => {
          if (d.series.length === 0) return <p className="rounded-xl border border-dashed border-border-strong px-4 py-8 text-center text-[13.5px] text-text-2">Niciun număr de urmăritori înregistrat în perioada aleasă.</p>
          const labels = d.weeks.map((w) => formatDayMonth(w.week_start))
          const longLabels = d.weeks.map((w) => formatRange(w.week_start, w.week_end))
          const gaps = d.series.some((s) => s.values.some((v) => v === null))
          const clipped = d.weeks.length > 1 && [d.weeks[0]!, d.weeks.at(-1)!].some((w) => daysBetween(w.week_start, w.week_end) < 6)
          const cols = d.series.length === 1 ? '' : d.series.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-3'
          return (
            <div className="flex flex-col gap-2.5">
              <div className={`grid grid-cols-1 gap-3.5 ${cols}`}>
                {d.series.map((s) => (
                  <div key={s.platform} data-testid="followers-panel" className="flex min-w-0 flex-col gap-2 rounded-xl border border-border px-3.5 pb-3 pt-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <h3 className="text-[14px] font-semibold text-text">{PLATFORM_LABELS[s.platform]}</h3>
                      <p className="text-[12.5px] text-text-2">
                        {s.latest === null ? (
                          'Fără date'
                        ) : (
                          <>
                            <span className="font-semibold tabular-nums text-text">{formatInteger(s.latest)}</span> urmăritori{s.accounts > 1 ? `, pe ${formatInteger(s.accounts)} conturi` : ''}
                          </>
                        )}
                      </p>
                    </div>
                    <TrendChart
                      title={`${PLATFORM_LABELS[s.platform]}: urmăritori pe săptămâni`}
                      labels={labels}
                      dates={d.weeks.map((w) => w.week_start)}
                      dateSpanDays={7}
                      step={{ column: 'Săptămână', plural: 'săptămânile', longLabels }}
                      series={[{ key: s.platform, name: 'Urmăritori', color: 'var(--accent)', values: s.values }]}
                      legend={false}
                      height={170}
                      format="int"
                    />
                  </div>
                ))}
              </div>
              <p className="text-[12px] leading-snug text-text-2">
                Urmăritorii la sfârșitul fiecărei săptămâni, adunați pe conturile platformei.
                {d.series.length > 1 && ' Fiecare platformă are scara ei: panourile arată direcția, nu se compară între ele ca înălțime.'}
                {gaps && ' Săptămâna în care lipsește observația unui cont rămâne goală, nu se estimează.'}
                {clipped && ' Săptămânile de la capetele perioadei pot fi incomplete.'}
                {d.data_as_of && (
                  <>
                    {' '}
                    Date până la <span className="font-mono text-[11.5px] text-text">{formatDate(d.data_as_of)}</span>.
                  </>
                )}
              </p>
            </div>
          )
        }}
      </Resolved>
    </Section>
  )
}
