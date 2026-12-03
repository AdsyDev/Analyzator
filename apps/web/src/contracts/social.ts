import type { IsoDate, IsoDateTime } from './common'
import type { MetricStatus } from './metric'
import type { DateRange } from './period'

/**
 * Social propriu (spec cap. 17). Date din Planable (API sau import), calculate în SQL (`brand_social`, D-23).
 * Formatul și subiectul postărilor nu există în datele Planable: rămân `null`, nu se deduc.
 */
/** Platformele pe care le mapează conectorul Planable (docs/contracts/planable.md). */
export const SOCIAL_PLATFORMS = ['facebook', 'instagram', 'linkedin', 'tiktok', 'youtube', 'x', 'threads', 'google_business'] as const
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number]

export const SOCIAL_FORMATS = ['image', 'video', 'carousel', 'story'] as const
export type SocialFormat = (typeof SOCIAL_FORMATS)[number]

export interface SocialFilters {
  platform: SocialPlatform | null
  format: SocialFormat | null
}

export type SocialKpiKey = 'posts' | 'followers' | 'net_growth' | 'interactions' | 'interactions_per_post' | 'reach'

export interface SocialKpi {
  key: SocialKpiKey
  label: string
  value: number | null
  change: number | null
  status: MetricStatus
  definition: string
  note: string | null
}

export interface SocialSummary {
  kpis: SocialKpi[]
  imported_at: IsoDateTime
  data_as_of: IsoDate
}

/** O săptămână din „Evoluția urmăritorilor”: luni până duminică, tăiată la capetele perioadei. */
export interface SocialFollowersWeek {
  week_start: IsoDate
  week_end: IsoDate
}

export interface SocialFollowersSeries {
  platform: SocialPlatform
  /** Conturile platformei cu urmăritori observați în perioadă. */
  accounts: number
  /** Ultima valoare nenulă din serie. */
  latest: number | null
  /** Urmăritorii la sfârșitul fiecărei săptămâni; `null` = săptămână în care lipsește observația unui cont. */
  values: Array<number | null>
}

export interface SocialFollowers {
  weeks: SocialFollowersWeek[]
  /** În ordinea serverului: ultima valoare, descrescător. */
  series: SocialFollowersSeries[]
  data_as_of: IsoDate | null
}

/** Intervalele orare din „Când reacționează publicul”, în ora României; indexul e `slot`. */
export const SOCIAL_TIMING_SLOTS = ['08-11', '11-14', '14-17', '17-20', '20-23'] as const

export interface SocialTimingCell {
  /** 1 = luni … 7 = duminică. */
  weekday: number
  /** Indexul din `SOCIAL_TIMING_SLOTS`. */
  slot: number
  posts: number
  /** Media calculată de server; `null` sub pragul de postări (`min_posts`). */
  interactions_per_post: number | null
}

export interface SocialTiming {
  /** Fereastra fixă de calcul, independentă de perioada aleasă în pagină. */
  window: DateRange
  /** Sub acest număr de postări, celula nu are medie. */
  min_posts: number
  /** Postările mai noi de atâtea zile nu intră. */
  maturity_days: number
  /** Postările luate în calcul. */
  posts: number
  /** Dintre ele, cele publicate în afara intervalelor orare. */
  outside_posts: number
  /** Doar celulele cu cel puțin o postare. */
  cells: SocialTimingCell[]
}

export interface SocialPost {
  id: string
  published_at: IsoDateTime
  platform: SocialPlatform
  /** `null`: formatul nu vine din Planable. */
  format: SocialFormat | null
  topic: string | null
  /** Eticheta de campanie din Planable. */
  label: string | null
  excerpt: string
  /** URL original; se validează înainte de a deveni link. */
  permalink: string | null
  /** Vârsta postării la data observației, în zile. */
  age_days: number
  /** `false` sub fereastra comună de maturizare (7 zile): metricile pot fi incomplete. */
  mature: boolean
  /** `null` = date de performanță indisponibile (nu zero); postarea rămâne în calendar. */
  reach: number | null
  /** Afișări (Facebook raportează afișări, nu reach). `null` = indisponibil. */
  impressions: number | null
  interactions: number | null
}

export interface SocialGroupStat {
  group: string
  /** Numărul de postări din care s-a calculat mediana. */
  n: number
  posts_per_week: number | null
  median_interactions: number | null
}

export interface SocialGroups {
  by_topic: SocialGroupStat[]
  by_format: SocialGroupStat[]
  observed: DateRange
}

export interface SocialCalendarItem {
  date: IsoDate
  post_id: string
  platform: SocialPlatform
  label: string | null
  /** `false` când postarea nu are date de performanță (status „date de performanță indisponibile"). */
  has_performance: boolean
}

export interface SocialCompetitor {
  label: string
  name: string
  posts_per_week: number | null
  followers: number | null
  public_interactions_per_post: number | null
  as_of: IsoDate | null
}
