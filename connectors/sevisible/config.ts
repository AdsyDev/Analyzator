// Constantele conectorului SE Visible. Sursa: https://seranking.com/api/se-visible/ (citită 2026-12-14).
// Contract: docs/contracts/sevisible.md. Cheia API e cea a contului SE Ranking (conexiunea `seranking_account` a
// clientului); proiectul SE Visible e pe brand. Colectorul e scris din documentație: nicio rută nu a fost confirmată
// pe un cont real (decizia CF-15).

export const SEVISIBLE_BASE_URL = 'https://api.seranking.com/v1/se-visible'
export const SEVISIBLE_SCHEMA_VERSION = 'docs-2026-12-14'

export const SEVISIBLE_PROVIDER = 'sevisible'
/** Sursa din sync_runs și source_status. */
export const SOURCE_SEVISIBLE = 'sevisible'

/**
 * Plafon de siguranță pe rulare (toate brandurile unui client). O rulare obișnuită face câte o cerere pe întrebare,
 * plus una pentru fiecare răspuns nou care are citări sau branduri. Ce nu încape rămâne pentru rularea următoare.
 */
export const SEVISIBLE_MAX_CALLS = 6_000

/** Reimportul zilnic: ultimele 14 zile, până ieri. Un răspuns deja salvat și neschimbat nu se mai cere în detaliu. */
export const SEVISIBLE_LOOKBACK_DAYS = 14
/** Prima rulare a unui brand: până la 30 de zile în urmă, dar niciodată peste zilele arhivei (decizia CF-20). */
export const SEVISIBLE_BACKFILL_DAYS = 30

export const SEVISIBLE_PAGE = 1000
export const SEVISIBLE_MAX_PAGES = 50

/**
 * Subiectele SE Visible țin locul grupurilor. Prefixul le desparte de grupurile arhivei: cititorii găsesc numele unui
 * grup doar după identificator, iar numerele celor două instrumente nu au legătură între ele (decizia CF-21).
 */
export const GROUP_PREFIX = 'sv-'

/**
 * Platformele produsului (hotărârea proprietarului: cele patru) și numele lor din tabele. Google AI Mode și Copilot
 * există în SE Visible, dar nu au loc în produs: nu se colectează și apar ca notă în rulare.
 */
export const ENGINES: Readonly<Record<string, { engine: string; surface: 'ai_search' | 'ai_overview' }>> = {
  chatgpt: { engine: 'openai', surface: 'ai_search' },
  google_gemini: { engine: 'gemini', surface: 'ai_search' },
  perplexity: { engine: 'perplexity', surface: 'ai_search' },
  google_ai_overview: { engine: 'google_ai_overview', surface: 'ai_overview' },
}

export const ROUTES = {
  projects: '/projects',
  project: (projectId: string) => `/projects/${projectId}`,
  brands: (projectId: string) => `/projects/${projectId}/brands`,
  engines: (projectId: string) => `/projects/${projectId}/engines`,
  locations: (projectId: string) => `/projects/${projectId}/locations`,
  prompts: (projectId: string) => `/projects/${projectId}/prompts`,
  results: (projectId: string, promptId: string) => `/projects/${projectId}/prompts/${promptId}/results`,
  result: (projectId: string, promptId: string, resultId: string) => `/projects/${projectId}/prompts/${promptId}/results/${encodeURIComponent(resultId)}`,
} as const
