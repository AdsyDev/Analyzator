// Răspunsurile SE Visible → rândurile din keyword_groups, keywords, ai_answers, ai_citations și ai_brand_observations
// (aceleași tabele ca arhiva; decizia CF-20). Validare tolerantă (Zod, passthrough): câmpurile necunoscute nu opresc
// parsarea. Reguli: o valoare absentă rămâne NULL; `avg_position: 0` înseamnă „brandul nu e menționat” (documentat);
// fără un semn explicit de prezență, absența nu se deduce (răspunsul rămâne `technical_error`).

import { createHash } from 'node:crypto'
import { z } from 'zod'
import { isIsoDate } from '../google/dates.ts'
import type { Row } from '../shared/supabase-rest.ts'
import { normalizeDomain, parseList, toNumber, type ParseIssue, type Provenance } from '../seranking/normalize.ts'
import { ENGINES, GROUP_PREFIX, SEVISIBLE_SCHEMA_VERSION } from './config.ts'

const id = z.union([z.number(), z.string()])

export const ProjectSchema = z.object({ id: z.string(), domain: z.string().nullish(), status: z.string().nullish() }).passthrough()
export const ProjectDetailsSchema = z
  .object({
    project: ProjectSchema,
    topics: z.array(z.object({ id, title: z.string() }).passthrough()).nullish(),
    check_dates: z.array(z.string()).nullish(),
    check: z.object({ processed_percent: z.number().nullish() }).passthrough().nullish(),
    tracking: z.object({ frequency: z.string().nullish() }).passthrough().nullish(),
  })
  .passthrough()
/**
 * Verificarea unei zile e încheiată: ziua apare între zilele verificate, proiectul e în starea `success`, iar procesarea e la
 * 100%. Orice câmp lipsă înseamnă „nu se știe”, deci nu (regula 8): o zi în curs ar intra în pagini pe jumătate.
 */
export function checkFinishedOn(details: ProjectDetails, day: string): boolean {
  return (details.check_dates ?? []).includes(day) && details.project.status === 'success' && details.check?.processed_percent === 100
}

export const BrandSchema = z
  .object({ id, title: z.string(), domain: z.string().nullish(), is_primary: z.boolean().nullish(), aliases: z.array(z.object({ id }).passthrough()).nullish() })
  .passthrough()
export const EngineSchema = z.object({ engine_type: z.string() }).passthrough()
export const LocationsSchema = z.object({ locations: z.array(z.object({ id: z.string(), country_code: z.string().nullish() }).passthrough()) }).passthrough()
export const PromptSchema = z.object({ id, topic_id: id.nullish(), prompt: z.string(), is_branded: z.boolean().nullish() }).passthrough()
export const ResultSchema = z
  .object({
    id,
    request_number: z.unknown().optional(),
    avg_position: z.unknown().optional(),
    sentiment: z.unknown().optional(),
    text: z.string().nullish(),
    has_urls: z.boolean().nullish(),
    has_mentions: z.boolean().nullish(),
    created_at: z.string(),
    model: z.string(),
  })
  .passthrough()
export const ResultDetailSchema = z.object({ urls: z.array(z.unknown()).nullish(), brands: z.array(z.object({ brand_id: id }).passthrough()).nullish() }).passthrough()

export type ProjectDetails = z.infer<typeof ProjectDetailsSchema>
export type Brand = z.infer<typeof BrandSchema>
export type Prompt = z.infer<typeof PromptSchema>
export type Result = z.infer<typeof ResultSchema>
export type ResultDetail = z.infer<typeof ResultDetailSchema>
export type AiStatus = 'technical_error' | 'refusal' | 'brand_absent' | 'brand_present'

/** O pagină `{ items, total }`: fiecare element e validat separat. Fără lista `items` → `ok: false`. */
export function parsePage<T>(route: string, schema: z.ZodType<T>, payload: unknown): { ok: boolean; items: T[]; total: number | null; issues: ParseIssue[] } {
  const root = payload as { items?: unknown; total?: unknown } | null
  if (!root || typeof root !== 'object' || !Array.isArray(root.items)) {
    return { ok: false, items: [], total: null, issues: [{ code: 'invalid_payload', route, detail: 'răspunsul nu are lista `items`' }] }
  }
  const list = parseList(route, schema, root.items)
  return { ok: true, items: list.items, total: typeof root.total === 'number' && Number.isInteger(root.total) && root.total >= 0 ? root.total : null, issues: list.issues }
}

