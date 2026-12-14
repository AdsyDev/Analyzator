import type { BrandId, IsoDate, IsoDateTime, TenantId } from './common'

/**
 * Sursele cu card în pagina site-ului. `seranking` = pozițiile în Google (SE Ranking), `sevisible` = răspunsurile AI
 * (SE Visible); din 14 dec. 2026 înlocuiesc SEOmonitor (decizia CF). Cheia veche `seomonitor` rămâne doar în istoricul
 * rulărilor, ca etichetă de arhivă (`sourceName`).
 */
export const SOURCE_PROVIDERS = [
  'seranking',
  'sevisible',
  'ga4',
  'gsc',
  'clarity',
  'planable',
  'google_ads',
  'meta_ads',
  'tiktok_ads',
  'airbyte',
  'csv_import',
] as const
export type SourceProviderId = (typeof SOURCE_PROVIDERS)[number]

/** Starea unei surse în pagina de status și în SourceStatus. */
export type SourceState = 'connected' | 'partial' | 'stale' | 'error' | 'not_connected'

export interface SourceStatusInfo {
  provider: SourceProviderId
  state: SourceState
  /** Ce aduce sursa, în română. */
  description: string
  data_as_of: IsoDate | null
  imported_at: IsoDateTime | null
  /** Motivul pentru `partial`, `stale`, `error` și `not_connected`. */
  note: string | null
}

/**
 * Actualitatea datelor unei surse (vederea `source_freshness`): doar „date până la" și dacă sunt la zi. Fără conexiuni,
 * erori sau credențiale. Doar rolurile de agenție o primesc; clientul primește o listă goală (decizia AH).
 */
export type FreshnessState = 'no_data' | 'current' | 'delayed'
export interface SourceFreshness {
  provider: SourceProviderId
  /** Ultima zi cu date reale; `null` = nicio zi (sursă neconectată sau fără date). */
  data_as_of: IsoDate | null
  freshness: FreshnessState
  /**
   * `true` = sursa are doar istoric păstrat (decizia CF): date adunate de sursa veche, fără o conexiune activă care să
   * aducă zile noi. Nu e o întârziere a colectării.
   */
  archive_only: boolean
}

/** Valorile din `source_connections.credential_status`. */
export type CredentialStatus = 'missing' | 'unverified' | 'valid' | 'invalid'

export interface SourceConnection {
  id: string
  brand_id: BrandId
  provider: SourceProviderId
  external_account_id: string
  display_name: string | null
  credential_status: CredentialStatus
  last_validated_at: IsoDateTime | null
  /** Doar codul (de ex. „HTTP 403"), niciodată conținut de la furnizor. */
  last_validation_error: string | null
  credential_updated_by: string | null
  credential_updated_at: IsoDateTime | null
  /** Apeluri consumate azi (ziua UTC). */
  calls_today: number
  /** Bugetul zilnic de apeluri; 10 la pilot. */
  daily_call_budget: number
}

export type SyncRunStatus = 'queued' | 'running' | 'partial' | 'succeeded' | 'failed'

export interface SyncRun {
  id: string
  brand_id: BrandId
  /** Cheia din `sync_runs.source`; poate fi o sursă încă fără etichetă în `PROVIDER_LABELS`. */
  provider: string
  /** Conexiunea site-ului folosită la rulare; `null` la rulările vechi, făcute pe contul clientului. */
  connection_id: string | null
  range_from: IsoDate
  range_to: IsoDate
  started_at: IsoDateTime
  finished_at: IsoDateTime | null
  rows: number | null
  status: SyncRunStatus
  error: string | null
  /** De ce e „Parțial” sau „Eșuat”, în română (din erori și acoperire); `null` dacă a reușit sau nu există o explicație. */
  reason: string | null
  /** Codurile de eroare ale conectorului, fără observații (de exemplu `access_denied`). */
  error_codes: string[]
}

/** Conexiune nouă (agency_admin). Tokenul se setează separat, prin funcția server. */
export interface NewConnection {
  provider: SourceProviderId
  external_account_id: string
  display_name: string | null
}

