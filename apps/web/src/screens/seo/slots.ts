import type { KpiSlot } from '../shared/slots'

/** KPI-urile din spec cap. 14 și din macheta din decembrie 2026 (poziția medie). Toate cheile sunt în registru. Visibility folosește „ultima observație", ca pe cardul KPI din registru. */
export const SEO_KPI_SLOTS: readonly KpiSlot[] = [
  { key: 'gsc_clicks', label: 'Clickuri' },
  { key: 'gsc_impressions', label: 'Afișări' },
  { key: 'gsc_ctr', label: 'Rata de click' },
  { key: 'gsc_average_position', label: 'Poziția medie' },
  { key: 'seomonitor_visibility_latest', label: 'Vizibilitate în căutări' },
  { key: 'seomonitor_keywords_top3', label: 'Cuvinte în Top 3' },
  { key: 'seomonitor_keywords_top10', label: 'Cuvinte în Top 10' },
]

export const SEO_KPI_KEYS: readonly string[] = SEO_KPI_SLOTS.map((s) => s.key)