export function parseObject<T>(route: string, schema: z.ZodType<T>, payload: unknown): { ok: true; value: T } | { ok: false; issue: ParseIssue } {
  const r = schema.safeParse(payload)
  if (r.success) return { ok: true, value: r.data }
  return { ok: false, issue: { code: 'invalid_payload', route, detail: `${r.error.issues[0]?.path.join('.') ?? ''} ${r.error.issues[0]?.message ?? ''}`.trim() } }
}

const stamp = (p: Provenance, payloadHash: string) => ({ ...p, payload_hash: payloadHash, schema_version: SEVISIBLE_SCHEMA_VERSION })
const original = (raw: unknown): string | null => (raw === undefined ? null : raw === null ? 'null' : String(raw))
const sentimentOf = (s: unknown) => (s === 'positive' || s === 'neutral' || s === 'negative' ? s : null)

/** Identificatorul de grup al unui subiect: cu prefix, ca să nu se confunde cu un grup al arhivei (decizia CF-21). */
export const topicGroupId = (topicId: unknown): string | null => (/^[0-9]+$/.test(String(topicId)) ? `${GROUP_PREFIX}${String(topicId)}` : null)

// --- Subiectele și întrebările -------------------------------------------------------------------------------------------------

/** Subiectele proiectului, ca grupuri: numele lor apare în pagină și în filtrul de grup. */
export function normalizeTopics(details: ProjectDetails, p: Provenance, payloadHash: string): { rows: Row[]; issues: ParseIssue[] } {
  const rows: Row[] = []
  const issues: ParseIssue[] = []
  for (const t of details.topics ?? []) {
    const groupId = topicGroupId(t.id)
    if (!groupId || t.title.trim() === '') {
      issues.push({ code: 'invalid_item', route: 'project', detail: `subiect cu id sau titlu invalid (${String(t.id)})` })
      continue
    }
    rows.push({ ...stamp(p, payloadHash), group_id: groupId, parent_group_id: null, name: t.title.trim(), group_type: 'group', brand_type: null, mapping_version: 0 })
  }
  return { rows, issues }
}

/**
 * Întrebările urmărite, în `keywords` cu `kind = 'ai_prompt'`: de acolo își ia pagina textul întrebării unui răspuns
 * (`private.ai_question`). Nu sunt cuvinte de căutare: cititorii de poziții nu le văd (decizia CF-21).
 */
export function normalizePrompts(items: Prompt[], p: Provenance, payloadHash: string): { rows: Row[]; groupOf: Map<string, string>; issues: ParseIssue[] } {
  const rows: Row[] = []
  const groupOf = new Map<string, string>()
  const issues: ParseIssue[] = []
  for (const k of items) {
    const promptId = String(k.id)
    if (!/^[0-9]+$/.test(promptId) || k.prompt.trim() === '') {
      issues.push({ code: 'invalid_item', route: 'prompts', detail: `întrebare cu id sau text invalid (${promptId})` })
      continue
    }
    const group = topicGroupId(k.topic_id)
    if (group) groupOf.set(promptId, group)
    rows.push({
      ...stamp(p, payloadHash),
      keyword_id: promptId,
      keyword: k.prompt,
      kind: 'ai_prompt',
      main_keyword_id: null,
      search_intent: null,
      labels: null,
      is_branded: k.is_branded ?? null,
      group_ids: group ? [group] : [],
      status: 'active',
      archived_detected_at: null,
      last_updated: null,
    })
  }
  return { rows, groupOf, issues }
}

// --- Brandurile urmărite -------------------------------------------------------------------------------------------------------

export type Competitor = { domain: string; ids: Set<string> }
export type TrackedBrands = { ownDomain: string | null; competitors: Competitor[]; notes: string[] }

/**
 * Brandul principal și competitorii proiectului. Prezența unui competitor se ține pe domeniu (așa îl leagă pagina de
 * setul de competitori al brandului): un brand fără domeniu nu se poate lega și se raportează. Aliasurile unui brand
 * contează ca brandul însuși.
 */
