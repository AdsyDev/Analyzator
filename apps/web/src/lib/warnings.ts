import type { MetricItem, MetricStatus, MetricWarning } from '../contracts'
import { formatDate } from './format'
import { count } from './runReason'
import { channelName } from './sources'

const has = (m: MetricItem, code: string) => m.warnings.some((w) => w.code === code)
const pct = (c: number | null) => (c === null ? null : Math.round(c * 100))

/** AB: comparația pe aceeași porțiune din perioada de referință, când perioada curentă nu are date până la final. */
function matchedText(w: MetricWarning | undefined): string | null {
  const days = w && w.detail && typeof w.detail === 'object' ? (w.detail as { days?: unknown }).days : null
  return typeof days === 'number' && Number.isInteger(days) && days > 0
    ? `Variația compară ${days === 1 ? 'prima zi' : `primele ${count(days, 'zile')}`} din fiecare perioadă.`
    : null
}

/** Canalul fără colectare, numit ca în meniu (decizia AJ-2): niciodată numele instrumentului. */
function notConnectedSubject(m: MetricItem): string {
  const channel = m.source ? channelName(m.source, m.metric_key) : null
  return channel ? `Canalul „${channel}”` : 'Acest indicator'
}

/**
 * Motivul principal al stării unei metrici, în română. Serverul trimite doar coduri (`warnings`);
 * textul se produce aici, din status, acoperire și coduri. Nu inventează cauze: fără cod cunoscut,
 * spune doar ce se știe.
 */
export function reasonFor(m: MetricItem): string | null {
  switch (m.status) {
    case 'ok':
      return null
    case 'not_connected':
      return `${notConnectedSubject(m)} nu are încă o colectare activă pentru acest brand. Nu afișăm valori estimate.`
    case 'unavailable':
      if (has(m, 'query_failed')) return 'Colectarea nu a răspuns. Nu o tratăm ca zero; reîncearcă mai târziu.'
      if (has(m, 'duplicate_observations')) return 'Există observații duplicate pentru aceeași zi, deci valoarea nu se calculează.'
      if (has(m, 'interval_report_missing')) return 'Lipsește raportul pe intervalul întreg; zilele nu se însumează.'
      if (has(m, 'no_observation')) return 'Nu există nicio observație până la sfârșitul intervalului.'
      if (has(m, 'no_confirmed_data')) return 'Nicio zi din interval nu are date confirmate.'
      return 'Nu există date confirmate pentru interval.'
    case 'cannot_compute':
      return 'Numitorul este zero, deci indicatorul nu se poate calcula.'
    case 'partial': {
      const c = pct(m.coverage)
      if (m.value === null && has(m, 'zero_not_confirmed')) {
        return `Valoarea 0 nu e confirmată: datele acoperă ${c ?? 0}% din zilele intervalului.`
      }
      const base = c === null ? 'Date parțiale pentru interval.' : `Date disponibile pentru ${c}% din zilele intervalului.`
      const matched = matchedText(m.warnings.find((w) => w.code === 'comparison_matched'))
      return [base, has(m, 'excluded_rows') ? 'Unele rânduri au fost excluse din calcul.' : null, matched].filter(Boolean).join(' ')
    }
    case 'stale':
      return m.data_as_of ? `Ultimele date sunt din ${formatDate(m.data_as_of)}; colectarea nu s-a actualizat la timp.` : 'Colectarea nu s-a actualizat la timp.'
    case 'insufficient_sample':
      return 'Eșantion mic: sub pragul minim din definiția indicatorului. Interpretează cu prudență.'
    case 'base_zero':
      return 'Variația relativă nu e definită: baza de comparație e 0.'
  }
}

const NOTE_TEXT: Record<string, (w: MetricWarning) => string | null> = {
  incomplete_period: () => 'Perioadă incompletă.',
  comparison_unavailable: () => 'Comparația nu e disponibilă pentru perioada de referință.',
  comparison_partial: () => 'Perioada de comparație are date parțiale.',
  comparison_matched: (w) => matchedText(w),
  excluded_rows: () => 'Unele rânduri au fost excluse din calcul.',
  definition_draft: (w) => `Definiție provizorie${typeof w.detail === 'string' && w.detail ? `: ${w.detail}` : '.'}`,
  // Condiții secundare: statusul principal e altul, dar condiția rămâne vizibilă.
  stale: () => 'Datele sunt întârziate.',
  partial: () => 'Date parțiale.',
  insufficient_sample: () => 'Eșantion mic.',
  base_zero: () => 'Baza de comparație e 0.',
}

/** Note secundare (avertismente care nu sunt motivul principal). Coduri necunoscute se ignoră. `hideStale`: fără nota de întârziere. */
export function notesFor(m: MetricItem, opts: { hideStale?: boolean } = {}): string[] {
  const out: string[] = []
  for (const w of m.warnings) {
    // Decizia AV: clientului nu i se spune că datele sunt întârziate.
    if (opts.hideStale && w.code === 'stale') continue
    // Condiția care a devenit status e deja în motivul principal.
    if (w.code === m.status) continue
    // Codurile cu rol de motiv principal nu se repetă ca note.
    if (['query_failed', 'duplicate_observations', 'interval_report_missing', 'no_observation', 'no_confirmed_data', 'zero_denominator', 'zero_not_confirmed', 'aggregation_label', 'unavailable', 'cannot_compute'].includes(w.code)) continue
    if (m.status === 'partial' && (w.code === 'excluded_rows' || w.code === 'comparison_matched')) continue
    const text = NOTE_TEXT[w.code]?.(w)
    if (text && !out.includes(text)) out.push(text)
  }
  return out
}

/**
 * Motivul pentru o serie fără puncte. Doar `not_connected` are un text propriu: celelalte stări goale nu
 * au cauză cunoscută la nivel de serie, deci nu inventăm una.
 */
export function trendReason(status: MetricStatus): string | null {
  return status === 'not_connected' ? 'Acest canal nu are încă o colectare activă pentru brand. Nu afișăm valori estimate.' : null
}
