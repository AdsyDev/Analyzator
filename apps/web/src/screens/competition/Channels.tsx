import { WarningIcon } from '@phosphor-icons/react'
import type { CompetitionChannel, CompetitionChannelKey, CompetitionChannels, CompetitionSetEntity, ProviderResult } from '../../contracts'
import { isAgencyRole } from '../../contracts'
import { useMissingOnPage } from '../../components/MissingData'
import { StatCard } from '../../components/StatCard'
import { TrendChart } from '../../components/TrendChart'
import type { AsyncState } from '../../data/useAsync'
import type { ChartSeries } from '../../lib/chartData'
import { formatDate, formatDayMonth, formatInteger, formatMetricValue } from '../../lib/format'
import { useLayout } from '../../routing/AppLayout'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

/** Textele canalelor. Numele sunt ale canalelor, nu ale instrumentelor de colectare (decizia AJ-2). */
const CHANNEL: Record<CompetitionChannelKey, { name: string; where: string; counted: string; rank: { label: string; by: string; definition: string } }> = {
  ai: {
    name: 'Răspunsuri AI',
    where: 'AI',
    counted: 'apariții în răspunsuri',
    rank: {
      label: 'Locul în AI',
      by: 'după share of voice',
      definition: 'Locul brandului între entitățile din set, după share of voice în răspunsurile AI: partea lui din toate aparițiile brandului și ale competitorilor în răspunsurile din perioadă. Locul 1 are partea cea mai mare.',
    },
  },
  search: {
    name: 'Căutări',
    where: 'căutări',
    counted: 'căutări după nume',
    rank: {
      label: 'Locul în căutări',
      by: 'după cota de căutare',
      definition: 'Locul brandului după cota de căutare: partea lui din căutările după numele brandului și ale competitorilor.',
    },
  },
  conversations: {
    name: 'Conversații',
    where: 'conversații',
    counted: 'mențiuni',
    rank: {
      label: 'Locul în conversații',
      by: 'după mențiuni',
      definition: 'Locul brandului după numărul de mențiuni din perioadă, numărate la fel pentru brand și pentru competitori.',
    },
  },
  social: {
    name: 'Social media',
    where: 'social media',
    counted: 'interacțiuni',
    rank: {
      label: 'Locul în social media',
      by: 'după interacțiuni pe postare',
      definition: 'Locul brandului după interacțiunile medii pe postare din perioadă. Intră doar entitățile pentru care avem această medie.',
    },
  },
}

const percent = (v: number) => formatMetricValue(v, 'percent') ?? ''
const drawn = (c: CompetitionChannel) => c.status !== 'unavailable'

/**
 * Un canal fără loc sau fără cotă nu primește card, respectiv rând; pagina îl numește o singură dată în mesajul
 * „Pentru perioada selectată nu avem date pentru …” (decizia AG), cu motivul serverului pentru rolurile de agenție.
 */
function ChannelGap({ channel }: { channel: CompetitionChannel }) {
  const meta = CHANNEL[channel.key]
  const noRank = channel.rank === null
  const noShare = !drawn(channel)
  const label = noRank && noShare ? `Locul și share of voice în ${meta.where}` : noRank ? meta.rank.label : `Share of voice în ${meta.where}`
  useMissingOnPage(label, noRank || noShare, channel.reason)
  return null
}

/** „Locul în…”: locul brandului pe fiecare canal, între entitățile cu date. Locul îl stabilește serverul. */
function ChannelRanks({ channels }: { channels: CompetitionChannel[] }) {
  const ranked = channels.filter((c) => c.rank !== null)
  if (ranked.length === 0) return null
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4" data-testid="channel-ranks">
      {ranked.map((c) => {
        const meta = CHANNEL[c.key].rank
        // Rezerva canalului (eșantion mic, o entitate lipsă) privește cota; în social, locul are propria bază (media pe postare).
        const partial = c.status === 'partial' && c.key !== 'social'
        return (
          <StatCard
            key={c.key}
            label={meta.label}
            category={meta.by}
            definition={meta.definition}
            valueText={c.rank ? `${formatInteger(c.rank.position)} din ${formatInteger(c.rank.of)}` : null}
            status={partial ? 'partial' : 'ok'}
            note={partial ? c.reason : null}
            dataAsOf={c.data_as_of}
          />
        )
      })}
    </div>
  )
}

