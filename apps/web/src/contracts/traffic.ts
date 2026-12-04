import type { IsoDate, IsoDateTime } from './common'
import type { MetricStatus } from './metric'

/**
 * Trafic și conversii: seturile de date ale ecranului în afara metricilor din registru (spec cap. 16).
 * Nu există încă un contract de server; tipurile sunt cerințele UI-ului (`docs/design/ui-data-needs.md`).
 * Cotele, ratele și variațiile vin calculate de server.
 */
export const DEVICES = ['desktop', 'mobile', 'tablet'] as const
export type Device = (typeof DEVICES)[number]

export interface TrafficChannel {
  /** Grupul de canale GA4 (Organic Search, Direct, Paid Search, Referral, Organic Social, Email, AI referrals). */
  channel: string
  sessions: number | null
  /** Cota în totalul filtrat, în procente. */
  share_pct: number | null
  /** Variația relativă a sesiunilor față de comparație, în procente; `null` fără comparație. */
  change_pct: number | null
  /** Procent; `null` când GA4 nu îl raportează. */
  engagement_rate: number | null
  key_events: number | null
}

export interface TrafficChannels {
  channels: TrafficChannel[]
  /** `null` = toate device-urile. */
  device: Device | null
  data_as_of: IsoDate | null
}

/** Grupele de dispozitive ale raportului de trafic: cele trei din filtru, plus orice altă categorie raportată de sursă. */
export const DEVICE_GROUPS = ['mobile', 'desktop', 'tablet', 'other'] as const
export type DeviceGroup = (typeof DEVICE_GROUPS)[number]

export interface DeviceSessions {
  device: DeviceGroup
  sessions: number | null
  /** Ponderea din totalul sesiunilor, în procente, calculată de server. */
  share_pct: number | null
}

/** Treptele „De la vizită la acțiune”. O treaptă fără valoare completă pe toată perioada e `null`, nu zero. */
export interface TrafficFunnel {
  sessions: number | null
  engaged_sessions: number | null
  /** Sesiuni cu cel puțin un eveniment cheie. */
  key_event_sessions: number | null
  /** Procente din sesiuni, calculate de server. */
  engaged_pct: number | null
  key_event_pct: number | null
}

/** Sesiunile pe dispozitive și treptele (decizia BD). Vin doar când perioada e acoperită complet de raportul pe dispozitive. */
export interface TrafficDevices {
  /** Dispozitivul pe care sunt treptele; `null` = toate. Împărțirea pe dispozitive rămâne mereu întreagă. */
  device: Device | null
  sessions: number | null
  /** În ordinea sesiunilor; cel puțin un rând. */
  devices: DeviceSessions[]
  funnel: TrafficFunnel
  data_as_of: IsoDate | null
}

export interface AiReferralSource {
  domain: string
  sessions: number | null
  key_events: number | null
  /** Procent calculat de server: key events / sessions pentru aceeași sursă. */
  conversion_rate: number | null
}

export interface AiReferrals {
  sources: AiReferralSource[]
  /** Lista de domenii și regulile UTM sunt versionate (spec cap. 16). */
  rules_version: string
  rules_effective_from: IsoDate
  data_as_of: IsoDate | null
}

/** O săptămână din graficul „Vizite din asistenții AI”: luni până duminică, tăiată la capetele perioadei. */
export interface AiReferralWeek {
  week_start: IsoDate
  week_end: IsoDate
  /** Câte zile ale săptămânii au trafic colectat; 0 = săptămână fără colectare. */
  collected_days: number
}

export interface AiReferralSeries {
  domain: string
  /** Sesiunile sursei pe toată perioada. */
  sessions: number
  /** O valoare pe săptămână: `null` = săptămână fără colectare, `0` = trafic colectat, nicio vizită din sursă. */
  values: Array<number | null>
}

export interface AiReferralWeeks {
  weeks: AiReferralWeek[]
  /** Primele surse după sesiuni, în ordine. */
  series: AiReferralSeries[]
  /** Restul surselor, adunate de server; `null` când nu există. */
  other: { domains: number; sessions: number; values: Array<number | null> } | null
  rules_version: string
}

/** Valorile Clarity pe device pentru o metrică din registru. `value: null` = lipsă, nu zero. */
export interface DeviceCell {
  value: number | null
  status: MetricStatus
}

export interface ClarityDeviceRow {
  metric_key: string
  cells: Record<Device, DeviceCell>
}

export interface ClarityDevices {
  rows: ClarityDeviceRow[]
  data_as_of: IsoDate | null
}

/**
 * O săptămână din „Evoluția semnelor de frustrare”: luni până duminică, tăiată la capetele perioadei.
 * Ponderile vin calculate de server din totalurile săptămânii: `null` = fără valoare confirmată, `0` = zero măsurat.
 */
export interface UxTrendWeek {
  week_start: IsoDate
  week_end: IsoDate
  /** Câte zile ale săptămânii au comportamentul colectat; 0 = săptămână fără colectare. */
  collected_days: number
  sessions: number | null
  /** Ponderea sesiunilor cu clickuri fără efect, în procente. */
  dead_click_pct: number | null
  /** Ponderea sesiunilor cu clickuri repetate, în procente. */
  rage_click_pct: number | null
}

export interface UxTrend {
  weeks: UxTrendWeek[]
}

/** O pagină din „Pagini cu cele mai multe semne de frustrare”. Ponderile și derularea vin calculate de server. */
export interface UxPageRow {
  url: string
  sessions: number
  dead_click_pct: number | null
  rage_click_pct: number | null
  /** Derularea medie, în procente din pagină, ponderată cu sesiunile. */
  scroll_depth: number | null
}

export interface UxPages {
  /** Pragul de sesiuni sub care o pagină nu intră în listă. */
  min_sessions: number
  /** Paginile cu sesiuni în perioadă. */
  total_pages: number
  /** Paginile peste prag (lista poate fi tăiată de server). */
  eligible_pages: number
  /** În ordinea serverului: ponderea clickurilor fără efect, descrescător. */
  pages: UxPageRow[]
  data_as_of: IsoDate | null
}

export type TrackingStatus = 'ok' | 'warning' | 'problem' | 'unknown'

export interface TrackingCheck {
  id: string
  title: string
  note: string
  status: TrackingStatus
}

export interface TrackingQuality {
  checks: TrackingCheck[]
  checked_at: IsoDateTime
}
