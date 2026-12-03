import type { KpiSlot } from '../shared/slots'

/**
 * KPI-urile din spec cap. 16. `ga4_engagement_rate` nu e în registru: nu se calculează în UI din sesiuni cu
 * implicare și sesiuni (regula 4); cardul rămâne starea „fără sursă” (decizia AG), cu sursa numită, până intră în registru.
 */
export const TRAFFIC_KPI_SLOTS: readonly KpiSlot[] = [
  { key: 'ga4_sessions', label: 'Sesiuni' },
  { key: 'ga4_active_users', label: 'Utilizatori activi' },
  { key: 'ga4_engaged_sessions', label: 'Sesiuni cu implicare' },
  { key: 'ga4_engagement_rate', label: 'Rata de implicare', sources: ['ga4'] },
  { key: 'ga4_key_events', label: 'Evenimente cheie' },
]
export const TRAFFIC_KPI_KEYS: readonly string[] = TRAFFIC_KPI_SLOTS.map((s) => s.key)
