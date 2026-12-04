import { CRAWL_BUCKETS, DEVICE_GROUPS, DEVICES, failed, INDEX_STATES, SITEMAP_STATES, type SitemapInfo, type SitemapState, type CrawlBucket, METRIC_STATUSES, notConnected, ready, type AiReferralSeries, type SearchSplit, type ShareOfSearch, type ShareOfSearchEntity, type AiReferralWeek, type AiReferralWeeks, type AiReferrals, type ClarityDevices, type Device, type UxPageRow, type UxTrendWeek, type IndexState, type IndexStatus, type IndexedUrl, type LandingPage, type RankCounts, type RankWeek, type SearchKeyword, type SearchProvider, type SearchQueryRow, type TrackingCheck, type TrackingQuality, type TrackingStatus, type DeviceGroup, type DeviceSessions, type TrafficChannels, type TrafficDevices, type TrafficFunnel, type TrafficProvider } from '../../contracts'
import { formatDate, formatMetricValue } from '../../lib/format'
import { serverPeriodKind } from '../../lib/period'
import { parseAiCrawlerAccess } from './crawlerAccess'
import type { DataClient } from './dataClient'
import { QUERY_FAILED } from './dataClient'

const CONTRACT = 'Răspunsul serverului nu respectă contractul așteptat. Reîncearcă sau anunță echipa tehnică.'
const rpcError = (e: { code?: string } | null) => (e?.code === '42501' ? 'Nu ai acces la acest spațiu de brand.' : QUERY_FAILED)
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null)
/** Rezultatele îmbogățite ale unui URL: fără câmpurile lor, răspunsul nu respectă contractul (nu presupunem „necitit”). */
function richChecked(u: Record<string, unknown>): boolean {
  if (typeof u.rich_checked !== 'boolean') throw new Error(CONTRACT)
  return u.rich_checked
}
function richTypes(u: Record<string, unknown>): string[] {
  const t = u.rich_types
  if (!Array.isArray(t) || !t.every((x) => typeof x === 'string' && x !== '')) throw new Error(CONTRACT)
  // O inspecție care nu a citit rezultatele îmbogățite nu poate avea tipuri sau verdict.
  if (u.rich_checked === false && (t.length > 0 || (u.rich_verdict !== null && u.rich_verdict !== undefined))) throw new Error(CONTRACT)
  return t as string[]
}

const GA4_OFF = 'Traficul pe site nu este încă colectat pentru acest brand.'
const UX_OFF = 'Comportamentul pe site nu este încă colectat pentru acest brand.'
/** `null` (lipsă) sau un număr; orice altceva (text, obiect, câmp absent) încalcă contractul. */
const nullableNumber = (v: unknown): boolean => v === null || (v !== undefined && v !== '' && typeof v !== 'boolean' && typeof v !== 'object' && Number.isFinite(Number(v)))
/** Câte surse AI au linie proprie în grafic; restul vin adunate de server. */
const AI_TOP_SOURCES = 3
const TRACKING_STATUSES: readonly TrackingStatus[] = ['ok', 'warning', 'problem', 'unknown']
const pct = (v: unknown) => formatMetricValue(num(v), 'percent') ?? 'necunoscut'
const days = (n: number) => (n === 1 ? '1 zi' : `${n} ${n % 100 === 0 || n % 100 >= 20 ? 'de ' : ''}zile`)

/**
 * Textul fiecărei verificări. Starea și pragurile vin de pe server (`brand_tracking_quality`); aici se alege doar
 * formularea în română. O verificare necunoscută oprește ecranul, ca la orice răspuns în afara contractului.
 */