export function trackedBrands(brands: Brand[], projectDomain: string | null | undefined): TrackedBrands {
  const primary = brands.find((b) => b.is_primary === true)
  const ownDomain = normalizeDomain(primary?.domain) ?? normalizeDomain(projectDomain)
  const notes: string[] = []
  const competitors: Competitor[] = []
  const seen = new Set<string>()
  for (const b of brands) {
    if (b.is_primary === true) continue
    const name = b.title.slice(0, 80)
    const domain = normalizeDomain(b.domain)
    if (!domain) notes.push(`brandul „${name}” nu are domeniu în SE Visible: prezența lui nu se poate lega de competitorii brandului`)
    else if (domain === ownDomain || seen.has(domain)) notes.push(`brandul „${name}” are domeniul altui brand urmărit (${domain}): se ține primul`)
    else {
      seen.add(domain)
      competitors.push({ domain, ids: new Set([String(b.id), ...(b.aliases ?? []).map((a) => String(a.id))]) })
    }
  }
  return { ownDomain, competitors, notes }
}

// --- Răspunsurile --------------------------------------------------------------------------------------------------------------

/** Conținut afișabil: fără HTML (inclusiv <script>), fără linkuri javascript:, fără caractere de control. */
export function sanitizeContent(raw: string | null | undefined, maxLength = 100_000): string | null {
  if (raw === null || raw === undefined) return null
  let s = raw
    .replace(/<(script|style|iframe|object|embed)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\]\(\s*javascript:(?:[^()\s]|\([^()]*\))*\)/gi, '](#)')
    .replace(/javascript:/gi, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  if (s.length > maxLength) s = s.slice(0, maxLength)
  return s.trim() === '' ? null : s
}

/**
 * Starea unui răspuns. Prezența brandului vine din câmpul explicit; fără el, absența nu se poate deduce →
 * `technical_error`. Un semnal de refuz nu e documentat: `refusal` nu se atribuie automat.
 */
export function aiStatus(brandPresent: boolean | null): AiStatus {
  if (brandPresent === true) return 'brand_present'
  if (brandPresent === false) return 'brand_absent'
  return 'technical_error'
}

export type ChosenResult = { resultId: string; promptId: string; engine: string; surface: string; day: string; item: Result; hash: string }

/** Amprenta unui răspuns din listă, pe câmpurile folosite: un răspuns salvat cu aceeași amprentă nu se mai cere în detaliu. */
export function resultHash(r: Result): string {
  const fields = [String(r.id), r.request_number ?? null, r.avg_position ?? null, r.sentiment ?? null, r.text ?? null, r.has_urls ?? null, r.has_mentions ?? null, r.created_at, r.model]
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex')
}

const requestNumber = (r: Result) => toNumber(r.request_number) ?? Number.POSITIVE_INFINITY

/**
 * Un răspuns pe întrebare, platformă și zi (cheia tabelelor): primul după numărul rulării, apoi după oră. Ziua e cea
 * din `created_at`, așa cum o dă furnizorul. Celelalte răspunsuri ale aceleiași zile (proiecte săptămânale, cu trei
 * răspunsuri pe verificare) se numără în `extra` și nu se salvează. Platformele din afara produsului se numără separat.
 */
export function chooseResults(promptId: string, items: Result[], window: { start: string; end: string }): { chosen: ChosenResult[]; extra: number; unsupported: Map<string, number>; issues: ParseIssue[] } {
  const issues: ParseIssue[] = []
  const unsupported = new Map<string, number>()
  const byKey = new Map<string, ChosenResult[]>()
  for (const item of items) {
    const resultId = String(item.id)
    const day = item.created_at.slice(0, 10)
    if (!/^[A-Za-z0-9_.:-]{1,200}$/.test(resultId) || !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(item.created_at) || !isIsoDate(day)) {
      issues.push({ code: 'invalid_item', route: 'results', detail: `răspuns cu id sau dată invalidă (întrebarea ${promptId})` })
      continue
    }
    const target = ENGINES[item.model]
    if (!target) {
      unsupported.set(item.model.slice(0, 40), (unsupported.get(item.model.slice(0, 40)) ?? 0) + 1)
      continue
    }
    if (day < window.start || day > window.end) continue
    const key = `${target.engine}|${day}`
    byKey.set(key, [...(byKey.get(key) ?? []), { resultId, promptId, engine: target.engine, surface: target.surface, day, item, hash: resultHash(item) }])
  }
  const chosen: ChosenResult[] = []
  let extra = 0
  for (const list of byKey.values()) {
    list.sort((a, b) => requestNumber(a.item) - requestNumber(b.item) || a.item.created_at.localeCompare(b.item.created_at) || a.resultId.localeCompare(b.resultId))
    chosen.push(list[0]!)
    extra += list.length - 1
  }
  return { chosen, extra, unsupported, issues }
}

