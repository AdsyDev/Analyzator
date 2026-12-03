import type { IsoDate, IsoDateTime } from './common'
import type { MetricStatus, TrendPoint } from './metric'

/**
 * Paid Media (spec cap. 15). Date din exporturi standard (nivel B, import CSV). Nu există încă un contract de
 * server nici unitate monetară în registrul de metrici; tipurile sunt cerințele UI-ului. Costurile se afișează
 * cu moneda lângă valoare; nu se convertesc și nu se amestecă monede (spec 2.3). CTR, CPC, CPA, pacing vin calculate.
 */
export const PAID_PLATFORMS = ['google_ads', 'meta_ads', 'tiktok_ads'] as const
export type PaidPlatform = (typeof PAID_PLATFORMS)[number]

export interface PaidFilters {
  platform: PaidPlatform | null
}

export type PaidKpiKey = 'spend' | 'impressions' | 'clicks' | 'ctr' | 'cpc' | 'conversions' | 'cpa'

export interface PaidKpi {
  key: PaidKpiKey
  label: string
  value: number | null
  unit: 'currency' | 'count' | 'percent'
  /** Cod ISO 4217 pentru `currency`. */
  currency: string | null
  /** Variația relativă în procente (la procente: în puncte procentuale); `null` fără comparație. */
  change: number | null
  status: MetricStatus
  /** Definiția afișată în tooltip (fiecare card își arată definiția). */
  definition: string
  /** De ex. tipul de click al sursei („link clicks"). */
  note: string | null
}

export interface PaidSummary {
  kpis: PaidKpi[]
  currency: string
  /** Fusul orar al exportului, afișat pentru reconciliere. */
  source_timezone: string
  imported_at: IsoDateTime
  data_as_of: IsoDate
}

export interface PaidBudget {
  /** `null` când nu există un plan în vigoare. */
  id: string | null
  currency: string
  approved_budget: number | null
  plan_from: IsoDate
  plan_to: IsoDate
  spent: number | null
  elapsed_days: number
  planned_days: number
  /** Progresul liniar, ca reper (spend / buget și zile trecute / zile planificate), calculat de server. */
  spend_pct: number | null
  time_pct: number
  /** Nota planului, de ex. „plan cu distribuție săptămânală". */
  plan_note: string | null
  /** Ultima zi cu date de cost din plan; zilele trecute se numără până la ea. `null` fără cost colectat. */
  data_as_of: IsoDate | null
  /** Costul e în altă monedă decât planul (sau în mai multe): nu se adună, deci `spent` e `null`. */
  currency_mismatch: boolean
}

/** Un plan de buget introdus de agenție. Planurile nu se modifică: unul greșit se șterge și se introduce din nou. */
export interface NewPaidBudget {
  plan_from: IsoDate
  plan_to: IsoDate
  amount: number
  /** Cod ISO 4217, de ex. „RON". */
  currency: string
  note: string | null
}

export interface PaidSeries {
  currency: string
  spend: TrendPoint[]
  results: TrendPoint[]
  results_label: string
}

/** Costul perioadei pe o platformă (decizia AR). `spend` e `null` când platforma are mai multe monede sau niciun cost primit. */
export interface PaidPlatformSpend {
  platform: PaidPlatform
  currency: string | null
  spend: number | null
  /** Pondere din costul total al filtrelor, în procente; `null` cu monede diferite sau fără cost. */
  share_pct: number | null
  campaigns: number
}

/** O campanie, cu totalurile perioadei. Ratele vin recalculate din totaluri; `null` nu e zero. */
export interface PaidCampaign {
  platform: PaidPlatform
  account: string
  campaign_id: string
  /** Numele din cea mai recentă zi a perioadei. */
  campaign: string
  currency: string
  /** Zile din perioadă cu rânduri pentru campanie. */
  days: number
  spend: number | null
  impressions: number | null
  clicks: number | null
  ctr: number | null
  cpc: number | null
  share_pct: number | null
}

export interface PaidBreakdown {
  /** Moneda comună; `null` cu monede diferite sau fără rânduri. */
  currency: string | null
  mixed_currency: boolean
  total_spend: number | null
  /** În ordinea serverului (costul, descrescător). */
  platforms: PaidPlatformSpend[]
  campaigns: PaidCampaign[]
  /** Câte campanii există în perioadă; lista poate fi tăiată de server. */
  total_campaigns: number
}

export interface PaidRow {
  /** Ziua în fusul orar al exportului. */
  date: IsoDate
  platform: PaidPlatform
  account: string
  campaign: string
  objective: string | null
  spend: number | null
  impressions: number | null
  clicks: number | null
  ctr: number | null
  cpc: number | null
  conversions: number | null
  /** `null` când nu e relevant sau fără conversii (nu 0). */
  cpa: number | null
  attribution_window: string | null
}
