import type { IsoDate } from './common'

/**
 * Starea unui brand în Portofoliu, hotărâtă de server din variațiile indicatorilor din tabel (`metrics.portfolio_trend`):
 * `watch` = cel puțin doi indicatori în scădere; `growing` = cel puțin trei în creștere; altfel `stable`.
 */
export const PORTFOLIO_TRENDS = ['growing', 'watch', 'stable'] as const
export type PortfolioTrend = (typeof PORTFOLIO_TRENDS)[number]

/** Starea afișată a unei acțiuni care nu s-a încheiat: deschisă (propusă sau agreată) ori în lucru. */
export const OPEN_ACTION_STATES = ['open', 'in_progress'] as const
export type OpenActionState = (typeof OPEN_ACTION_STATES)[number]

export interface PortfolioAction {
  id: string
  title: string
  due_date: IsoDate | null
  state: OpenActionState
  /** Termen depășit față de ziua de azi din România. */
  overdue: boolean
}

/** Răspunsul `brand_portfolio_status`: rândul unui brand în Portofoliu. Contract: `docs/contracts/portfolio-status.md`. */
export interface PortfolioStatus {
  as_of: IsoDate
  /** Indicatorii pe care s-a făcut starea: cei din tabelul paginii. */
  metric_keys: string[]
  /** `null` când niciun indicator nu are valoare de comparație: lipsă, nu „stabil”. */
  status: PortfolioTrend | null
  up: number
  down: number
  compared: number
  /** Acțiunile deschise sau în lucru din analizele publicate, cât vede cititorul. */
  open_actions: { value: number; open: number; in_progress: number; overdue: number }
  /** Primele acțiuni, în ordinea termenului; cele fără termen la urmă. */
  actions: PortfolioAction[]
}

/** Răspunsul `brand_insights_summary`: cardurile din Analize și acțiuni. */
export interface InsightsSummary {
  as_of: IsoDate
  /** Fereastra pentru analizele publicate și acțiunile încheiate; acțiunile deschise și cele în lucru sunt cele de acum. */
  window: { days: number; from: IsoDate; to: IsoDate }
  published: number
  actions: { open: number; in_progress: number; closed: number; overdue: number }
}