function trackingCheck(c: Record<string, unknown>): TrackingCheck {
  const status = c.status as TrackingStatus
  if (!TRACKING_STATUSES.includes(status)) throw new Error(CONTRACT)
  const id = String(c.id)
  switch (id) {
    case 'key_events': {
      const n = num(c.event_names) ?? 0
      return {
        id, status, title: 'Evenimente cheie (key events)',
        note: n > 0 ? `${n === 1 ? 'Un eveniment cheie a' : `${n} evenimente cheie au`} înregistrat date în perioadă.` : 'Niciun eveniment cheie cu date în perioadă: conversiile nu pot fi măsurate până sunt definite evenimente cheie pe site.',
      }
    }
    case 'daily_coverage': {
      const covered = num(c.covered_days) ?? 0
      const expected = num(c.expected_days) ?? 0
      const note =
        status === 'unknown' ? 'Perioada aleasă nu are încă zile colectate.'
        : status === 'ok' ? `Toate cele ${days(expected)} colectate au sesiuni.`
        : `${days(expected - covered)} din ${expected} fără nicio sesiune: fie nu a existat trafic, fie tagul de măsurare nu a trimis date în acele zile.`
      return { id, status, title: 'Zile cu sesiuni înregistrate', note }
    }
    case 'reconciliation': {
      const range = typeof c.period_start === 'string' && typeof c.period_end === 'string' ? ` (${formatDate(c.period_start)} - ${formatDate(c.period_end)})` : ''
      const note =
        status === 'unknown' ? 'Nu există o reconciliere a sesiunilor pentru perioada aleasă.'
        : status === 'ok' ? `Totalul nostru de sesiuni se potrivește cu cel raportat de platforma de măsurare${range}, în toleranța de ${pct(c.tolerance_pct)}.`
        : `Totalul nostru de sesiuni diferă cu ${pct(Math.abs(num(c.difference_pct) ?? 0))} de cel raportat de platforma de măsurare${range}, peste toleranța de ${pct(c.tolerance_pct)}.`
      return { id, status, title: 'Reconciliere cu totalul raportat', note }
    }
    case 'unassigned':
      return {
        id, status, title: 'Trafic fără canal (Unassigned)',
        note: status === 'unknown' ? 'Fără sesiuni în perioadă.' : `${pct(c.share_pct)} din sesiuni nu au canal atribuit (prag de avertizare: ${pct(c.threshold_pct)}). Cauza obișnuită: linkuri de campanie fără parametri UTM corecți.`,
      }
    case 'landing_not_set':
      return {
        id, status, title: 'Sesiuni fără landing page',
        note: status === 'unknown' ? 'Fără sesiuni în perioadă.' : `${pct(c.share_pct)} din sesiuni nu au landing page (prag de avertizare: ${pct(c.threshold_pct)}). Apar când site-ul trimite evenimente fără nicio afișare de pagină.`,
      }
    default:
      throw new Error(CONTRACT)
  }
}

/** Trafic din SQL (D-14): canale GA4 și Clarity pe device; RPC INVOKER, formule în `metrics`. */
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const wholeNumber = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const shareOrNull = (v: unknown): boolean => v === null || (nullableNumber(v) && Number(v) >= 0 && Number(v) <= 100)

/**
 * Validează răspunsul `brand_share_of_search`. Întoarce cota, `{ missing }` când serverul spune că nu se poate calcula
 * (cu motivul lui) sau `null` când răspunsul nu respectă contractul. Nimic nu se completează și nu se recalculează aici.
 */
export function parseShareOfSearch(d: Record<string, unknown>): ShareOfSearch | { missing: string } | null {
  if (!Array.isArray(d.entities) || d.entities.length === 0 || !isObject(d.channel)) return null
  const c = d.channel
  if (c.key !== 'search' || (c.status !== 'ok' && c.status !== 'partial' && c.status !== 'unavailable') || !isObject(c.cells)) return null
  if (c.reason !== null && typeof c.reason !== 'string') return null
  if (c.status === 'unavailable') return typeof c.reason === 'string' && c.reason !== '' ? { missing: c.reason } : null
  if (c.status === 'partial' && !c.reason) return null
  if (c.data_as_of !== null && (typeof c.data_as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(c.data_as_of))) return null
  const total = num(c.total)
  if (total === null || total <= 0 || !isObject(c.rank)) return null
  const { position, of } = c.rank
  if (!wholeNumber(position) || !wholeNumber(of) || position < 1 || position > of) return null
  const entities: ShareOfSearchEntity[] = []
  const ids = new Set<string>()
  for (const e of d.entities as unknown[]) {
    if (!isObject(e) || typeof e.id !== 'string' || typeof e.name !== 'string' || e.name === '' || (e.kind !== 'brand' && e.kind !== 'competitor') || ids.has(e.id)) return null
    const cell = c.cells[e.id]
    if (!isObject(cell) || typeof cell.included !== 'boolean' || !nullableNumber(cell.value) || !shareOrNull(cell.share_pct)) return null
    if (cell.reason !== null && typeof cell.reason !== 'string') return null
    // O entitate inclusă are volum și cotă; una lăsată pe dinafară nu are niciuna (lipsa nu e zero).
    if (cell.included !== (cell.value !== null) || cell.included !== (cell.share_pct !== null)) return null
    ids.add(e.id)
    entities.push({ id: e.id, name: e.name, kind: e.kind, volume: num(cell.value), share_pct: num(cell.share_pct), included: cell.included, reason: cell.reason })
  }
  if (Object.keys(c.cells).length !== entities.length) return null
  // Brandul e primul și are cotă; altfel serverul ar fi spus `unavailable`.
  if (entities[0]!.kind !== 'brand' || !entities[0]!.included || entities.slice(1).some((e) => e.kind === 'brand')) return null
  if (of !== entities.filter((e) => e.included).length) return null
  return { status: c.status, reason: c.reason, data_as_of: c.data_as_of as string | null, total, entities, rank: { position, of } }
}

