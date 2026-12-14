import type { KpiSlot } from '../shared/slots'

/**
 * KPI-urile din spec cap. 13, din registrul de metrici (D-15). Din versiunea 2 (H-2) numără doar asistenții AI. Recommendation Rate nu are observații (sursa veche nu dădea
 * recomandarea explicită) și apare indisponibil, fără valoare estimată.
 */
export const AI_KPI_SLOTS: readonly KpiSlot[] = [
  { key: 'ai_mention_rate', label: 'AI Mention Rate' },
  { key: 'ai_recommendation_rate', label: 'AI Recommendation Rate' },
  { key: 'ai_owned_citation_rate', label: 'Citarea site-ului propriu' },
  { key: 'ai_sov', label: 'Share of voice în AI' },
  { key: 'ai_valid_answers', label: 'Răspunsuri AI valide' },
  // Google AI Overviews e o suprafață de căutare, nu un asistent: are metrica lui (H-2) și nu intră în ratele de mai sus.
  { key: 'ai_overviews_mention_rate', label: 'AI Overviews: Mention Rate' },
]

export const AI_KPI_KEYS: readonly string[] = AI_KPI_SLOTS.map((s) => s.key)