/**
 * Intensitatea celulei: o singură nuanță, de la aproape fundal la accent, după locul cotei între zero și cea mai mare
 * cotă din hartă (doar pentru desen; cotele vin de la server). Numărul stă pe o plăcuță cu fundalul paginii, deci se
 * citește la fel pe orice intensitate și pe ambele teme, iar culoarea nu e singurul purtător al valorii.
 */
const fill = (share: number) => `color-mix(in srgb, var(--accent) ${Math.round(14 + 86 * share)}%, var(--surface))`

function EntityHead({ entity }: { entity: CompetitionSetEntity }) {
  return (
    <th scope="col" className="px-1 py-1 text-center text-[12px] font-semibold text-text">
      {/* Pe telefon, competitorii apar cu eticheta scurtă (C1…); numele întreg e în tabelul setului și în `title`. */}
      {entity.kind === 'brand' ? (
        entity.name
      ) : (
        <>
          <span className="max-sm:hidden">{entity.name}</span>
          <abbr title={entity.name} className="font-mono text-[11.5px] font-medium no-underline sm:hidden">{entity.label}</abbr>
          <span className="ml-1 font-mono text-[11px] font-normal text-text-3 max-sm:hidden">{entity.label}</span>
        </>
      )}
    </th>
  )
}

/** „Share of voice pe canale”: brandul și competitorii, pe canalele care au date în perioadă. */
function ShareHeatmap({ data, showReasons }: { data: CompetitionChannels; showReasons: boolean }) {
  const rows = data.channels.filter(drawn)
  if (rows.length === 0) return null
  const shares = rows.flatMap((c) => Object.values(c.cells).flatMap((cell) => (cell.included && cell.share_pct !== null ? [cell.share_pct] : [])))
  const max = Math.max(0, ...shares)
  const caveats = rows.filter((c) => c.status === 'partial' && c.reason)
  return (
    <Section id="share-of-voice" title="Share of voice pe canale" description="Cât din vizibilitatea setului revine fiecărui brand, pe fiecare canal.">
      <div className="flex flex-col gap-3">
        <div className="scroll-x relative">
          <table className="w-full min-w-[300px] table-fixed border-separate border-spacing-1 text-[12.5px]">
            <caption className="sr-only">Share of voice al brandului și al competitorilor, pe canale</caption>
            <thead>
              <tr>
                <th scope="col" className="w-[9.5rem] px-1 py-1 text-left text-[11.5px] font-semibold text-text-2 max-sm:w-[4.75rem]">Canal</th>
                {data.entities.map((e) => (
                  <EntityHead key={e.id} entity={e} />
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const meta = CHANNEL[c.key]
                return (
                  <tr key={c.key} data-testid="share-row" data-channel={c.key} data-status={c.status}>
                    <th scope="row" className="px-1 text-left align-middle text-[12.5px] font-medium leading-tight text-text">
                      {meta.name}
                      <span className="block text-[11px] font-normal text-text-3 max-sm:hidden">din {meta.counted}</span>
                    </th>
                    {data.entities.map((e) => {
                      const cell = c.cells[e.id]
                      const where = `${e.name}, ${meta.name}`
                      if (!cell || !cell.included || cell.share_pct === null) {
                        return (
                          <td
                            key={e.id}
                            data-testid="share-cell"
                            data-state="empty"
                            title={`${where}: fără date în perioadă.${showReasons && cell?.reason ? ` ${cell.reason}` : ''}`}
                            className="h-12 rounded-lg border border-dashed border-border text-center text-[11.5px] text-text-3"
                          >
                            Fără date
                          </td>
                        )
                      }
                      const counted = cell.value === null ? '' : c.total === null ? ` (${meta.counted}: ${formatInteger(cell.value)})` : ` (${meta.counted}: ${formatInteger(cell.value)} din ${formatInteger(c.total)})`
                      return (
                        <td key={e.id} data-testid="share-cell" data-state="value" title={`${where}: ${percent(cell.share_pct)}${counted}`} style={{ background: fill(max > 0 ? cell.share_pct / max : 0) }} className="h-12 rounded-lg text-center">
                          <span className="inline-block rounded-md bg-surface px-1.5 py-0.5 text-[12.5px] font-semibold tabular-nums text-text max-sm:px-1 max-sm:text-[11.5px]">{percent(cell.share_pct)}</span>
                          <span className="sr-only">{counted}</span>
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="flex items-center gap-2 text-[11.5px] text-text-2" aria-hidden="true">
          <span>Cotă mai mică</span>
          <span className="h-2 w-28 rounded-full" style={{ background: `linear-gradient(to right, ${fill(0)}, ${fill(1)})` }} />
          <span>Cotă mai mare</span>
        </div>
        {caveats.length > 0 && (
          <ul className="flex flex-col gap-1 text-[12px] leading-snug text-text-2">
            {caveats.map((c) => (
              <li key={c.key} className="flex items-start gap-1.5">
                <WarningIcon size={13} className="mt-px flex-none text-warn-text" aria-hidden="true" />
                <span>
                  <span className="font-medium text-text">{CHANNEL[c.key].name}:</span> {c.reason}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-[12px] leading-snug text-text-2">
          Fiecare rând se adună la 100&nbsp;% doar între entitățile care au date pe acel canal.
          {data.set_changed_in_period && ` Setul de competitori s-a schimbat la ${formatDate(data.effective_from)}: comparația folosește setul de acum pe toată perioada.`}
        </p>
      </div>
    </Section>
  )
}

/**
 * Culorile seriilor urmează entitatea, în ordinea din set: brandul în accent, competitorii în cerneluri neutre. Peste
 * trei serii, următoarele reiau cernelurile cu linie întreruptă, ca să nu apară nuanțe care nu se disting pe tema închisă.
 */
const COMPETITOR_INKS = ['var(--text)', 'var(--s3)']

/** „Evoluția share of voice în AI”: brandul și competitorii, la fiecare colectare din perioadă. */
function AiShareTrend({ data, className }: { data: CompetitionChannels; className?: string }) {
  const byId = new Map(data.entities.map((e) => [e.id, e]))
  let competitor = 0
  const series = data.ai_trend.series.flatMap<ChartSeries>((s) => {
    const e = byId.get(s.entity_id)
    if (!e) return []
    if (e.kind === 'brand') return [{ key: e.id, name: e.name, color: 'var(--accent)', values: s.values }]
    const i = competitor++
    return [{ key: e.id, name: `${e.name} (${e.label})`, color: COMPETITOR_INKS[i % COMPETITOR_INKS.length] ?? 'var(--text)', dashed: i >= COMPETITOR_INKS.length, values: s.values }]
  })
  const missing = data.entities.filter((e) => !data.ai_trend.series.some((s) => s.entity_id === e.id))
  const notes = [
    data.ai_trend.collections.length === 1 ? 'O singură colectare în perioadă: evoluția apare de la a doua.' : null,
    missing.length > 0 ? `Fără serie: ${missing.map((e) => e.name).join(', ')}.` : null,
    data.set_changed_in_period ? `Setul de competitori s-a schimbat la ${formatDate(data.effective_from)}; seriile folosesc setul de acum.` : null,
  ].filter((n): n is string => n !== null)
  return (
    <Section id="ai-share-trend" className={className} title="Evoluția share of voice în AI" description="Brandul și competitorii, la fiecare colectare.">
      <TrendChart
        title="Share of voice în AI, la fiecare colectare"
        labels={data.ai_trend.collections.map(formatDayMonth)}
        dates={data.ai_trend.collections}
        series={series}
        format="pct"
        step={{ column: 'Colectare', plural: 'colectările', longLabels: data.ai_trend.collections.map(formatDate) }}
        note={notes.length > 0 ? notes.join(' ') : undefined}
      />
    </Section>
  )
}

/** „Setul de competitori”: cine intră în comparație și de când, fără întrerupere. */
function CompetitorSet({ data, className }: { data: CompetitionChannels; className?: string }) {
  return (
    <Section id="competitor-set" className={className} title="Setul de competitori" description="Cine intră în comparație și de când.">
      <div className="flex flex-col gap-3">
        <div className="scroll-x relative">
          <table className="w-full text-left text-[13.5px]">
            <caption className="sr-only">Setul de competitori</caption>
            <thead>
              <tr className="border-b border-border text-[12px] text-text-2">
                <th scope="col" className="py-2 pr-3 font-semibold">Entitate</th>
                <th scope="col" className="py-2 pr-3 font-semibold">Rol</th>
                <th scope="col" className="py-2 font-semibold">În set din</th>
              </tr>
            </thead>
            <tbody>
              {data.entities.map((e) => (
                <tr key={e.id} data-testid="set-row" className="border-b border-border last:border-b-0">
                  <th scope="row" className="py-2.5 pr-3 font-medium text-text">
                    {e.name}
                    {e.kind === 'competitor' && <span className="ml-1.5 font-mono text-[11px] font-normal text-text-3">{e.label}</span>}
                  </th>
                  <td className="py-2.5 pr-3 text-text-2">{e.kind === 'brand' ? 'Brand' : 'Competitor'}</td>
                  <td className="py-2.5 tabular-nums">{e.since ? formatDate(e.since) : <span className="text-text-3">Necunoscut</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[12px] leading-snug text-text-2">
          Set de competitori <strong className="font-semibold text-text">v{data.set_version}</strong>, în vigoare din {formatDate(data.effective_from)}.
          {data.set_changed_in_period && ' S-a schimbat în perioada aleasă: comparațiile folosesc setul de acum pe toată perioada.'}
        </p>
      </div>
    </Section>
  )
}

/**
 * Blocurile din macheta din decembrie 2026 (decizia AS): locurile pe canale, share of voice pe canale, evoluția lui în AI
 * și setul de competitori. O singură cerere le hrănește pe toate; nimic nu se calculează aici.
 */
export function Channels({ state, onRetry }: { state: AsyncState<ProviderResult<CompetitionChannels>>; onRetry: () => void }) {
  const { user } = useLayout()
  const data = state.status === 'done' && state.value.kind === 'ready' ? state.value.data : null
  // Încărcare, eroare sau brand fără set: o singură cutie, sub numele blocului principal.
  if (!data) {
    return (
      <Section id="share-of-voice" title="Share of voice pe canale" description="Cât din vizibilitatea setului revine fiecărui brand, pe fiecare canal.">
        <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă share of voice pe canale" skeletonClass="h-72">
          {() => null}
        </Resolved>
      </Section>
    )
  }
  const hasTrend = data.ai_trend.collections.length > 0 && data.ai_trend.series.length > 0
  return (
    <>
      {data.channels.map((c) => (
        <ChannelGap key={c.key} channel={c} />
      ))}
      <ChannelRanks channels={data.channels} />
      <ShareHeatmap data={data} showReasons={isAgencyRole(user.role)} />
      {hasTrend ? (
        <div className="az-grid az-pair">
          <AiShareTrend data={data} className="az-s7" />
          <CompetitorSet data={data} className="az-s5" />
        </div>
      ) : (
        <CompetitorSet data={data} />
      )}
    </>
  )
}
