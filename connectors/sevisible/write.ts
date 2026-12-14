// Scrierea răspunsurilor AI: upsert pe cheile naturale, cu verificarea explicită a clientului și brandului înainte și
// după scriere, în loturi mici (textele răspunsurilor sunt mari), plus pregătirea totalurilor zilnice.

import { assertUuid, DbError, type Db, type Row } from '../shared/supabase-rest.ts'
import { dedupeByKey } from '../shared/upsert.ts'

export const KEYS = {
  keyword_groups: ['tenant_id', 'brand_id', 'source_id', 'campaign_id', 'group_id'],
  keywords: ['tenant_id', 'brand_id', 'source_id', 'keyword_id'],
  ai_answers: ['tenant_id', 'brand_id', 'engine', 'keyword_id', 'crawl_at', 'device'],
  ai_answer_originals: ['answer_id'],
  ai_brand_observations: ['tenant_id', 'brand_id', 'engine', 'keyword_id', 'crawl_at', 'device', 'observed_domain'],
  ai_citations: ['tenant_id', 'brand_id', 'engine', 'keyword_id', 'crawl_at', 'device', 'url'],
} as const

const BATCH = 500
/** Plafon de mărime per cerere (aprox. JSON): loturile mari de texte depășeau `statement_timeout` pe date reale. */
export const MAX_BATCH_BYTES = 250_000

/** Loturi de cel mult `maxRows` rânduri și cel mult `maxBytes`; un rând mai mare decât plafonul merge singur. */
export function batches(rows: Row[], maxRows = BATCH, maxBytes = MAX_BATCH_BYTES): Row[][] {
  const out: Row[][] = []
  let cur: Row[] = []
  let size = 0
  for (const r of rows) {
    const bytes = JSON.stringify(r).length
    if (cur.length > 0 && (cur.length >= maxRows || size + bytes > maxBytes)) {
      out.push(cur)
      cur = []
      size = 0
    }
    cur.push(r)
    size += bytes
  }
  if (cur.length) out.push(cur)
  return out
}

type Scope = { tenant_id: string; brand_id: string }

/** Ca `upsertScoped`, dar în loturi după mărime și cu rândurile scrise întoarse (pentru id-urile răspunsurilor). */
export async function upsertReturning(db: Db, table: keyof typeof KEYS, rows: Row[], scope: Scope): Promise<Row[]> {
  assertUuid(scope.tenant_id, 'tenant_id')
  assertUuid(scope.brand_id, 'brand_id')
  const check = (r: Row, when: string) => {
    if (r.tenant_id !== scope.tenant_id) throw new Error(`${table}: rând ${when} pentru alt tenant; opresc rularea.`)
    if (r.brand_id !== scope.brand_id) throw new Error(`${table}: rând ${when} pentru alt brand; opresc rularea.`)
  }
  const unique = dedupeByKey(rows, KEYS[table])
  for (const r of unique) check(r, 'trimis')
  const out: Row[] = []
  for (const batch of batches(unique)) {
    const returned = await db.upsert<Row>(table, batch, [...KEYS[table]])
    if (returned.length !== batch.length) throw new Error(`${table}: upsert a întors ${returned.length} din ${batch.length} rânduri.`)
    for (const r of returned) check(r, 'întors')
    out.push(...returned)
  }
  return out
}

const ID = /^[0-9a-f-]{1,36}$/i
export type Original = { key: string; raw_content: string; raw_format: string }
export const answerKey = (r: { engine: unknown; keyword_id: unknown; crawl_at: unknown }) => `${String(r.engine)}|${String(r.keyword_id)}|${String(r.crawl_at)}`

/**
 * Răspunsurile și textele lor originale (tabel separat, doar pentru auditul agenției). Dacă baza de date nu poate
 * scrie originalele, răspunsurile rămân salvate și eroarea se raportează, fără să oprească rularea; o nepotrivire de
 * client sau brand oprește rularea, ca peste tot.
 */