/**
 * Conturi la nivel de client (`source_connections.brand_id` NULL): un cont de furnizor pentru toate brandurile
 * clientului. `google_service_account` = cheia Google pentru GA4 și Search Console (docs/contracts/google.md);
 * `planable_account` = tokenul Planable, cu workspace-ul pe fiecare brand (docs/contracts/planable.md);
 * `meta_account` = tokenul system user Meta, cu contul de ads pe fiecare brand (docs/contracts/meta-ads.md);
 * `google_ads_account` și `tiktok_account` = conectate prin OAuth (docs/contracts/oauth.md);
 * `airbyte_postgres` = destinația Postgres a Airbyte-ului agenției, cu conturile de ads pe fiecare brand
 * (sursa `airbyte`, `external_account_id` = `<platformă>:<ID cont>`; docs/contracts/airbyte.md);
 * `seranking_account` = cheia API a contului SE Ranking, aceeași pentru pozițiile în Google (`seranking`) și pentru
 * răspunsurile AI (`sevisible`), cu proiectul pe fiecare brand (docs/contracts/seranking.md, sevisible.md).
 */
export const TENANT_PROVIDERS = ['google_service_account', 'planable_account', 'meta_account', 'google_ads_account', 'tiktok_account', 'airbyte_postgres', 'seranking_account'] as const

/** Conturile care se conectează prin OAuth (funcția server `oauth`, D-8): provider-ul fluxului → contul creat. */
export type OAuthProvider = 'google_ads' | 'tiktok_ads'
export type TenantProviderId = (typeof TENANT_PROVIDERS)[number]

export interface TenantConnection {
  id: string
  tenant_id: TenantId
  provider: TenantProviderId
  external_account_id: string
  display_name: string | null
  credential_status: CredentialStatus
  credential_updated_at: IsoDateTime | null
}

export interface NewTenantConnection {
  provider: TenantProviderId
  external_account_id: string
  display_name: string | null
}

/** Răspunsul funcției server după setarea tokenului: doar starea, niciodată tokenul. */
export interface TokenSaved {
  connection_id: string
  credential_status: CredentialStatus
}

export type ValidationOutcomeKind = 'valid' | 'invalid' | 'rate_limited' | 'provider_error' | 'budget_exhausted'

export interface ValidationOutcome {
  connection_id: string
  credential_status: CredentialStatus
  calls_today: number
  daily_limit: number
  outcome: ValidationOutcomeKind
  message: string
}

/**
 * Sursele cu selector de cont: lista vine din cheia clientului (funcția server `source-credentials`, `list_accounts`;
 * la `airbyte`, funcția server `airbyte`, `inspect`).
 */
export type DiscoverKind = 'ga4' | 'gsc' | 'planable' | 'meta_ads' | 'airbyte' | 'seranking' | 'sevisible'

/** Un cont văzut de cheia clientului: doar ID-ul, numele și un detaliu (contul GA4, fusul orar, moneda, domeniul, titlul proiectului). */
export interface DiscoveredAccount {
  id: string
  name: string
  detail: string | null
}

export type AccountListOutcome = 'ok' | 'invalid' | 'api_disabled' | 'rate_limited' | 'provider_error' | 'budget_exhausted'

export interface AccountList {
  outcome: AccountListOutcome
  /** Starea cheii după listare: o listare reușită o confirmă, un refuz o marchează `invalid`. */
  credential_status: CredentialStatus
  accounts: DiscoveredAccount[]
  /** Lista e tăiată la plafonul de pagini. */
  truncated: boolean
  /** Motivul, în română, când `outcome` nu e `ok`. */
  message: string | null
}

/** Platformele detectate în destinația Postgres Airbyte (E-6). */
export type AirbytePlatform = 'meta_ads' | 'google_ads' | 'tiktok_ads'

