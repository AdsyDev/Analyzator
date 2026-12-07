// Constantele conectorilor GA4 și Search Console. Contract: docs/contracts/google.md.

/** Credențialul unui tenant: un singur JSON de service account (în Vault), fără brand. */
export const GOOGLE_CREDENTIAL_PROVIDER = 'google_service_account'
export const GA4_PROVIDER = 'ga4'
export const GSC_PROVIDER = 'gsc'

export const GOOGLE_SCHEMA_VERSION = 'docs-2026-10-08'
/** Reimport al ultimelor 35 de zile (până ieri), conform specificației cap. 9. */
export const GOOGLE_LOOKBACK_DAYS = 35

export const GA4_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly'
export const GSC_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly'

/** runReport: maximum 250.000 de rânduri per cerere; paginare cu offset. */
export const GA4_PAGE_SIZE = 100_000
export const GA4_MAX_PAGES = 20

/** Search Analytics: rowLimit între 1 și 25.000; paginare cu startRow. */
export const GSC_ROW_LIMIT = 25_000
/** Plafon de siguranță pe numărul de pagini la query × page (peste el, run partial). */
export const GSC_MAX_PAGES = 40
/** Datele GSC sunt interpretate și întoarse în PT, indiferent de proprietate. */
export const GSC_TIMEZONE = 'America/Los_Angeles'
/** `final`: fără zilele încă incomplete (implicit în API). */
export const GSC_DATA_STATE = 'final'
/**
 * Datele `final` apar cu 2–3 zile întârziere: fereastra GSC se termină cu atâtea zile înainte de ieri (PT). Altfel,
 * zilele încă nefinalizate apăreau drept lipsă și fiecare rulare ieșea „partial” (20 oct. 2026, toate site-urile).
 * Zilele sărite intră la rularea următoare (fereastra de 35 de zile se suprapune).
 */
export const GSC_FINAL_LAG_DAYS = 2
/**
 * Search Console păstrează ultimele 16 luni. Un reimport al istoricului (`--from`) nu cere zile mai vechi: ar întoarce
 * ferestre goale, deci rulări „partial” fără motiv.
 */
export const GSC_HISTORY_MONTHS = 16
/**
 * Cât istoric GA4 se poate reimporta cu `--from` (H-3). Limita e a noastră, nu a furnizorului: acoperă comparația cu
 * anul trecut pentru perioade de până la un trimestru și ține volumul sub control (un rând pe zi, canal, sursă și
 * landing page). Peste ea, reimportul se cere în mai mulți pași, după verificarea spațiului din bază.
 */
export const GA4_HISTORY_MONTHS = 16

export const RETRY_ATTEMPTS = 3
export const RETRY_BASE_DELAY_MS = 1000

/**
 * Toleranță la reconciliere (procente), per sursă. GA4: 3 % din 7 dec. 2026 (decizia BU; 1 % până atunci): suma rândurilor
 * pe zile depășește constant totalul pe interval cu 1-2 % (Proenzi 1,67 %, Modafen 1,23 % pe 35 de zile), cel mai probabil
 * din sesiunile care trec de miezul nopții, numărate în ambele zile. Cauza nu e confirmată pe date reale.
 */
export const RECONCILE_TOLERANCE_PCT = { ga4: 3, gsc: 0.5 } as const
