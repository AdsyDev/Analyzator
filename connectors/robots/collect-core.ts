// Colectorul „Accesul roboților AI” (etapa 6, decizia BG): citește /robots.txt de pe domeniul fiecărui brand activ și
// scrie, pentru fiecare robot din `crawlers.json`, regulile care i se aplică. O citire pe zi, brand și robot.
// Nu are furnizor, credențiale sau conexiune: domeniul vine din `brands.domain`. Rularea se scrie în `sync_runs`
// (source = robots_txt). Un fișier care nu a putut fi citit e o rulare eșuată și nu scrie niciun rând (regula 8).
// Contract: docs/contracts/robots.md.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { calendarDateInBucharest } from '../shared/dates.ts'
import { DEMO_SKIP_REASON, loadDemoTenantIds } from '../shared/demo.ts'
import { assertUuid, type Db, type Row } from '../shared/supabase-rest.ts'
import { finishSyncRun, startSyncRun, type SyncRunError } from '../shared/sync-runs.ts'
import { upsertScoped } from '../shared/upsert.ts'
import { fetchRobots, RobotsFetchError, type FetchDeps } from './fetch.ts'
import { parseRobots, rulesFor, type AppliedRules } from './parse.ts'

export const ROBOTS_SOURCE = 'robots_txt'
export const ROBOTS_SCHEMA_VERSION = 'rfc9309-2026-12-04'
const KEY = ['tenant_id', 'brand_id', 'robot', 'checked_on'] as const

const CrawlersSchema = z.object({
  version: z.string().min(1),
  crawlers: z
    .array(
      z.object({
        robot: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/),
        operator: z.string().trim().min(1).max(80),
        purpose: z.string().trim().min(1).max(160).nullable(),
      }),
    )
    .min(1)
    .max(200),
})
export type Crawler = z.infer<typeof CrawlersSchema>['crawlers'][number]

/** Lista de roboți din configurare. Un robot scris de două ori (indiferent de majuscule) e o greșeală de configurare. */
export function parseCrawlers(json: unknown): Crawler[] {
  const { crawlers } = CrawlersSchema.parse(json)
  const names = crawlers.map((c) => c.robot.toLowerCase())
  const twice = names.find((n, i) => names.indexOf(n) !== i)
  if (twice) throw new Error(`crawlers.json: robotul ${twice} apare de două ori.`)
  return crawlers
}

export function loadCrawlers(): Crawler[] {
  return parseCrawlers(JSON.parse(readFileSync(new URL('./crawlers.json', import.meta.url), 'utf8')))
}

export type RobotsDeps = FetchDeps & { db: Db; now?: () => Date; crawlers?: Crawler[] }
export type RobotsOutcome = {
  tenant_id: string
  brand_id: string
  status: 'succeeded' | 'failed' | 'not_configured'
  reason?: string
  /** 200 = fișier citit; 404 sau 410 = site fără robots.txt; `null` = necitit. */
  http_status: number | null
  rows_written: number
  errors: SyncRunError[]
}

type BrandRow = { id: string; tenant_id: string; domain: string | null; status: string }
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

/** Citește robots.txt pentru toate brandurile active (sau doar pentru cel cerut). */
export async function collectRobots(deps: RobotsDeps, options: { brandId?: string } = {}): Promise<RobotsOutcome[]> {
  const { db } = deps
  const now = deps.now ?? (() => new Date())
  const crawlers = deps.crawlers ?? loadCrawlers()
  if (options.brandId) assertUuid(options.brandId, 'brand')
  const brands = await db.select<BrandRow>('brands', `select=id,tenant_id,domain,status&status=eq.active${options.brandId ? `&id=eq.${options.brandId}` : ''}`)

  // Clienții demonstrativi (decizia CA) au date fictive: fișierul real al domeniului nu se citește.
  const demoTenants = brands.length > 0 ? await loadDemoTenantIds(db) : new Set<string>()

  const outcomes: RobotsOutcome[] = []
  for (const brand of [...brands].sort((a, b) => a.id.localeCompare(b.id))) {
    assertUuid(brand.id, 'brand_id')
    assertUuid(brand.tenant_id, 'tenant_id')
    if (demoTenants.has(brand.tenant_id)) {
      outcomes.push({ tenant_id: brand.tenant_id, brand_id: brand.id, status: 'not_configured', reason: DEMO_SKIP_REASON, http_status: null, rows_written: 0, errors: [] })
      continue
    }
    if (brand.status !== 'active') throw new Error(`Brandul ${brand.id} nu corespunde filtrului; opresc rularea.`)
    if (options.brandId && brand.id !== options.brandId) throw new Error(`Brandul ${brand.id} nu e cel cerut; opresc rularea.`)
    const domain = brand.domain?.trim() ?? ''
    if (domain === '') {
      // Fără domeniu nu există ce citi: nu e un eșec și nu se deschide o rulare.
      outcomes.push({ tenant_id: brand.tenant_id, brand_id: brand.id, status: 'not_configured', reason: 'brandul nu are domeniu configurat', http_status: null, rows_written: 0, errors: [] })
      continue
    }
    outcomes.push(await runRobots(deps, { tenant_id: brand.tenant_id, brand_id: brand.id }, domain, crawlers, now))
  }
  return outcomes
}

async function runRobots(deps: RobotsDeps, scope: { tenant_id: string; brand_id: string }, domain: string, crawlers: Crawler[], now: () => Date): Promise<RobotsOutcome> {
  const { db } = deps
  const today = calendarDateInBucharest(now())
  const handle = await startSyncRun(db, { ...scope, source: ROBOTS_SOURCE, source_connection_id: null, period_start: today, period_end: today }, now)
  const errors: SyncRunError[] = []
  let written = 0
  let httpStatus: number | null = null
  try {
    const file = await fetchRobots(domain, deps)
    httpStatus = file.status
    const groups = file.status === 200 ? parseRobots(file.text) : null
    const collectedAt = now().toISOString()
    const payloadHash = sha256(file.status === 200 ? file.text : `http ${file.status}`)
    const rows: Row[] = crawlers.map((c, i) => {
      const applied: AppliedRules = groups ? rulesFor(groups, c.robot) : { scope: 'none', rules: [], total: 0 }
      return {
        ...scope, checked_on: today, robot: c.robot, operator: c.operator, purpose: c.purpose, position: i + 1,
        rule_scope: applied.scope, rules: applied.rules, rules_total: applied.total,
        robots_url: file.url, http_status: file.status,
        sync_run_id: handle.id, collected_at: collectedAt, payload_hash: payloadHash, schema_version: ROBOTS_SCHEMA_VERSION,
      }
    })
    written = await upsertScoped(db, 'ai_crawler_access', KEY, rows, scope)
  } catch (err) {
    if (err instanceof RobotsFetchError) {
      httpStatus = err.httpStatus
      errors.push({ code: err.code, status: err.httpStatus, message: err.message })
    } else {
      errors.push({ code: 'exception', status: null, message: (err as Error).message })
    }
  }
  const status = errors.length > 0 ? 'failed' : 'succeeded'
  await finishSyncRun(db, handle, { status, rows_written: written, attempt_count: 1, errors }, now)
  return { ...scope, status, http_status: httpStatus, rows_written: written, errors }
}