/** Un tabel Airbyte detectat: raport (cheltuieli, afișări) sau catalog (doar numele conturilor). */
export interface AirbyteTable {
  schema: string
  table: string
  role: 'report' | 'catalog'
  /** Nivelul raportului (`account`, `campaign`, `ad_group`, `adset`, `ad`, `keyword`); `null` la cataloage. */
  level: string | null
  /** `null` = tabelul nu a putut fi citit (vezi `error`), nu zero rânduri. */
  rows: number | null
  accounts: number | null
  first_date: IsoDate | null
  last_date: IsoDate | null
  /** Ultima sincronizare Airbyte (`_airbyte_extracted_at`), UTC. */
  last_synced_at: IsoDateTime | null
  metrics: string[]
  dimensions: string[]
  error: 'timeout' | 'permission' | 'failed' | 'skipped' | null
}

/** Un cont de ads găsit în Airbyte; `id` = `external_account_id` al conexiunii site-ului (`meta_ads:123`). */
export interface AirbyteAccount extends DiscoveredAccount {
  platform: AirbytePlatform
  account_id: string
  /** `null` = contul apare doar în catalogul de nume, fără rapoarte citite (nu zero rânduri). */
  rows: number | null
  first_date: IsoDate | null
  last_date: IsoDate | null
  last_synced_at: IsoDateTime | null
  tables: number
}

export type AirbyteOutcome =
  | 'ok'
  | 'budget_exhausted'
  | 'invalid_dsn'
  | 'tls_required'
  | 'host_not_allowed'
  | 'dns_failed'
  | 'auth_failed'
  | 'database_not_found'
  | 'tls_failed'
  | 'unreachable'
  | 'timeout'
  | 'permission_denied'
  | 'not_read_only'
  | 'database_error'

/** Rezultatul inspecției (funcția server `airbyte`, `inspect`); connection string-ul nu apare niciodată. */
export interface AirbyteInspection {
  outcome: AirbyteOutcome
  credential_status: CredentialStatus
  /** În română: rezumatul sau motivul. */
  message: string
  calls_today: number
  daily_limit: number
  inspected_at: IsoDateTime | null
  platforms: Array<{ platform: AirbytePlatform; label: string; tables: AirbyteTable[] }>
  accounts: AirbyteAccount[]
  truncated: boolean
}

/**
 * Starea datelor unui brand (`brand_data_status`, decizia AY; contractul: `docs/contracts/data-status.md`). Doar echipa
 * agenției o primește. Toate numerele vin calculate de server; interfața le afișează și le pune în cuvinte.
 */
export const DATA_CHANNEL_KEYS = ['ai', 'rank', 'gsc', 'ga4', 'clarity', 'social', 'mentions', 'google_ads', 'meta_ads', 'tiktok_ads'] as const
export type DataChannelKey = (typeof DATA_CHANNEL_KEYS)[number]

/** `current` = la zi · `delayed` = întârziat · `failing` = nu răspunde · `no_data` = conectat, fără date · `not_connected`. */
export const DATA_CHANNEL_STATES = ['current', 'delayed', 'failing', 'no_data', 'not_connected'] as const
export type DataChannelState = (typeof DATA_CHANNEL_STATES)[number]

export interface DataChannel {
  key: DataChannelKey
  /** Cheia sursei din `source_status` (`seranking`, `sevisible`, `planable_analytics`…); identificator intern. */
  source: string
  state: DataChannelState
  /** De ce e neconectat sau de ce nu răspunde (`no_connection`, `credential_missing`, `credential_invalid`, `no_import`); altfel `null`. */
  reason: string | null
  /** Ultima zi cu date; `null` = nicio zi. */
  data_as_of: IsoDate | null
  /** Toleranța sursei, în zile, din registrul de metrici. */
  grace_days: number | null
  /** `day` = zile cu date din 28 · `week` = săptămâni cu măsurare din 4 · `null` = acoperirea nu se aplică. */
  coverage_unit: 'day' | 'week' | null
  covered: number | null
  expected: number | null
  /** Între 0 și 1; `null` = nu se aplică sau canal neconectat (nu zero). */
  coverage: number | null
  /** Ultima dată când a intrat ceva: rulare reușită sau parțială, ori fișier importat. */
  last_import_at: IsoDateTime | null
  last_import_method: 'api' | 'csv' | null
  last_run_at: IsoDateTime | null
  last_run_status: 'succeeded' | 'partial' | 'failed' | null
  /** Codurile de eroare ale ultimei rulări, fără mesajele furnizorului. */
  last_run_errors: Array<{ code: string; dimension: string | null }>
  /** Acoperirea raportată de ultima rulare, pe seturi de date (pentru motivul unei rulări parțiale). */
  last_run_coverage: unknown
  consecutive_failures: number
}

