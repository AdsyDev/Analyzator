import type { ProviderResult, SocialTiming, SocialTimingCell } from '../../contracts'
import { SOCIAL_TIMING_SLOTS } from '../../contracts'
import type { AsyncState } from '../../data/useAsync'
import { formatInteger, formatMetricValue, formatRange } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

const WEEKDAYS = [
  { n: 1, name: 'Luni', short: 'Lu' },
  { n: 2, name: 'Marți', short: 'Ma' },
  { n: 3, name: 'Miercuri', short: 'Mi' },
  { n: 4, name: 'Joi', short: 'Jo' },
  { n: 5, name: 'Vineri', short: 'Vi' },
  { n: 6, name: 'Sâmbătă', short: 'Sâ' },
  { n: 7, name: 'Duminică', short: 'Du' },
] as const

const posts = (n: number) => (n === 1 ? 'o postare' : `${formatInteger(n)} ${n % 100 === 0 || n % 100 >= 20 ? 'de ' : ''}postări`)
const days = (n: number) => (n === 1 ? 'o zi' : `${formatInteger(n)} ${n % 100 === 0 || n % 100 >= 20 ? 'de ' : ''}zile`)
const avg = (v: number) => formatMetricValue(v, 'score') ?? ''

/**
 * Intensitatea celulei: o singură nuanță, de la aproape fundal la accent, după locul valorii între zero și cea mai mare
 * medie din hartă (doar pentru desen; mediile vin de la server). Numărul stă pe o plăcuță cu fundalul paginii, deci se
 * citește la fel pe orice intensitate și pe ambele teme, iar culoarea nu e singurul purtător al valorii.
 */
const fill = (share: number) => `color-mix(in srgb, var(--accent) ${Math.round(14 + 86 * share)}%, var(--surface))`

/**
 * „Când reacționează publicul” (decizia AQ): media interacțiunilor pe postare, pe ziua și intervalul orar al publicării,
 * în ora României. Fereastra de calcul, pragul de postări și mediile sunt ale serverului.
 */
export function TimingHeatmap({ state, onRetry }: { state: AsyncState<ProviderResult<SocialTiming>>; onRetry: () => void }) {
  return (
    <Section id="social-timing" title="Când reacționează publicul" description="Interacțiunile medii pe postare, după ziua și intervalul orar al publicării.">
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă momentele de publicare" skeletonClass="h-72">
        {(d) => {
          const window = formatRange(d.window.from, d.window.to)
          const rated = d.cells.filter((c): c is SocialTimingCell & { interactions_per_post: number } => c.interactions_per_post !== null)
          if (rated.length === 0) {
            return (
              <p className="rounded-xl border border-dashed border-border-strong px-4 py-8 text-center text-[13.5px] text-text-2">
                {d.posts === 0
                  ? `Nicio postare mai veche de ${days(d.maturity_days)}, cu interacțiuni raportate, în ultimele 90 de zile (${window}).`
                  : `Niciun interval nu are cel puțin ${posts(d.min_posts)} în ultimele 90 de zile (${window}): din ${posts(d.posts)} nu iese o medie pe intervale.`}
              </p>
            )
          }
          const max = Math.max(...rated.map((c) => c.interactions_per_post))
          const at = (weekday: number, slot: number) => d.cells.find((c) => c.weekday === weekday && c.slot === slot) ?? null
          return (
            <div className="flex flex-col gap-3">
              <div className="scroll-x relative">
                <table className="w-full min-w-[320px] table-fixed border-separate border-spacing-1 text-[12.5px]">
                  <caption className="sr-only">Interacțiuni medii pe postare, pe zi și interval orar de publicare</caption>
                  <thead>
                    <tr className="text-text-2">
                      <th scope="col" className="w-[4.5rem] px-1 py-1 text-left text-[11.5px] font-semibold max-sm:w-9">
                        <span className="sr-only">Zi</span>
                      </th>
                      {SOCIAL_TIMING_SLOTS.map((s) => (
                        <th key={s} scope="col" className="px-1 py-1 text-center font-mono text-[11.5px] font-medium">{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {WEEKDAYS.map((day) => (
                      <tr key={day.n}>
                        <th scope="row" className="px-1 text-left text-[12.5px] font-medium text-text">
                          <span className="max-sm:hidden">{day.name}</span>
                          <abbr title={day.name} className="no-underline sm:hidden">{day.short}</abbr>
                        </th>
                        {SOCIAL_TIMING_SLOTS.map((slotLabel, slot) => {
                          const cell = at(day.n, slot)
                          const where = `${day.name}, ${slotLabel}`
                          if (!cell || cell.interactions_per_post === null) {
                            const why = cell ? `${where}: ${posts(cell.posts)}, prea puțin pentru o medie.` : `${where}: nicio postare luată în calcul.`
                            return (
                              <td key={slot} data-testid="timing-cell" data-state="empty" title={why} className="h-11 rounded-lg border border-dashed border-border text-center text-[11.5px] text-text-3">
                                Fără date
                              </td>
                            )
                          }
                          const share = max > 0 ? cell.interactions_per_post / max : 0
                          return (
                            <td
                              key={slot}
                              data-testid="timing-cell"
                              data-state="value"
                              title={`${where}: ${avg(cell.interactions_per_post)} interacțiuni pe postare, din ${posts(cell.posts)}.`}
                              style={{ background: fill(share) }}
                              className="h-11 rounded-lg text-center"
                            >
                              <span className="inline-block rounded-md bg-surface px-1.5 py-0.5 text-[12.5px] font-semibold tabular-nums text-text">{avg(cell.interactions_per_post)}</span>
                              <span className="sr-only"> interacțiuni pe postare, din {posts(cell.posts)}</span>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center gap-2 text-[11.5px] text-text-2" aria-hidden="true">
                <span>Mai puține</span>
                <span className="h-2 w-28 rounded-full" style={{ background: `linear-gradient(to right, ${fill(0)}, ${fill(1)})` }} />
                <span>Mai multe interacțiuni pe postare</span>
              </div>
              <p className="text-[12px] leading-snug text-text-2">
                Calculat pe ultimele 90 de zile ({window}), nu pe perioada aleasă, ca fiecare interval să aibă destule postări. Ora României. Intră {posts(d.posts)} mai {d.posts === 1 ? 'veche' : 'vechi'} de {days(d.maturity_days)}; „Fără
                date” înseamnă mai puțin de {posts(d.min_posts)} în acel interval.
                {d.outside_posts > 0 && ` ${d.outside_posts === 1 ? 'O postare publicată' : `${formatInteger(d.outside_posts)} postări publicate`} între 23:00 și 08:00 ${d.outside_posts === 1 ? 'nu apare' : 'nu apar'} în hartă.`}
              </p>
            </div>
          )
        }}
      </Resolved>
    </Section>
  )
}