export async function upsertAnswers(db: Db, answers: Row[], originals: Original[], scope: Scope): Promise<{ written: number; originalsError: string | null }> {
  const written = await upsertReturning(db, 'ai_answers', answers, scope)
  const byKey = new Map(written.map((r) => [answerKey(r as { engine: unknown; keyword_id: unknown; crawl_at: unknown }), r]))
  const rows: Row[] = []
  for (const o of originals) {
    const answer = byKey.get(o.key)
    if (!answer) continue
    if (!ID.test(String(answer.id))) throw new Error(`ai_answer_originals: answer_id invalid: ${JSON.stringify(answer.id)}`)
    rows.push({ answer_id: answer.id, ...scope, raw_content: o.raw_content, raw_format: o.raw_format, collected_at: answer.collected_at, payload_hash: answer.payload_hash })
  }
  try {
    for (const batch of batches(rows)) {
      const returned = await db.upsert<Row>('ai_answer_originals', batch, [...KEYS.ai_answer_originals])
      if (returned.length !== batch.length) throw new Error(`ai_answer_originals: upsert a întors ${returned.length} din ${batch.length} rânduri.`)
      for (const r of returned) {
        if (r.tenant_id !== scope.tenant_id || r.brand_id !== scope.brand_id) throw new Error('ai_answer_originals: rând întors pentru alt tenant sau brand; opresc rularea.')
      }
    }
  } catch (err) {
    if (err instanceof DbError) return { written: written.length, originalsError: err.message }
    throw err
  }
  return { written: written.length, originalsError: null }
}

const isTimeout = (err: unknown) => err instanceof Error && /57014|statement timeout/.test(err.message)
/** Câte zile marcate pregătește o cerere. La timeout se înjumătățește, până la o zi. */
export const AI_DAILY_REFRESH_DAYS = 7
/** Plafon de cereri pe brand și rulare: o buclă care nu mai scade se oprește și se raportează. */
export const AI_DAILY_MAX_CALLS = 200

/**
 * Totalurile zilnice AI (decizia BM): după ce răspunsurile și citările unui brand sunt scrise, baza pregătește zilele
 * marcate de triggere. Numărătoarea e în SQL (`refresh_ai_daily`); workerul doar o cheamă, cu clientul și brandul
 * rulării. Dacă pregătirea nu reușește, zilele rămân marcate, iar paginile le numără din rândurile brute: cifrele
 * rămân exacte, doar mai lente. Eroarea se raportează, fără să oprească rularea.
 */
export async function refreshAiDaily(db: Db, scope: Scope): Promise<{ days: number; remaining: number; error: string | null }> {
  assertUuid(scope.tenant_id, 'tenant_id')
  assertUuid(scope.brand_id, 'brand_id')
  let days = 0
  let remaining = 0
  let step = AI_DAILY_REFRESH_DAYS
  for (let call = 0; call < AI_DAILY_MAX_CALLS; call++) {
    let out: unknown
    try {
      out = await db.rpc<unknown>('refresh_ai_daily', { p_tenant_id: scope.tenant_id, p_brand_id: scope.brand_id, p_max_days: step })
    } catch (err) {
      if (!(err instanceof DbError)) throw err
      if (isTimeout(err) && step > 1) {
        step = Math.ceil(step / 2)
        continue
      }
      return { days, remaining, error: err.message }
    }
    const r = out as { refreshed?: unknown; remaining?: unknown } | null
    const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
    if (!r || !count(r.refreshed) || !count(r.remaining)) return { days, remaining, error: 'refresh_ai_daily: răspuns neașteptat' }
    days += r.refreshed
    remaining = r.remaining
    if (remaining === 0) return { days, remaining, error: null }
    if (r.refreshed === 0) break
  }
  return { days, remaining, error: `refresh_ai_daily: au rămas ${remaining} zile nepregătite` }
}