/** Detaliul e necesar doar când răspunsul are citări sau branduri; un răspuns gol nu are nici una, nici alta. */
export function needsDetail(r: Result): boolean {
  return sanitizeContent(r.text) !== null && (r.has_urls !== false || r.has_mentions !== false)
}

export type AnswerContext = Provenance & { ownDomain: string; competitors: Competitor[]; groupOf: Map<string, string> }
export type AnswerRows = { answer: Row; original: { raw_content: string; raw_format: 'markdown' } | null; citations: Row[]; observations: Row[] }

const isOwnDomain = (url: string, domain: string): boolean => {
  const host = normalizeDomain(url)
  return host !== null && (host === domain || host.endsWith(`.${domain}`))
}

/**
 * Rândurile unui răspuns. `detail` e `null` doar când nu a fost nevoie de el (`needsDetail`).
 * - prezența brandului: `avg_position` > 0 → prezent; 0 → absent (documentat); altceva → necunoscut;
 * - un răspuns fără text e `technical_error`: nu are citări și nu intră în ratele de prezență;
 * - poziția se scrie doar când e un număr întreg de la 1 în sus; valoarea primită rămâne în `rank_original`;
 * - competitorii: prezent dacă brandul (sau un alias al lui) e printre brandurile răspunsului; poziția lor nu e dată.
 */
export function answerRows(c: ChosenResult, detail: ResultDetail | null, ctx: AnswerContext): AnswerRows {
  const { ownDomain, competitors, groupOf, ...p } = ctx
  const content = sanitizeContent(c.item.text)
  const position = toNumber(c.item.avg_position)
  const present = content === null || position === null || position < 0 ? null : position > 0
  const status = aiStatus(present)
  const valid = status !== 'technical_error'
  const rank = present === true && position !== null && Number.isInteger(position) && position >= 1 ? position : null
  const base = {
    ...stamp(p, c.hash),
    engine: c.engine,
    device: 'none',
    keyword_id: c.promptId,
    crawl_at: c.day,
  }
  const scored = {
    any_brand_present: valid ? (c.item.has_mentions ?? null) : null,
    rank_original: original(c.item.avg_position),
    attributed_group_id: groupOf.get(c.promptId) ?? `${GROUP_PREFIX}0`,
    mapping_version: 0,
    window_days: 1,
  }
  const urls: string[] = []
  if (valid) {
    for (const u of detail?.urls ?? []) {
      if (typeof u === 'string' && /^https?:\/\//i.test(u) && u.length <= 2000 && !urls.includes(u)) urls.push(u)
    }
  }
  const mentioned = new Set((detail?.brands ?? []).map((b) => String(b.brand_id)))
  return {
    answer: {
      ...base,
      ...scored,
      surface: c.surface,
      era: 'question',
      content,
      content_format: 'markdown',
      citations: urls,
      my_brand_present: present,
      rank,
      sentiment: valid ? sentimentOf(c.item.sentiment) : null,
      status,
    },
    original: c.item.text ? { raw_content: c.item.text, raw_format: 'markdown' } : null,
    citations: urls.map((url, i) => {
      const { campaign_id: _campaign, ...withoutCampaign } = base
      return { ...withoutCampaign, url, position: i + 1, is_own_domain: isOwnDomain(url, ownDomain) }
    }),
    observations: !valid
      ? []
      : [
          { ...base, ...scored, observed_domain: ownDomain, is_own_brand: true, present, rank, rank_trend: null, sentiment: sentimentOf(c.item.sentiment), status },
          ...competitors.map((k) => {
            const there = [...k.ids].some((x) => mentioned.has(x))
            return { ...base, ...scored, observed_domain: k.domain, is_own_brand: false, present: there, rank: null, rank_original: null, rank_trend: null, sentiment: null, status: aiStatus(there) }
          }),
        ],
  }
}
