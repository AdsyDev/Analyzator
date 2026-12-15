// Răspunsurile SE Ranking (Project API) → rândurile din keywords, rank_observations și seomonitor_group_visibility_daily
// (aceleași tabele ca arhiva SEOmonitor; decizia CF-14). Validare tolerantă (Zod, passthrough): câmpurile necunoscute nu
// opresc parsarea. Reguli: o valoare absentă rămâne NULL (0 rămâne 0); `pos: 0` înseamnă „negăsit” (documentat) și nu
// primește o poziție; `value` vine când text, când număr (documentat) și se citește ca număr.

import { z } from 'zod'
import { isIsoDate } from '../google/dates.ts'
import type { Row } from '../shared/supabase-rest.ts'
import { NO_GROUP_ID, PROJECT_GROUP_ID, SERANKING_SCHEMA_VERSION } from './config.ts'

const id = z.union([z.number(), z.string()])

export const SiteSchema = z.object({ id, name: z.string(), is_active: z.unknown().optional() }).passthrough()
export const SiteEngineSchema = z.object({ site_engine_id: id, search_engine_id: id, keyword_count: z.unknown().optional() }).passthrough()
export const CatalogueEngineSchema = z.object({ id, name: z.string() }).passthrough()
export const KeywordSchema = z.object({ id, name: z.string(), group_id: id.nullish() }).passthrough()
const PositionSchema = z.object({ date: z.string(), pos: z.unknown().optional() }).passthrough()
const LandingSchema = z.object({ url: z.string().nullish(), date: z.string().nullish() }).passthrough()
export const PositionKeywordSchema = z
  .object({ id, positions: z.array(PositionSchema).nullish(), volume: z.unknown().optional(), landing_pages: z.array(LandingSchema).nullish() })
  .passthrough()
export const PositionsBlockSchema = z.object({ site_engine_id: id, keywords: z.array(z.unknown()) }).passthrough()
export const HistorySeriesSchema = z.object({ name: z.string().nullish(), type: z.string(), search_engine_id: id.nullish(), data: z.array(z.unknown()) }).passthrough()
const PointSchema = z.object({ date: z.string(), value: z.unknown().optional() }).passthrough()

export type Site = z.infer<typeof SiteSchema>
export type SiteEngine = z.infer<typeof SiteEngineSchema>
export type Device = 'desktop' | 'mobile'
export type ParseIssue = { code: 'invalid_payload' | 'invalid_item'; route: string; detail: string }
export type Parsed<T> = { ok: boolean; items: T[]; issues: ParseIssue[] }

/**
 * Lista dintr-un răspuns. Documentația o arată împachetată (`{ "data": [...] }`) la istoric și la zilele verificate; pe
 * contul real aceste rute nu au trecut de forma împachetată (prima rulare, 15 dec. 2026), iar celelalte rute întorc lista
 * direct. Se acceptă amândouă; orice altceva rămâne formă necunoscută.
 */
export function listOf(payload: unknown): unknown {
  if (Array.isArray(payload)) return payload
  return payload !== null && typeof payload === 'object' ? (payload as { data?: unknown }).data : undefined
}

const SHAPE_KEY = /^[A-Za-z0-9_.:\-\[\]]{1,40}$/
const kind = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? `listă[${v.length}]` : typeof v === 'object' ? 'obiect' : typeof v)

/**
 * Forma unui răspuns neașteptat, pentru jurnalul rulării: doar tipuri și nume de câmpuri, niciodată valori. Numele care nu
 * arată a nume de câmp (texte lungi, alte caractere) nu se scriu.
 */
export function payloadShape(payload: unknown): string {
  const describe = (v: unknown, depth: number): string => {
    if (Array.isArray(v)) return v.length > 0 && depth < 3 ? `listă[${v.length}] de ${describe(v[0], depth + 1)}` : `listă[${v.length}]`
    if (v !== null && typeof v === 'object') {
      const keys = Object.keys(v as object)
      const shown = keys.slice(0, 8).map((k) => (SHAPE_KEY.test(k) ? `${k}: ${depth < 3 ? describe((v as Record<string, unknown>)[k], depth + 1) : kind((v as Record<string, unknown>)[k])}` : '…'))
      return `obiect{${shown.join(', ')}${keys.length > 8 ? `, +${keys.length - 8}` : ''}}`
    }
    return kind(v)
  }
  return describe(payload, 0).slice(0, 400)
}