/** Validează răspunsul `brand_search_split`; `null` = în afara contractului. */
export function parseSearchSplit(d: Record<string, unknown>): SearchSplit | null {
  if (!wholeNumber(d.terms) || d.terms < 1 || !nullableNumber(d.total_clicks)) return null
  const part = (v: unknown, withQueries: boolean) => {
    if (!isObject(v) || !nullableNumber(v.clicks) || !shareOrNull(v.share)) return null
    if (withQueries && !wholeNumber(v.queries)) return null
    return { clicks: num(v.clicks), share: num(v.share), queries: withQueries ? (v.queries as number) : 0 }
  }
  const brand = part(d.brand, true)
  const generic = part(d.generic, true)
  const rest = part(d.unspecified, false)
  if (!brand || !generic || !rest) return null
  // Cele două grupe vin împreună: ori sunt interogări în perioadă (și amândouă au un număr), ori nu sunt deloc.
  if ((brand.clicks === null) !== (generic.clicks === null)) return null
  return { terms: d.terms, total_clicks: num(d.total_clicks), brand, generic, unspecified: { clicks: rest.clicks, share: rest.share } }
}

const NO_DEVICE_DAYS = 'Nicio zi cu trafic colectat în perioada aleasă.'

/**
 * Validează răspunsul `brand_traffic_devices` (decizia BD). `{ missing }` = perioada nu e acoperită complet de raportul pe
 * dispozitive sau nu are nicio zi cu date (blocurile nu se desenează); `null` = în afara contractului.
 */
export function parseTrafficDevices(d: Record<string, unknown>): TrafficDevices | { missing: string } | null {
  const cov = d.coverage
  if (typeof d.complete !== 'boolean' || !isObject(cov) || !wholeNumber(cov.traffic_days) || !wholeNumber(cov.missing_days)) return null
  if (cov.covered_from !== null && typeof cov.covered_from !== 'string') return null
  if (cov.missing_days > cov.traffic_days) return null
  if (!d.complete) {
    if (cov.missing_days === 0) return null
    if (cov.covered_from === null) return { missing: 'Împărțirea traficului pe dispozitive nu a fost colectată încă. Apare după următoarea actualizare a traficului.' }
    return { missing: `Împărțirea traficului pe dispozitive e colectată din ${formatDate(cov.covered_from)}. ${cov.missing_days === 1 ? 'O zi cu trafic din perioada aleasă nu o are' : `${days(cov.missing_days)} cu trafic din perioada aleasă nu o au`}, așa că nu afișăm numere pe o parte din perioadă.` }
  }
  if (cov.missing_days !== 0) return null
  if (d.device !== null && !(DEVICES as readonly unknown[]).includes(d.device)) return null
  if (!Array.isArray(d.devices) || !isObject(d.funnel) || !nullableNumber(d.sessions)) return null
  if (d.data_as_of !== null && typeof d.data_as_of !== 'string') return null

  const whole = (v: unknown): boolean => v === null || (nullableNumber(v) && Number.isInteger(Number(v)) && Number(v) >= 0)
  const total = num(d.sessions)
  if (!whole(d.sessions)) return null
  const devices: DeviceSessions[] = []
  const seen = new Set<string>()
  for (const x of d.devices as unknown[]) {
    if (!isObject(x) || !(DEVICE_GROUPS as readonly unknown[]).includes(x.device) || seen.has(x.device as string)) return null
    if (!whole(x.sessions) || !shareOrNull(x.share_pct)) return null
    seen.add(x.device as string)
    devices.push({ device: x.device as DeviceGroup, sessions: num(x.sessions), share_pct: num(x.share_pct) })
  }
  if (devices.length === 0) return total === null ? { missing: NO_DEVICE_DAYS } : null
  // Dispozitivele sunt o împărțire a totalului: dacă toate au un număr, se adună exact la el.
  if (devices.every((x) => x.sessions !== null) && devices.reduce((n, x) => n + (x.sessions ?? 0), 0) !== total) return null

  const f = d.funnel
  if (!whole(f.sessions) || !whole(f.engaged_sessions) || !whole(f.key_event_sessions) || !shareOrNull(f.engaged_pct) || !shareOrNull(f.key_event_pct)) return null
  const funnel: TrafficFunnel = { sessions: num(f.sessions), engaged_sessions: num(f.engaged_sessions), key_event_sessions: num(f.key_event_sessions), engaged_pct: num(f.engaged_pct), key_event_pct: num(f.key_event_pct) }
  // O treaptă nu poate depăși sesiunile, iar fără filtru prima treaptă e totalul dispozitivelor.
  if (funnel.sessions !== null && [funnel.engaged_sessions, funnel.key_event_sessions].some((v) => v !== null && v > funnel.sessions!)) return null
  if (funnel.sessions === null && (funnel.engaged_pct !== null || funnel.key_event_pct !== null)) return null
  if (d.device === null && funnel.sessions !== total) return null
  return { device: d.device as Device | null, sessions: total, devices, funnel, data_as_of: (d.data_as_of as string | null) ?? null }
}

