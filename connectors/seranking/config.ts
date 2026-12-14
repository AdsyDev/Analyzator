// Constantele conectorului SE Ranking (Project API). Sursa: https://seranking.com/api/project/ (citită 2026-12-14).
// Contract: docs/contracts/seranking.md. Cheia API e la nivel de client, în Vault; proiectul (site-ul) e pe brand.
// Colectorul e scris din documentație: nicio rută nu a fost confirmată pe un cont real (decizia CF-15).

export const SERANKING_BASE_URL = 'https://api.seranking.com/v1/project-management'
export const SERANKING_SCHEMA_VERSION = 'docs-2026-12-14'

/** Conexiunea la nivel de client (cheia API, aceeași pentru SE Ranking și SE Visible) și conexiunea pe brand (proiectul). */
export const SERANKING_CREDENTIAL_PROVIDER = 'seranking_account'
export const SERANKING_PROVIDER = 'seranking'
/** Sursa din sync_runs și source_status. */
export const SOURCE_SERANKING = 'seranking'

/** Limita documentată: 5 cereri pe secundă per cheie. Ritm ales: cel mult 4 pe secundă. */
export const SERANKING_MIN_INTERVAL_MS = 250
/** 429 și 5xx: încă trei încercări, cu jitter ±20%. Depășirea repetată blochează cheia 10 minute (documentat), deci nu se insistă. */
export const SERANKING_RETRY_DELAYS_MS = [2_000, 10_000, 30_000]
export const SERANKING_MAX_RETRY_WAIT_MS = 2 * 60_000
/** Plafon de siguranță pe rulare (toate brandurile unui client). O rulare obișnuită face circa 10 cereri pe brand. */
export const SERANKING_MAX_CALLS = 2_000

/** Reimportul zilnic: ultimele 35 de zile, până ieri (Europe/Bucharest). */
export const SERANKING_LOOKBACK_DAYS = 35
/** Prima rulare a unui brand: până la 90 de zile în urmă, dar niciodată peste zilele arhivei (decizia CF-14). */
export const SERANKING_BACKFILL_DAYS = 90
/** Câte zile se cer într-o cerere de poziții sau de istoric (limita nu e documentată). */
export const SERANKING_WINDOW_DAYS = 35

/** Vizibilitatea e a întregului proiect, nu a unui grup: un singur „grup” convențional. */
export const PROJECT_GROUP_ID = 'all'
/** Un cuvânt fără grup în SE Ranking. */
export const NO_GROUP_ID = '0'

export const ROUTES = {
  sites: '/sites',
  catalogue: '/system/search-engines',
  siteEngines: '/sites/search-engines',
  keywords: '/keywords',
  positions: '/sites/positions',
  history: '/sites/positions/history',
  checkDates: '/sites/check-dates',
} as const