export type DataIssue =
  | { code: 'failing'; key: DataChannelKey; cause: 'credential_invalid' | 'runs_failed'; failures: number; data_as_of: IsoDate | null }
  | { code: 'delayed'; key: DataChannelKey; data_as_of: IsoDate | null; grace_days: number | null; last_import_at: IsoDateTime | null }
  | { code: 'last_run_failed' | 'last_run_partial'; key: DataChannelKey; data_as_of: IsoDate | null }
  | { code: 'no_data'; key: DataChannelKey }
  /** Platformele AI fără niciun răspuns valid în fereastră (cheile din baza de date: `openai`, `google_ai_overview`…). */
  | { code: 'ai_engines_missing'; key: 'ai'; engines: string[] }
  | { code: 'not_connected'; items: Array<{ key: DataChannelKey; reason: string | null }> }

export interface DataStatus {
  /** Ziua de azi la București, la momentul calculului. */
  as_of: IsoDate
  /** Fereastra acoperirii: ultimele `days` zile, încheiate ieri. */
  window: { from: IsoDate; to: IsoDate; days: number }
  summary: {
    /** Canalele care nu sunt neconectate. */
    tracked: number
    current: number
    /** Media acoperirii pe canalele urmărite care au acoperire; `null` fără niciunul. */
    coverage_mean: number | null
    last_import_at: IsoDateTime | null
    definitions_total: number
    definitions_draft: number
  }
  channels: DataChannel[]
  issues: DataIssue[]
}

/** Dimensiunea din Competiție la care se referă un gol de configurare: mențiuni sau social media. */
export const SETUP_GAP_DIMENSIONS = ['listening', 'social'] as const
export type SetupGapDimension = (typeof SETUP_GAP_DIMENSIONS)[number]

/**
 * Un element din lista „De configurat” (`brand_setup_gaps`, decizia BV): ceva ce se colectează sau s-ar putea colecta,
 * dar nu ajunge în rapoarte fără o legătură făcută de om. Regulile sunt pe server; aici e doar forma.
 */
export type SetupGap =
  /** Brandul nu are un set de competitori în vigoare; numerele spun ce se urmărește deja acum. */
  | { code: 'no_competitor_set'; tracked_keywords: number; tracked_profiles: number }
  /** Setul există, dar pe această dimensiune nu se urmărește nimic. */
  | { code: 'competitor_tracking_missing'; dimension: SetupGapDimension }
  /** Un cuvânt sau un profil urmărit acum, care nu corespunde niciunui competitor din set. */
  | { code: 'tracker_unmatched'; dimension: SetupGapDimension; label: string | null; display_name: string | null; platform: string | null }
  /** Un competitor din set fără nimic urmărit pe această dimensiune; `looked_for` = ce s-a căutat. */
  | { code: 'competitor_untracked'; dimension: SetupGapDimension; member: { label: string; name: string }; looked_for: string[] }
  /** Un competitor din set fără domeniu: nu poate fi găsit în răspunsurile AI (decizia BW). */
  | { code: 'competitor_no_domain'; member: { label: string; name: string } }
  /** Trafic măsurat în fereastră, dar niciun eveniment cheie. */
  | { code: 'no_key_events'; sessions_days: number }

export interface SetupGaps {
  /** Ziua de azi la București, la momentul calculului. */
  as_of: IsoDate
  /** Fereastra pe care se judecă evenimentele cheie: ultimele `days` zile, încheiate ieri. */
  window: { from: IsoDate; to: IsoDate; days: number }
  /** Setul de competitori în vigoare azi; `null` când brandul nu are niciunul. */
  competitor_set: { version: number; effective_from: IsoDate; members: number } | null
  items: SetupGap[]
}