export function createSupabaseTraffic(client: DataClient): TrafficProvider {
  return {
    async channels(ctx, device) {
      // GA4 nu e colectat pe device: nu arătăm canale nefiltrate sub un filtru de device.
      if (device) return notConnected('Defalcarea pe dispozitiv nu este colectată; canalele sunt disponibile doar pentru toate dispozitivele.')
      const { data, error } = await client.rpc('brand_traffic_channels', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to, p_kind: serverPeriodKind(ctx.period.preset, ctx.comparison) })
      if (error) return failed(rpcError(error))
      const d = data as { connected?: boolean; channels?: Array<Record<string, unknown>>; data_as_of?: string | null } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected(GA4_OFF)
      const out: TrafficChannels = {
        device: null,
        data_as_of: d.data_as_of ?? null,
        channels: (d.channels ?? []).map((c) => ({
          channel: String(c.channel), sessions: num(c.sessions), share_pct: num(c.share_pct), change_pct: num(c.change_pct),
          engagement_rate: num(c.engagement_rate), key_events: num(c.key_events),
        })),
      }
      return ready(out)
    },

    // Regulile de clasificare sunt versionate pe server (`metrics.ai_referral_rule_list`, J-1); aici doar se citesc.
    async aiReferrals(ctx) {
      const { data, error } = await client.rpc('brand_ai_referrals', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = data as { connected?: boolean; sources?: Array<Record<string, unknown>>; rules_version?: unknown; rules_effective_from?: unknown; data_as_of?: string | null } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected(GA4_OFF)
      if (typeof d.rules_version !== 'string' || typeof d.rules_effective_from !== 'string') return failed(CONTRACT)
      const out: AiReferrals = {
        sources: (d.sources ?? []).map((r) => ({ domain: String(r.domain), sessions: num(r.sessions), key_events: num(r.key_events), conversion_rate: num(r.conversion_rate) })),
        rules_version: d.rules_version,
        rules_effective_from: d.rules_effective_from,
        data_as_of: d.data_as_of ?? null,
      }
      return ready(out)
    },

    // Aceleași vizite, pe săptămâni: gruparea, primele surse și restul adunat vin din `brand_ai_referral_weeks`.
    async aiReferralWeeks(ctx) {
      const { data, error } = await client.rpc('brand_ai_referral_weeks', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to, p_top: AI_TOP_SOURCES })
      if (error) return failed(rpcError(error))
      const d = data as { connected?: boolean; weeks?: unknown; series?: unknown; other?: unknown; rules_version?: unknown } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected(GA4_OFF)
      if (!Array.isArray(d.weeks) || !Array.isArray(d.series) || typeof d.rules_version !== 'string') return failed(CONTRACT)
      const n = d.weeks.length
      // O valoare pe săptămână; `null` rămâne `null` (săptămână fără colectare), nu devine zero.
      const values = (v: unknown): Array<number | null> | null => (Array.isArray(v) && v.length === n && v.every((x) => x === null || Number.isFinite(Number(x))) ? v.map((x) => (x === null ? null : Number(x))) : null)
      const weeks: AiReferralWeek[] = []
      for (const w of d.weeks as Array<Record<string, unknown>>) {
        const days = num(w.collected_days)
        if (typeof w.week_start !== 'string' || typeof w.week_end !== 'string' || days === null) return failed(CONTRACT)
        weeks.push({ week_start: w.week_start, week_end: w.week_end, collected_days: days })
      }
      const series: AiReferralSeries[] = []
      for (const s of d.series as Array<Record<string, unknown>>) {
        const v = values(s.values)
        const total = num(s.sessions)
        if (typeof s.domain !== 'string' || v === null || total === null) return failed(CONTRACT)
        series.push({ domain: s.domain, sessions: total, values: v })
      }
      let other: AiReferralWeeks['other'] = null
      if (d.other !== null && d.other !== undefined) {
        const o = d.other as Record<string, unknown>
        const v = values(o.values)
        const total = num(o.sessions)
        const domains = num(o.domains)
        if (v === null || total === null || domains === null) return failed(CONTRACT)
        other = { domains, sessions: total, values: v }
      }
      return ready({ weeks, series, other, rules_version: d.rules_version })
    },

    // Împărțirea pe dispozitive și treptele vin dintr-un singur raport (`brand_traffic_devices`); aici doar se validează.
    async devices(ctx, device) {
      const { data, error } = await client.rpc('brand_traffic_devices', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to, p_device: device })
      if (error) return failed(rpcError(error))
      const d = data as Record<string, unknown> | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected(GA4_OFF)
      const out = parseTrafficDevices(d)
      if (out === null) return failed(CONTRACT)
      if ('missing' in out) return notConnected(out.missing)
      // Serverul spune pe ce dispozitiv a calculat treptele: trebuie să fie cel cerut.
      if (out.device !== device) return failed(CONTRACT)
      return ready(out)
    },

    // Ponderile pe săptămâni vin calculate din `brand_ux_trend`; `null` rămâne `null` (fără valoare confirmată), nu devine zero.
    async uxTrend(ctx) {
      const { data, error } = await client.rpc('brand_ux_trend', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = data as { connected?: boolean; weeks?: unknown } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected(UX_OFF)
      if (!Array.isArray(d.weeks)) return failed(CONTRACT)
      const weeks: UxTrendWeek[] = []
      for (const w of d.weeks as Array<Record<string, unknown>>) {
        const days = num(w.collected_days)
        if (typeof w.week_start !== 'string' || typeof w.week_end !== 'string' || days === null) return failed(CONTRACT)
        if (!nullableNumber(w.sessions) || !nullableNumber(w.dead_click_pct) || !nullableNumber(w.rage_click_pct)) return failed(CONTRACT)
        weeks.push({ week_start: w.week_start, week_end: w.week_end, collected_days: days, sessions: num(w.sessions), dead_click_pct: num(w.dead_click_pct), rage_click_pct: num(w.rage_click_pct) })
      }
      return ready({ weeks })
    },

    // Pragul, ordinea și ponderile vin din `brand_ux_pages`; aici nu se filtrează și nu se recalculează nimic.
    async uxPages(ctx) {
      const { data, error } = await client.rpc('brand_ux_pages', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = data as { connected?: boolean; min_sessions?: unknown; total_pages?: unknown; eligible_pages?: unknown; pages?: unknown; data_as_of?: unknown } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected(UX_OFF)
      const min = num(d.min_sessions)
      const total = num(d.total_pages)
      const eligible = num(d.eligible_pages)
      if (min === null || total === null || eligible === null || !Array.isArray(d.pages)) return failed(CONTRACT)
      if (d.data_as_of !== null && d.data_as_of !== undefined && typeof d.data_as_of !== 'string') return failed(CONTRACT)
      const pages: UxPageRow[] = []
      for (const p of d.pages as Array<Record<string, unknown>>) {
        const sessions = num(p.sessions)
        if (typeof p.url !== 'string' || p.url === '' || sessions === null) return failed(CONTRACT)
        if (!nullableNumber(p.dead_click_pct) || !nullableNumber(p.rage_click_pct) || !nullableNumber(p.scroll_depth)) return failed(CONTRACT)
        pages.push({ url: p.url, sessions, dead_click_pct: num(p.dead_click_pct), rage_click_pct: num(p.rage_click_pct), scroll_depth: num(p.scroll_depth) })
      }
      return ready({ min_sessions: min, total_pages: total, eligible_pages: eligible, pages, data_as_of: (d.data_as_of as string | null | undefined) ?? null })
    },

    async clarityDevices(ctx) {
      const { data, error } = await client.rpc('brand_clarity_devices', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = data as { connected?: boolean; rows?: Array<{ metric_key: string; cells: Record<string, { value: unknown; status: unknown }> }>; data_as_of?: string | null } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected(UX_OFF)
      try {
        const out: ClarityDevices = {
          data_as_of: d.data_as_of ?? null,
          rows: (d.rows ?? []).map((r) => ({
            metric_key: r.metric_key,
            cells: Object.fromEntries(
              DEVICES.map((dev: Device) => {
                const c = r.cells[dev]
                if (!c || !(METRIC_STATUSES as readonly string[]).includes(String(c.status))) throw new Error(CONTRACT)
                return [dev, { value: num(c.value), status: c.status as ClarityDevices['rows'][number]['cells'][Device]['status'] }]
              }),
            ) as Record<Device, ClarityDevices['rows'][number]['cells'][Device]>,
          })),
        }
        return ready(out)
      } catch {
        return failed(CONTRACT)
      }
    },

    // Stările și pragurile vin din `brand_tracking_quality` (J-2, J-3); fără nicio colectare GA4 nu există verificări.
    async trackingQuality(ctx) {
      const { data, error } = await client.rpc('brand_tracking_quality', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = data as { connected?: boolean; checked_at?: string | null; checks?: Array<Record<string, unknown>> } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected(GA4_OFF)
      if (!d.checked_at || !Array.isArray(d.checks) || d.checks.length === 0) return notConnected('Traficul pe site e conectat, dar nu are încă nicio colectare: verificările apar după prima sincronizare.')
      try {
        const out: TrackingQuality = { checks: d.checks.map(trackingCheck), checked_at: d.checked_at }
        return ready(out)
      } catch {
        return failed(CONTRACT)
      }
    },
  }
}

/** Refuzul RLS și regulile listei prioritare, în română; restul erorilor nu își arată detaliile. */
function indexWriteError(e: { code?: string; message?: string }, fallback: string): string {
  if (e.code === '42501') return 'Nu ai dreptul să modifici lista de URL-uri a acestui brand.'
  if (e.code === '23505') return 'URL-ul e deja în listă.'
  if (e.code === '23514') return /150/.test(e.message ?? '') ? 'Lista are deja 150 de URL-uri prioritare. Șterge unul ca să adaugi altul.' : 'Adresa trebuie să înceapă cu http:// sau https:// și să nu conțină spații.'
  return fallback
}

/** SEO din SQL (D-14): keywords SEOmonitor și landing pages Search Console. */
/** Câte interogări cere tabelul „Ce caută oamenii”; serverul spune câte sunt în total. */
const QUERY_LIMIT = 50
const RANK_KEYS = ['top3', 'top10', 'top20', 'beyond', 'unranked', 'unreadable', 'total'] as const satisfies ReadonlyArray<keyof RankCounts>

export function createSupabaseSearch(client: DataClient): SearchProvider {
  return {
    async keywords(ctx, f) {
      const { data, error } = await client.rpc('brand_search_keywords', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to, p_keyword_type: f.keywordType })
      if (error) return failed(rpcError(error))
      const d = data as { connected?: boolean; keywords?: Array<Record<string, unknown>> } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected('Pozițiile în căutări nu sunt încă colectate pentru acest brand.')
      return ready(
        (d.keywords ?? []).map<SearchKeyword>((k) => ({
          id: String(k.id), keyword: String(k.keyword), url: String(k.url ?? ''), volume: num(k.volume),
          volume_as_of: typeof k.volume_as_of === 'string' ? k.volume_as_of : null,
          rank_mobile: num(k.rank_mobile), rank_desktop: num(k.rank_desktop), change_mobile: num(k.change_mobile),
          is_brand: k.is_brand === true, competitor: null, shared: k.shared === true,
        })),
      )
    },

    async landingPages(ctx) {
      const { data, error } = await client.rpc('brand_landing_pages', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = data as { connected?: boolean; pages?: Array<Record<string, unknown>> } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected('Căutările Google nu sunt încă colectate pentru acest brand.')
      return ready(
        (d.pages ?? []).map<LandingPage>((p) => ({
          url: String(p.url), clicks: num(p.clicks), impressions: num(p.impressions), ctr: num(p.ctr), position: num(p.position), key_events: num(p.key_events), shared: p.shared === true,
        })),
      )
    },

    // „Ce caută oamenii”: adunarea, rata de click și poziția ponderată vin din `brand_search_queries`.
    async queries(ctx) {
      const { data, error } = await client.rpc('brand_search_queries', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to, p_limit: QUERY_LIMIT })
      if (error) return failed(rpcError(error))
      const d = data as { connected?: boolean; total_queries?: unknown; queries?: unknown } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected('Căutările Google nu sunt încă colectate pentru acest brand.')
      const total = num(d.total_queries)
      const configured = (d as { terms_configured?: unknown }).terms_configured
      if (total === null || !Array.isArray(d.queries) || typeof configured !== 'boolean') return failed(CONTRACT)
      const rows: SearchQueryRow[] = []
      for (const q of d.queries as Array<Record<string, unknown>>) {
        if (typeof q.query !== 'string' || (q.is_brand !== null && typeof q.is_brand !== 'boolean')) return failed(CONTRACT)
        // Fără termeni de brand, serverul nu clasifică nimic; un tip venit totuși e în afara contractului.
        if (!configured && q.is_brand !== null) return failed(CONTRACT)
        rows.push({ query: q.query, is_brand: q.is_brand, clicks: num(q.clicks), impressions: num(q.impressions), ctr: num(q.ctr), position: num(q.position) })
      }
      return ready({ total_queries: total, terms_configured: configured, rows })
    },

    // „Cota de căutare”: volumele, cotele și locul vin din `brand_share_of_search` (aceeași regulă ca în Competiție).
    async shareOfSearch(ctx) {
      const { data, error } = await client.rpc('brand_share_of_search', { p_brand_id: ctx.brandId, p_on: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = data as Record<string, unknown> | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected('Pozițiile în căutări nu sunt încă colectate pentru acest brand.')
      if (typeof d.has_set !== 'boolean') return failed(CONTRACT)
      if (!d.has_set) return notConnected('Brandul nu are încă un set de competitori cu care să fie comparat.')
      const parsed = parseShareOfSearch(d)
      if (parsed === null) return failed(CONTRACT)
      return 'missing' in parsed ? notConnected(parsed.missing) : ready(parsed)
    },

    // „Căutări de brand și căutări generice”: clasificarea și adunarea sunt în `brand_search_split`.
    async brandSplit(ctx) {
      const { data, error } = await client.rpc('brand_search_split', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = data as Record<string, unknown> | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected('Căutările Google nu sunt încă colectate pentru acest brand.')
      if (typeof d.configured !== 'boolean') return failed(CONTRACT)
      if (!d.configured) return notConnected('Brandul nu are încă termeni de brand configurați.')
      const parsed = parseSearchSplit(d)
      if (parsed === null) return failed(CONTRACT)
      // Fără nicio interogare raportată în perioadă nu există ce împărți: lipsă de date, nu zero.
      if (parsed.brand.clicks === null) return notConnected('Nicio interogare cu date în perioada aleasă.')
      return ready(parsed)
    },

    // „Distribuția pozițiilor”: numărătoarea pe intervale e în `brand_rank_distribution`, pe dispozitivul cardurilor.
    async rankDistribution(ctx) {
      const { data, error } = await client.rpc('brand_rank_distribution', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to, p_device: ctx.filters?.device === 'mobile' ? 'mobile' : 'desktop' })
      if (error) return failed(rpcError(error))
      const d = data as { connected?: boolean; device?: unknown; weeks?: unknown } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected('Pozițiile în căutări nu sunt încă colectate pentru acest brand.')
      if ((d.device !== 'desktop' && d.device !== 'mobile') || !Array.isArray(d.weeks)) return failed(CONTRACT)
      const weeks: RankWeek[] = []
      for (const w of d.weeks as Array<Record<string, unknown>>) {
        if (typeof w.week_start !== 'string' || typeof w.week_end !== 'string') return failed(CONTRACT)
        // Săptămâna fără colectare vine cu `observed_on` null și fără numere: rămâne lipsă, nu devine zero.
        if (w.observed_on === null || w.observed_on === undefined) {
          weeks.push({ week_start: w.week_start, week_end: w.week_end, observed_on: null, counts: null })
          continue
        }
        const c = Object.fromEntries(RANK_KEYS.map((k) => [k, num(w[k])])) as Record<keyof RankCounts, number | null>
        if (typeof w.observed_on !== 'string' || Object.values(c).some((v) => v === null)) return failed(CONTRACT)
        weeks.push({ week_start: w.week_start, week_end: w.week_end, observed_on: w.observed_on, counts: c as RankCounts })
      }
      return ready({ device: d.device, weeks })
    },

    // SEOmonitor nu dă pozițiile organice ale concurenților (doar în AI Search): golurile nu se pot calcula încă.
    contentGaps: async () => notConnected('Pozițiile organice ale competitorilor nu sunt colectate; golurile de conținut apar după adăugarea lor.'),

    // Indexare (L): starea și numărul de URL-uri vin clasificate de `brand_index_status`.
    async indexStatus(brandId) {
      const { data, error } = await client.rpc('brand_index_status', { p_brand_id: brandId })
      if (error) return failed(rpcError(error))
      const d = data as { connected?: boolean; inspected_on?: string | null; summary?: Record<string, unknown>; urls?: Array<Record<string, unknown>>; priority_urls?: Array<Record<string, unknown>> } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected('Căutările Google nu sunt încă colectate pentru acest brand.')
      const s = d.summary
      if (!s || !Array.isArray(d.urls) || !Array.isArray(d.priority_urls)) return failed(CONTRACT)
      const count = (k: string) => num(s[k])
      const summary = { total: count('total'), indexed: count('indexed'), not_indexed: count('not_indexed'), unknown: count('unknown'), canonical_mismatch: count('canonical_mismatch') }
      if (Object.values(summary).some((v) => v === null)) return failed(CONTRACT)
      // Intervalele de prospețime le numără serverul; un răspuns fără ele nu se completează cu zero.
      const c = (d as { crawl?: Record<string, unknown> }).crawl
      if (!c) return failed(CONTRACT)
      const crawl = { within_7: num(c.within_7), within_14: num(c.within_14), within_30: num(c.within_30), older: num(c.older), unknown: num(c.unknown), recent: num(c.recent) }
      if (Object.values(crawl).some((v) => v === null)) return failed(CONTRACT)
      const str = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null)
      // Datele structurate și sitemapurile (decizia BC): numărate și clasificate de server; un răspuns fără ele e respins.
      const sd = (d as { structured_data?: Record<string, unknown> }).structured_data
      const sm = (d as { sitemaps?: Record<string, unknown> }).sitemaps
      if (!sd || !Array.isArray(sd.types) || !sm || !Array.isArray(sm.items) || !(sm.checked_on === null || typeof sm.checked_on === 'string')) return failed(CONTRACT)
      const structured = { checked: num(sd.checked), detected: num(sd.detected), valid: num(sd.valid) }
      if (Object.values(structured).some((v) => v === null || v < 0 || !Number.isInteger(v))) return failed(CONTRACT)
      if (structured.detected! > structured.checked! || structured.valid! > structured.checked!) return failed(CONTRACT)
      const countOrNull = (v: unknown): number | null | undefined => (v === null ? null : typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined)
      try {
        const out: IndexStatus = {
          inspected_on: str(d.inspected_on),
          summary: summary as IndexStatus['summary'],
          crawl: crawl as IndexStatus['crawl'],
          structured_data: {
            checked: structured.checked!, detected: structured.detected!, valid: structured.valid!,
            types: (sd.types as Array<Record<string, unknown>>).map((t) => {
              const urls = num(t?.urls)
              if (typeof t?.type !== 'string' || t.type === '' || urls === null || urls < 1 || urls > structured.checked!) throw new Error(CONTRACT)
              return { type: t.type, urls }
            }),
          },
          sitemaps: {
            checked_on: sm.checked_on as string | null,
            items: (sm.items as Array<Record<string, unknown>>).map((m): SitemapInfo => {
              const errors = countOrNull(m?.errors), warnings = countOrNull(m?.warnings), urls = countOrNull(m?.urls_submitted)
              if (typeof m?.path !== 'string' || m.path === '' || !(SITEMAP_STATES as readonly string[]).includes(String(m.state)) || errors === undefined || warnings === undefined || urls === undefined) throw new Error(CONTRACT)
              return {
                path: m.path, is_index: typeof m.is_index === 'boolean' ? m.is_index : null, type: str(m.type), state: m.state as SitemapState,
                last_submitted: str(m.last_submitted), last_downloaded: str(m.last_downloaded), errors, warnings, urls_submitted: urls,
              }
            }),
          },
          urls: d.urls.map((u): IndexedUrl => {
            if (typeof u.url !== 'string' || typeof u.inspected_on !== 'string' || !(INDEX_STATES as readonly string[]).includes(String(u.state))) throw new Error(CONTRACT)
            if (!(CRAWL_BUCKETS as readonly string[]).includes(String(u.crawl_bucket))) throw new Error(CONTRACT)
            return {
              url: u.url, priority: u.priority === true, state: u.state as IndexState,
              verdict: str(u.verdict), coverage_state: str(u.coverage_state), indexing_state: str(u.indexing_state), robots_txt_state: str(u.robots_txt_state),
              page_fetch_state: str(u.page_fetch_state), crawled_as: str(u.crawled_as), last_crawl_time: str(u.last_crawl_time),
              crawl_age_days: num(u.crawl_age_days), crawl_bucket: u.crawl_bucket as CrawlBucket,
              google_canonical: str(u.google_canonical), user_canonical: str(u.user_canonical),
              canonical_matches: typeof u.canonical_matches === 'boolean' ? u.canonical_matches : null,
              rich_checked: richChecked(u), rich_verdict: str(u.rich_verdict), rich_valid: typeof u.rich_valid === 'boolean' ? u.rich_valid : null, rich_types: richTypes(u),
              inspected_on: u.inspected_on,
            }
          }),
          priority_urls: d.priority_urls.map((p) => {
            if (typeof p.id !== 'string' || typeof p.url !== 'string') throw new Error(CONTRACT)
            return { id: p.id, url: p.url, inspected: p.inspected === true }
          }),
        }
        if (out.sitemaps.checked_on === null && out.sitemaps.items.length > 0) return failed(CONTRACT)
        return ready(out)
      } catch {
        return failed(CONTRACT)
      }
    },

    async addIndexUrl(brand, url) {
      const { data: auth } = await client.auth.getSession()
      const me = auth.session?.user.id
      if (!me) return failed('Sesiunea a expirat. Autentifică-te din nou.')
      const { error } = await client.from('index_urls').insert({ tenant_id: brand.tenant_id, brand_id: brand.id, url: url.trim(), created_by: me })
      return error ? failed(indexWriteError(error, 'URL-ul nu a putut fi adăugat. Reîncearcă.')) : ready(null)
    },

    async removeIndexUrl(id) {
      const { error } = await client.from('index_urls').delete().eq('id', id)
      return error ? failed(indexWriteError(error, 'URL-ul nu a putut fi șters. Reîncearcă.')) : ready(null)
    },

    // „Accesul roboților AI” (decizia BG): starea fiecărui robot o hotărăște `brand_ai_crawler_access`, din regulile fișierului.
    async aiCrawlerAccess(brandId) {
      const { data, error } = await client.rpc('brand_ai_crawler_access', { p_brand_id: brandId })
      return error ? failed(rpcError(error)) : parseAiCrawlerAccess(data)
    },
  }
}
