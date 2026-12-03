import type { MetricDefinition, MetricItem } from '../../contracts'
import { MIN_SIGNAL_PERCENT } from '../overview/changes'

export const SUGGESTION_COUNT = 3

export interface SuggestedQuestion {
  metric_key: string
  question: string
}

/**
 * Întrebările sugerate (decizia AT): pornesc de la indicatorii principali cu cele mai mari variații din perioadă.
 * Nu calculează nimic: alege dintre variațiile venite de la server, ca „Ce s-a schimbat” din Imagine de ansamblu, și
 * cu același prag (`MIN_SIGNAL_PERCENT`). Întrebarea nu conține cifre: răspunsul îl dă AdSy AI, verificat pe server.
 *
 * Nu intră în alegere: indicatorii fără valoare sau fără variație relativă (bază zero, comparație lipsă), cei
 * învechiți și cei fără definiție în registru (nu am avea cum să-i numim).
 */
export function suggestedQuestions(items: readonly MetricItem[], definitions: ReadonlyMap<string, MetricDefinition>): SuggestedQuestion[] {
  return items
    .flatMap((item) => {
      const label = definitions.get(item.metric_key)?.label
      if (!label || item.value === null || item.relative_change === null || item.status === 'stale') return []
      if (Math.abs(item.relative_change) < MIN_SIGNAL_PERCENT) return []
      return [{ item, label, change: item.relative_change }]
    })
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, SUGGESTION_COUNT)
    .map(({ item, label, change }) => ({
      metric_key: item.metric_key,
      question: `Ce explică ${change > 0 ? 'creșterea' : 'scăderea'} indicatorului „${label}” în perioada aleasă?`,
    }))
}