/** O listă: fiecare element e validat separat, ca unul stricat să nu le oprească pe celelalte. O rădăcină care nu e listă → `ok: false`. */
export function parseList<T>(route: string, schema: z.ZodType<T>, payload: unknown): Parsed<T> {
  if (!Array.isArray(payload)) return { ok: false, items: [], issues: [{ code: 'invalid_payload', route, detail: 'răspunsul nu e o listă' }] }
  const items: T[] = []
  const issues: ParseIssue[] = []
  payload.forEach((raw, index) => {
    const r = schema.safeParse(raw)
    if (r.success) items.push(r.data)
    else issues.push({ code: 'invalid_item', route, detail: `elementul ${index}: ${r.error.issues[0]?.path.join('.') ?? ''} ${r.error.issues[0]?.message ?? ''}`.trim() })
  })
  return { ok: true, items, issues }
}

/** Număr sau NULL. '' și null → NULL; "18.5" → 18.5; 0 → 0. */
export function toNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (typeof raw === 'string') {
    const t = raw.trim()
    return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null
  }
  return null
}

const original = (raw: unknown): string | null => (raw === undefined ? null : raw === null ? 'null' : String(raw))

/** Host normalizat: fără protocol, fără www., litere mici. `null` când nu iese un host valid. */
export function normalizeDomain(raw: string | null | undefined): string | null {
  if (!raw || raw.trim() === '') return null
  const withProto = /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`
  try {
    const host = new URL(withProto).hostname.toLowerCase().replace(/^www\./, '')
    return /^[a-z0-9.-]+$/.test(host) && host.includes('.') ? host : null
  } catch {
    return null
  }
}

// --- Motoarele de căutare ale proiectului ------------------------------------------------------------------------------------

export type EngineChoice = { device: Device; site_engine_id: string; name: string; keyword_count: number | null }

/**
 * Motoarele colectate: cel mult unul pe dispozitiv, doar Google (fără Google Maps). Dispozitivul se citește din numele
 * motorului din catalogul SE Ranking: „Mobile” în nume → mobil, altfel desktop (regulă de confirmat pe un cont real;
 * decizia CF-15). Dintre mai multe motoare pe același dispozitiv rămâne cel cu cele mai multe cuvinte, apoi cel mai vechi
 * (id mai mic). Restul se raportează ca note și nu se colectează: tabelele au o singură poziție pe zi și dispozitiv.
 */
export function chooseEngines(engines: SiteEngine[], catalogue: Map<string, string>): { chosen: EngineChoice[]; notes: string[] } {
  const notes: string[] = []
  const candidates: EngineChoice[] = []
  for (const e of engines) {
    const siteEngineId = String(e.site_engine_id)
    if (!/^[0-9]+$/.test(siteEngineId)) {
      notes.push(`motor cu id invalid (${siteEngineId}): sărit`)
      continue
    }
    const name = catalogue.get(String(e.search_engine_id))
    if (name === undefined) {
      notes.push(`motorul ${siteEngineId} (search_engine_id ${String(e.search_engine_id)}) nu e în catalogul SE Ranking: sărit`)
      continue
    }
    if (!/^google\b/i.test(name.trim()) || /\bmaps\b/i.test(name)) {
      notes.push(`motorul ${siteEngineId} („${name}”) nu e Google: sărit`)
      continue
    }
    const count = toNumber(e.keyword_count)
    candidates.push({ device: /\bmobile\b/i.test(name) ? 'mobile' : 'desktop', site_engine_id: siteEngineId, name, keyword_count: count !== null && count >= 0 ? count : null })
  }
  const chosen: EngineChoice[] = []
  for (const device of ['desktop', 'mobile'] as const) {
    const list = candidates
      .filter((c) => c.device === device)
      .sort((a, b) => (b.keyword_count ?? -1) - (a.keyword_count ?? -1) || Number(a.site_engine_id) - Number(b.site_engine_id))
    const [first, ...rest] = list
    if (!first) continue
    chosen.push(first)
    for (const r of rest) notes.push(`motorul ${r.site_engine_id} („${r.name}”) nu a fost colectat: pentru ${device} s-a ales motorul ${first.site_engine_id} („${first.name}”)`)
  }
  return { chosen, notes }
}

// --- Cuvintele urmărite --------------------------------------------------------------------------------------------------------

export type Provenance = { tenant_id: string; brand_id: string; source_id: string; campaign_id: string; sync_run_id: string; collected_at: string }

const stamp = (p: Provenance, payloadHash: string) => ({ ...p, payload_hash: payloadHash, schema_version: SERANKING_SCHEMA_VERSION })

/**
 * Cuvintele proiectului. SE Ranking nu spune dacă un cuvânt e „de brand”: `is_branded` rămâne NULL, iar pagina aplică
 * regula produsului pe termenii de brand (decizia CF-16). Volumul se adaugă la scriere, din răspunsul de poziții.
 */
export function normalizeKeywords(payload: unknown, p: Provenance, payloadHash: string): { ok: boolean; rows: Row[]; groupOf: Map<string, string>; issues: ParseIssue[] } {
  const { ok, items, issues } = parseList('keywords', KeywordSchema, payload)
  const groupOf = new Map<string, string>()
  const rows: Row[] = []
  for (const k of items) {
    const keywordId = String(k.id)
    if (!/^[0-9]+$/.test(keywordId) || k.name.trim() === '') {
      issues.push({ code: 'invalid_item', route: 'keywords', detail: `cuvânt cu id sau text invalid (${keywordId})` })
      continue
    }
    const group = k.group_id === null || k.group_id === undefined || !/^[0-9]+$/.test(String(k.group_id)) ? null : String(k.group_id)
    if (group) groupOf.set(keywordId, group)
    rows.push({
      ...stamp(p, payloadHash),
      keyword_id: keywordId,
      keyword: k.name,
      main_keyword_id: null,
      search_intent: null,
      labels: null,
      is_branded: null,
      group_ids: group ? [group] : [],
      status: 'active',
      archived_detected_at: null,
      last_updated: null,
    })
  }
  return { ok, rows, groupOf, issues }
}

// --- Pozițiile -----------------------------------------------------------------------------------------------------------------

export type RankParse = { rank: number | null; rank_status: 'ranked' | 'not_ranked' | 'invalid'; rank_original: string | null }

/**
 * Poziția unei zile. Documentat: `pos: 0` = negăsit în adâncimea urmărită → fără poziție (`not_ranked`), niciodată 100.
 * O valoare lipsă, negativă sau nenumerică nu e documentată: `invalid`, fără poziție. `rank_original` păstrează ce a venit.
 */
export function parsePos(raw: unknown): RankParse {
  const o = original(raw)
  const n = toNumber(raw)
  if (n === 0) return { rank: null, rank_status: 'not_ranked', rank_original: o }
  if (n === null || !Number.isInteger(n) || n < 0) return { rank: null, rank_status: 'invalid', rank_original: o }
  return { rank: n, rank_status: 'ranked', rank_original: o }
}

export type RankContext = Provenance & {
  domain: string
  device: Device
  engineId: string
  /** Doar zilele din [start, end] se scriu; `start` e deja după ultima zi a arhivei (decizia CF-14). */
  start: string
  end: string
  groupOf: Map<string, string>
}

const httpUrl = (raw: string | null | undefined): string | null => (raw && /^https?:\/\/\S+$/i.test(raw.trim()) ? raw.trim().slice(0, 2000) : null)

/**
 * Pozițiile zilnice ale unui motor. URL-ul unei zile e pagina raportată de SE Ranking pentru exact acea zi; pentru cea
 * mai recentă zi cu poziție a cuvântului, în lipsa ei, ultima pagină raportată până atunci (pagina curentă). Volumele
 * cuvintelor se întorc separat, pentru `keywords`.
 */
export function normalizePositions(payload: unknown, ctx: RankContext, payloadHash: string): { ok: boolean; rows: Row[]; volumes: Map<string, number | null>; issues: ParseIssue[] } {
  const blocks = parseList('positions', PositionsBlockSchema, payload)
  const issues = [...blocks.issues]
  const volumes = new Map<string, number | null>()
  const rows: Row[] = []
  const { domain, device, engineId, start, end, groupOf, ...p } = ctx
  for (const block of blocks.items) {
    if (String(block.site_engine_id) !== engineId) {
      issues.push({ code: 'invalid_item', route: 'positions', detail: `bloc pentru alt motor (${String(block.site_engine_id)}): sărit` })
      continue
    }
    const keywords = parseList('positions', PositionKeywordSchema, block.keywords)
    issues.push(...keywords.issues)
    for (const k of keywords.items) {
      const keywordId = String(k.id)
      if (!/^[0-9]+$/.test(keywordId)) {
        issues.push({ code: 'invalid_item', route: 'positions', detail: `cuvânt cu id invalid (${keywordId})` })
        continue
      }
      const v = toNumber(k.volume)
      const volume = v !== null && Number.isInteger(v) && v >= 0 ? v : null
      volumes.set(keywordId, volume)
      const landing = (k.landing_pages ?? [])
        .map((l) => ({ url: httpUrl(l.url), date: l.date ?? '' }))
        .filter((l): l is { url: string; date: string } => l.url !== null && isIsoDate(l.date))
        .sort((a, b) => a.date.localeCompare(b.date))
      const own: Row[] = []
      for (const pos of k.positions ?? []) {
        if (!isIsoDate(pos.date)) {
          issues.push({ code: 'invalid_item', route: 'positions', detail: `dată invalidă ${pos.date} la cuvântul ${keywordId}` })
          continue
        }
        if (pos.date < start || pos.date > end) continue
        const parsed = parsePos(pos.pos)
        own.push({
          ...stamp(p, payloadHash),
          mapping_version: 0,
          keyword_id: keywordId,
          device,
          date: pos.date,
          domain,
          url: parsed.rank === null ? null : (landing.find((l) => l.date === pos.date)?.url ?? null),
          ...parsed,
          search_volume: volume,
          keyword_status: 'active',
          attributed_group_id: groupOf.get(keywordId) ?? NO_GROUP_ID,
          window_days: 1,
        })
      }
      const lastRanked = own.filter((r) => r.rank !== null).sort((a, b) => String(a.date).localeCompare(String(b.date))).at(-1)
      if (lastRanked && lastRanked.url === null) lastRanked.url = landing.filter((l) => l.date <= String(lastRanked.date)).at(-1)?.url ?? null
      rows.push(...own)
    }
  }
  return { ok: blocks.ok, rows, volumes, issues }
}

// --- Vizibilitatea și poziția medie -----------------------------------------------------------------------------------------------

/** Seria unui motor din `/sites/positions/history`. Rândul „Average for all” se ignoră (documentat: agregat nepotrivit pentru analiză). */
export function historySeries(route: string, payload: unknown, engineId: string): { ok: boolean; points: Map<string, unknown>; issues: ParseIssue[] } {
  const series = parseList(route, HistorySeriesSchema, listOf(payload))
  const issues = [...series.issues]
  const points = new Map<string, unknown>()
  for (const s of series.items) {
    if (s.type !== 'search_engine' || String(s.search_engine_id) !== engineId) continue
    const parsed = parseList(route, PointSchema, s.data)
    issues.push(...parsed.issues)
    for (const pt of parsed.items) {
      if (!isIsoDate(pt.date)) issues.push({ code: 'invalid_item', route, detail: `dată invalidă ${pt.date}` })
      else points.set(pt.date, pt.value)
    }
  }
  return { ok: series.ok, points, issues }
}

export type VisibilityContext = Provenance & { domain: string; device: Device; start: string; end: string }

/**
 * Un rând pe zi cu vizibilitate raportată (`visibility_percent`, 0–100); poziția medie (`avg_pos`) se adaugă când există.
 * O valoare care nu e număr rămâne NULL, cu textul primit în `visibility_original`.
 */
export function visibilityRows(visibility: Map<string, unknown>, avgPos: Map<string, unknown> | null, ctx: VisibilityContext, payloadHash: string): Row[] {
  const { domain, device, start, end, ...p } = ctx
  const rows: Row[] = []
  for (const [date, raw] of [...visibility].sort(([a], [b]) => a.localeCompare(b))) {
    if (date < start || date > end) continue
    const value = toNumber(raw)
    const avg = avgPos ? toNumber(avgPos.get(date)) : null
    rows.push({
      ...stamp(p, payloadHash),
      mapping_version: 0,
      group_id: PROJECT_GROUP_ID,
      date,
      device,
      domain,
      visibility: value !== null && value >= 0 ? value : null,
      visibility_original: original(raw),
      avg_rank: avg !== null && avg >= 0 ? avg : null,
      is_primary: true,
      window_days: 1,
    })
  }
  return rows
}

/** Zilele în care SE Ranking a verificat efectiv pozițiile (`/sites/check-dates`). */
export function checkDates(payload: unknown): { ok: boolean; dates: string[] } {
  const list = listOf(payload)
  if (!Array.isArray(list)) return { ok: false, dates: [] }
  return { ok: true, dates: list.filter((d): d is string => typeof d === 'string' && isIsoDate(d)) }
}
