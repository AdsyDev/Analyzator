import type { MetricDefinition, SourceProviderId } from '../../contracts'
import { channelName } from '../../lib/sources'

export interface KpiSlot {
  key: string
  /** Eticheta slotului din spec: folosită doar când metrica nu are definiție în registru. */
  label: string
  /**
   * Sursele din care va veni indicatorul, doar pentru cheile din afara registrului (serverul nu le știe sursa).
   * Motivul afișat numește canalul lor (decizia AJ-2), nu instrumentul: valoarea rămâne `not_connected` până intră în registru.
   */
  sources?: readonly SourceProviderId[]
}

export const MISSING_DEFINITION = 'Definiția acestui indicator nu este încă în registrul de metrici.'

/** Textul tooltipului unui indicator, din registru: explicația pe scurt (când există), apoi regula de calcul. */
export function definitionText(def: MetricDefinition | null | undefined): string {
  if (!def) return MISSING_DEFINITION
  return def.help ? `${def.help} ${def.formula}` : def.formula
}

/**
 * Titlul unui card fără definiție în registru. Nu e starea „fără sursă” (decizia AG): sursa poate fi conectată și cu date, dar
 * indicatorul nu se calculează până nu are definiție aprobată.
 */
export const UNREGISTERED_TITLE = 'Indicator nedefinit'

const listRo = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} și ${names[names.length - 1]}`)

/**
 * Motivul unui card fără definiție în registru: numește canalele așteptate și spune de ce nu e valoare. Nu afirmă
 * că sursa e deconectată (poate fi conectată): lipsește definiția, deci indicatorul nu se calculează încă.
 */
export function unregisteredReason(slot: KpiSlot): string {
  const names = [...new Set((slot.sources ?? []).map((s) => channelName(s)).filter((c): c is string => c !== null))].map((c) => `„${c}”`)
  const from = names.length === 0 ? 'Indicatorul' : `Indicatorul vine din ${names.length === 1 ? 'canalul' : 'canalele'} ${listRo(names)}, dar`
  return `${from} nu are încă definiție în registrul de metrici, deci nu se calculează. Nu afișăm valori estimate.`
}
