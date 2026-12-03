import type { KpiSlot } from '../shared/slots'

/** KPI-urile din spec cap. 16. Toate cheile sunt în registru; rata de implicare a intrat cu decizia AN și vine calculată de server. */
export const TRAFFIC_KPI_SLOTS: readonly KpiSlot[] = [
  { key: 'ga4_sessions', label: 'Sesiuni' },
  { key: 'ga4_active_users', label: 'Utilizatori activi' },
  { key: 'ga4_engaged_sessions', label: 'Sesiuni cu implicare' },
  { key: 'ga4_engagement_rate', label: 'Rata de implicare' },
  { key: 'ga4_key_events', label: 'Evenimente cheie' },
]
export const TRAFFIC_KPI_KEYS: readonly string[] = TRAFFIC_KPI_SLOTS.map((s) => s.key)
