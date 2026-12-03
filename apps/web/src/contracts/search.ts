import type { IsoDate, IsoDateTime } from './common'

/**
 * SEO și Search: seturile de date ale ecranului (spec cap. 14). Ca la `ai.ts`, nu există încă un contract
 * de server; tipurile sunt cerințele UI-ului (`docs/design/ui-data-needs.md`). Valorile vin calculate de server.
 */
export interface SearchCompetitor {
  label: string
  name: string
  /** Poziția competitorului pentru keyword. */
  position: number
}

export interface SearchKeyword {
  id: string
  keyword: string
  /** Calea paginii țintă. */
  url: string
  /** Volumul furnizorului; `null` când nu e raportat. */
  volume: number | null
  volume_as_of: IsoDate | null
  /** `null` = fără rank (nu 100): rank absent nu primește o poziție artificială (spec 2.2). */
  rank_mobile: number | null
  rank_desktop: number | null
  /** Poziții câștigate (+) sau pierdute (-) pe mobil; `null` fără comparație. */
  change_mobile: number | null
  is_brand: boolean
  competitor: SearchCompetitor | null
  /** URL folosit și de alte branduri (spec cap. 14: se marchează shared). */
  shared: boolean
}

export interface LandingPage {
  url: string
  clicks: number | null
  impressions: number | null
  /** Procent calculat de server din totalurile paginii. */
  ctr: number | null
  position: number | null
  /** `null` când maparea GA4 pentru pagină nu e validată. */
  key_events: number | null
  shared: boolean
}

export interface ContentGap {
  id: string
  keyword: string
  volume: number | null
  competitor: { label: string; name: string }
  position: number
}

/** „Ce caută oamenii”: o interogare din căutările Google, adunată pe perioadă. Valorile vin calculate de server. */
export interface SearchQueryRow {
  query: string
  /** Interogarea conține un termen de brand (regula e pe server). `null` cât timp brandul nu are termeni: nu se ghicește. */
  is_brand: boolean | null
  clicks: number | null
  impressions: number | null
  /** Procent din totalurile interogării (clickuri / afișări), nu media ratelor zilnice. */
  ctr: number | null
  /** Poziția ponderată cu afișările; `null` când Google nu a raportat poziția. */
  position: number | null
}

export interface SearchQueries {
  /** Brandul are termeni de brand configurați, deci `is_brand` are sens. */
  terms_configured: boolean
  /** Câte interogări distincte are perioada; `rows` conține doar primele după clickuri. */
  total_queries: number
  rows: SearchQueryRow[]
}

/**
 * „Cota de căutare” (decizia BA): volumul lunar de căutare al termenilor de brand ai fiecărei entități din setul de
 * competitori, ca parte din suma volumelor celor care au volum. Totul vine calculat de server.
 */
export interface ShareOfSearchEntity {
  id: string
  name: string
  kind: 'brand' | 'competitor'
  /** Căutări pe lună. `null` = termenii entității nu au volum (sau nu are termeni), nu zero. */
  volume: number | null
  share_pct: number | null
  /** `false` = entitatea nu intră în total; `reason` spune de ce. */
  included: boolean
  reason: string | null
}

export interface ShareOfSearch {
  /** `partial` = cota există, dar un competitor a rămas pe dinafară (spus în `reason`). */
  status: 'ok' | 'partial'
  reason: string | null
  /** Ziua la care au fost citite volumele. */
  data_as_of: IsoDate | null
  total: number
  /** Brandul, apoi competitorii în ordinea din set. */
  entities: ShareOfSearchEntity[]
  rank: { position: number; of: number }
}

/** O parte din „Căutări de brand și căutări generice”. `clicks: null` = necunoscut, nu zero. */
export interface SearchSplitPart {
  clicks: number | null
  /** Procent din totalul de clickuri al perioadei. */
  share: number | null
}

/**
 * Clickurile din căutări, după cum interogarea conține sau nu un termen de brand (decizia BA). „Nespecificat” sunt
 * clickurile pe care Google nu le raportează pe interogare; nu se redistribuie.
 */
export interface SearchSplit {
  /** Câți termeni de brand are brandul. */
  terms: number
  total_clicks: number | null
  brand: SearchSplitPart & { queries: number }
  generic: SearchSplitPart & { queries: number }
  unspecified: SearchSplitPart
}

/** Cuvintele urmărite pe intervale de poziții, la o colectare. Fiecare cuvânt e într-un singur interval. */
export interface RankCounts {
  top3: number
  /** Pozițiile 4-10. */
  top10: number
  /** Pozițiile 11-20. */
  top20: number
  /** Peste 20. */
  beyond: number
  /** Observate fără poziție (neclasate sau peste limita de urmărire). */
  unranked: number
  /** Poziția nu a putut fi citită; nu se trec la „fără poziție”. */
  unreadable: number
  total: number
}

export interface RankWeek {
  week_start: IsoDate
  week_end: IsoDate
  /** Ziua ultimei colectări din săptămână; `null` = nicio colectare (lipsă, nu zero). */
  observed_on: IsoDate | null
  counts: RankCounts | null
}

export type RankDevice = 'desktop' | 'mobile'

export interface RankDistribution {
  device: RankDevice
  weeks: RankWeek[]
}

export interface SearchFilters {
  /** `null` = toate; `brand` sau `nonbrand`. */
  keywordType: 'brand' | 'nonbrand' | null
}

/** Indexare (Etapa 3, L): starea unui URL după ultima inspecție Search Console. Clasificarea o face serverul. */
export const INDEX_STATES = ['indexed', 'not_indexed', 'unknown'] as const
export type IndexState = (typeof INDEX_STATES)[number]

/** Prospețimea accesării: zilele dintre ultima accesare Google și ziua inspecției paginii. Intervalul îl dă serverul. */
export const CRAWL_BUCKETS = ['within_7', 'within_14', 'within_30', 'older', 'unknown'] as const
export type CrawlBucket = (typeof CRAWL_BUCKETS)[number]

export interface IndexedUrl {
  url: string
  /** URL din lista agenției; `false` = inspectat pentru că e printre paginile cu cele mai multe clickuri. */
  priority: boolean
  state: IndexState
  /** Câmpurile Google, neschimbate; `null` = absent din răspuns. */
  verdict: string | null
  coverage_state: string | null
  indexing_state: string | null
  robots_txt_state: string | null
  page_fetch_state: string | null
  crawled_as: string | null
  last_crawl_time: IsoDateTime | null
  /** Zilele dintre ultima accesare și ziua inspecției; `null` fără dată de accesare (nu 0). */
  crawl_age_days: number | null
  /** `within_14` = între 8 și 14 zile, `within_30` = între 15 și 30; `unknown` = fără dată de accesare. */
  crawl_bucket: CrawlBucket
  google_canonical: string | null
  user_canonical: string | null
  /** `null` când Google sau pagina nu declară un canonical: necunoscut, nu „diferit”. */
  canonical_matches: boolean | null
  inspected_on: IsoDate
}

export interface PriorityUrl {
  id: string
  url: string
  /** `false` = adăugat, dar încă neinspectat (următoarea rulare îl ia). */
  inspected: boolean
}

export interface IndexStatus {
  /** Ziua ultimei inspecții a brandului; `null` = nicio inspecție încă. */
  inspected_on: IsoDate | null
  /** Numere de URL-uri din lista inspectată, nu din tot site-ul. */
  summary: { total: number; indexed: number; not_indexed: number; unknown: number; canonical_mismatch: number }
  /**
   * Paginile pe intervale de prospețime; cele cinci intervale se adună la `summary.total`.
   * `recent` = accesate în cele 14 zile dinaintea inspecției (`within_7` + `within_14`), numărat de server.
   */
  crawl: Record<CrawlBucket, number> & { recent: number }
  urls: IndexedUrl[]
  priority_urls: PriorityUrl[]
}

