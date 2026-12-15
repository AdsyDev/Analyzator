// Colectarea SE Ranking (Project API): cuvintele urmărite, pozițiile zilnice în Google și vizibilitatea, per brand.
// Configurare: o conexiune `seranking_account` per client (cheia API în Vault) și câte o conexiune `seranking` per brand
// (external_account_id = id-ul proiectului din SE Ranking). Contract: docs/contracts/seranking.md.
//
// Fără cheie (lipsă sau invalidă), conexiunile brandurilor clientului raportează `not_connected`: fără sync_run, fără cereri.
// Fiecare brand are un sync_run cu sursa `seranking`. Eșecul unui brand nu le oprește pe celelalte.
//
// Arhiva SEOmonitor rămâne neatinsă (decizia CF-14): se scriu doar zile de după ultima zi scrisă pentru brand de o altă
// conexiune, ca aceeași zi să nu fie numărată din două surse.

import { getSourceToken, loadActiveConnections, recordProviderCalls, utcDay } from '../shared/connections.ts'
import { previousCalendarDayInBucharest } from '../shared/dates.ts'
import { DEMO_SKIP_REASON, loadDemoTenantIds } from '../shared/demo.ts'
import { CallBudget, type FetchLike, type Sleep } from '../shared/http-budget.ts'
import { finishSyncRun, startSyncRun, type SyncRunError, type SyncRunResult } from '../shared/sync-runs.ts'
import { assertUuid, type Db, type Row } from '../shared/supabase-rest.ts'
import { upsertScoped } from '../shared/upsert.ts'
import { addDaysIso, daysInclusive, rangeWindows } from '../google/dates.ts'
import { SerankingClient, type GetResult } from './client.ts'
import {
  ROUTES,
  SERANKING_BACKFILL_DAYS,
  SERANKING_CREDENTIAL_PROVIDER,
  SERANKING_LOOKBACK_DAYS,
  SERANKING_MAX_CALLS,
  SERANKING_PROVIDER,
  SERANKING_WINDOW_DAYS,
  SOURCE_SERANKING,
} from './config.ts'
import {
  CatalogueEngineSchema,
  SiteEngineSchema,
  SiteSchema,
  checkDates,
  chooseEngines,
  historySeries,
  normalizeDomain,
  normalizeKeywords,
  normalizePositions,
  parseList,
  payloadShape,
  visibilityRows,
  type ParseIssue,
  type Provenance,
  type Site,
} from './normalize.ts'

export type SerankingDeps = { db: Db; fetch?: FetchLike; sleep?: Sleep; now?: () => Date; random?: () => number }

export type SerankingOutcome = {
  tenant_id: string
  brand_id: string | null
  connection_id: string
  source: typeof SOURCE_SERANKING
  status: 'succeeded' | 'partial' | 'failed' | 'not_connected'
  sync_run_id: string | null
  rows_written: number
  errors: SyncRunError[]
  reason?: string
}

export const KEYS = {
  keywords: ['tenant_id', 'brand_id', 'source_id', 'keyword_id'],
  rank_observations: ['tenant_id', 'brand_id', 'keyword_id', 'device', 'date', 'domain'],
  seomonitor_group_visibility_daily: ['tenant_id', 'brand_id', 'campaign_id', 'group_id', 'date', 'device', 'domain'],
} as const

type BrandConnection = { id: string; tenant_id: string; brand_id: string | null; provider: string; external_account_id: string; status: string }
type Conn = BrandConnection & { brand_id: string }
type Account = { ok: true; sites: Map<string, Site>; catalogue: Map<string, string> } | { ok: false; error: SyncRunError; credentialInvalid: boolean }

/** Notele (motoare sărite, elemente invalide, cuvinte arhivate) se raportează, dar nu schimbă statusul rulării. */
const isNote = (e: SyncRunError) => e.code.startsWith('parser_')
const note = (message: string, dimension?: string): SyncRunError => ({ code: 'parser_note', status: null, message, ...(dimension ? { dimension } : {}) })
const issueErrors = (issues: ParseIssue[]): SyncRunError[] => issues.map((i) => ({ code: `parser_${i.code}`, status: null, dimension: i.route, message: i.detail }))
const httpError = (r: Extract<GetResult, { ok: false }>, dimension: string): SyncRunError => ({ code: r.kind, status: r.status, dimension, message: r.message })
/** Forma primită (tipuri și nume de câmpuri, fără valori) intră în mesaj: colectorul e scris din documentație, iar diferențele se văd doar pe contul real. */
const invalidPayload = (dimension: string, payload?: unknown): SyncRunError => ({
  code: 'invalid_payload',
  status: null,
  dimension,
  message: `Forma răspunsului ${dimension} s-a schimbat.${payload === undefined ? '' : ` Primit: ${payloadShape(payload)}.`}`,
})

function statusOf(errors: SyncRunError[], rows: number, fatal: boolean): SyncRunResult['status'] {
  const real = errors.filter((e) => !isNote(e))
  if (fatal && rows === 0) return 'failed'
  if (real.length > 0) return rows > 0 ? 'partial' : 'failed'
  return 'succeeded'
}

function scopeOf(conn: { tenant_id: string; brand_id: string }) {
  assertUuid(conn.tenant_id, 'tenant_id')
  assertUuid(conn.brand_id, 'brand_id')
  return { tenant_id: conn.tenant_id, brand_id: conn.brand_id }
}

/** Punctul de intrare: toate conexiunile `seranking` active, grupate pe client. */
export async function collectSeranking(deps: SerankingDeps): Promise<SerankingOutcome[]> {
  const { db } = deps
  const credentials = await loadActiveConnections(db, SERANKING_CREDENTIAL_PROVIDER, { requireBrand: false })
  const credentialByTenant = new Map(credentials.connections.map((c) => [c.tenant_id, c]))
  const skippedReason = new Map<string, string>()
  if (credentials.skipped.length) {
    const rows = await db.select<{ id: string; tenant_id: string }>('source_connections', `select=id,tenant_id&provider=eq.${SERANKING_CREDENTIAL_PROVIDER}&status=eq.active`)
    for (const s of credentials.skipped) {
      const row = rows.find((r) => r.id === s.id)
      if (row) skippedReason.set(row.tenant_id, `cheie SE Ranking ${s.reason}`)
    }
  }

  const connections = (
    await db.select<BrandConnection>('source_connections', `select=id,tenant_id,brand_id,provider,external_account_id,status&provider=eq.${SERANKING_PROVIDER}&status=eq.active`)
  ).sort((a, b) => a.id.localeCompare(b.id))
  const demoTenants = connections.length > 0 ? await loadDemoTenantIds(db) : new Set<string>()
  const byTenant = new Map<string, Conn[]>()
  const brandsSeen = new Set<string>()
  const outcomes: SerankingOutcome[] = []
  const notConnected = (c: BrandConnection, reason: string) =>
    outcomes.push({ tenant_id: c.tenant_id, brand_id: c.brand_id, connection_id: c.id, source: SOURCE_SERANKING, status: 'not_connected', sync_run_id: null, rows_written: 0, errors: [], reason })
  for (const c of connections) {
    if (c.provider !== SERANKING_PROVIDER || c.status !== 'active') throw new Error(`Conexiunea ${c.id} nu corespunde filtrului; opresc rularea.`)
    if (demoTenants.has(c.tenant_id)) notConnected(c, DEMO_SKIP_REASON)
    else if (!c.brand_id) notConnected(c, 'conexiune SE Ranking fără brand')
    else if (!/^[0-9]+$/.test(c.external_account_id)) notConnected(c, 'id-ul proiectului SE Ranking nu e un număr')
    else if (!credentialByTenant.has(c.tenant_id)) notConnected(c, skippedReason.get(c.tenant_id) ?? 'cheie SE Ranking neconfigurată pentru acest client')
    // Tabelele țin o singură poziție pe cuvânt, zi și dispozitiv: un brand are un singur proiect colectat.
    else if (brandsSeen.has(`${c.tenant_id}|${c.brand_id}`)) notConnected(c, 'brandul are deja o conexiune SE Ranking activă; doar prima se colectează')
    else {
      brandsSeen.add(`${c.tenant_id}|${c.brand_id}`)
      byTenant.set(c.tenant_id, [...(byTenant.get(c.tenant_id) ?? []), { ...c, brand_id: c.brand_id }])
    }
  }

  for (const [tenantId, list] of byTenant) outcomes.push(...(await collectTenant(deps, credentialByTenant.get(tenantId)!.id, list)))
  return outcomes
}

async function collectTenant(deps: SerankingDeps, credentialId: string, list: Conn[]): Promise<SerankingOutcome[]> {
  const { db } = deps
  const now = deps.now ?? (() => new Date())
  const token = await getSourceToken(db, credentialId)
  const client = new SerankingClient({ token, budget: new CallBudget(SERANKING_MAX_CALLS), fetch: deps.fetch, sleep: deps.sleep, random: deps.random })

  const account = await loadAccount(client)
  // Lista proiectelor și catalogul motoarelor sunt ale contului clientului, nu ale unui brand.
  await recordProviderCalls(db, { tenant_id: list[0]!.tenant_id, brand_id: null, source_connection_id: credentialId, call_date_utc: utcDay(now()), purpose: 'collect', calls: client.budget.used })
  if (!account.ok && account.credentialInvalid) {
    await db.rpc('record_source_validation', { p_connection_id: credentialId, p_ok: false, p_error: `HTTP ${account.error.status ?? ''}`.trim() }).catch(() => undefined)
  } else if (account.ok) {
    await db.rpc('record_source_validation', { p_connection_id: credentialId, p_ok: true }).catch(() => undefined)
  }

  const out: SerankingOutcome[] = []
  for (const conn of list) {
    const before = client.budget.used
    try {
      out.push(await runBrand(deps, client, conn, account, now))
    } finally {
      await recordProviderCalls(db, { tenant_id: conn.tenant_id, brand_id: conn.brand_id, source_connection_id: conn.id, call_date_utc: utcDay(now()), purpose: 'collect', calls: client.budget.used - before })
    }
  }
  return out
}

async function loadAccount(client: SerankingClient): Promise<Account> {
  const sites = await client.get(ROUTES.sites)
  // 403 la lista proiectelor = cheie lipsă sau greșită (documentat: „No token”, „Incorrect token”).
  if (!sites.ok) return { ok: false, error: httpError(sites, 'sites'), credentialInvalid: sites.status === 401 || sites.status === 403 }
  const parsedSites = parseList('sites', SiteSchema, sites.payload)
  if (!parsedSites.ok) return { ok: false, error: invalidPayload('sites', sites.payload), credentialInvalid: false }
  const catalogue = await client.get(ROUTES.catalogue)
  if (!catalogue.ok) return { ok: false, error: httpError(catalogue, 'search_engines'), credentialInvalid: false }
  const parsedCatalogue = parseList('search_engines', CatalogueEngineSchema, catalogue.payload)
  if (!parsedCatalogue.ok) return { ok: false, error: invalidPayload('search_engines', catalogue.payload), credentialInvalid: false }
  return {
    ok: true,
    sites: new Map(parsedSites.items.map((s) => [String(s.id), s])),
    catalogue: new Map(parsedCatalogue.items.map((e) => [String(e.id), e.name])),
  }
}

type DatedRow = { date: string; tenant_id: string; brand_id: string; source_id: string }

/** Ultima zi scrisă pentru brand de o altă conexiune (arhiva), în pozițiile sau în vizibilitatea lui. Filtrat explicit pe client și brand. */
async function archiveLastDate(db: Db, scope: { tenant_id: string; brand_id: string }, connectionId: string): Promise<string | null> {
  let last: string | null = null
  for (const table of ['rank_observations', 'seomonitor_group_visibility_daily']) {
    const rows = await db.select<DatedRow>(
      table,
      `select=date,tenant_id,brand_id,source_id&tenant_id=eq.${scope.tenant_id}&brand_id=eq.${scope.brand_id}&source_id=neq.${connectionId}&order=date.desc&limit=1`,
    )
    for (const r of rows) {
      if (r.tenant_id !== scope.tenant_id || r.brand_id !== scope.brand_id || r.source_id === connectionId) throw new Error(`${table}: rând citit din alt client, brand sau conexiune; opresc rularea.`)
      if (last === null || r.date > last) last = r.date
    }
  }
  return last
}

async function hasOwnRows(db: Db, scope: { tenant_id: string; brand_id: string }, connectionId: string): Promise<boolean> {
  const rows = await db.select<DatedRow>(
    'rank_observations',
    `select=date,tenant_id,brand_id,source_id&tenant_id=eq.${scope.tenant_id}&brand_id=eq.${scope.brand_id}&source_id=eq.${connectionId}&limit=1`,
  )
  for (const r of rows) {
    if (r.tenant_id !== scope.tenant_id || r.brand_id !== scope.brand_id || r.source_id !== connectionId) throw new Error('rank_observations: rând citit din alt client, brand sau conexiune; opresc rularea.')
  }
  return rows.length > 0
}

const PAGE = 1000
const MAX_PAGES = 200
const ID_CHUNK = 100

/**
 * Cuvintele care nu mai sunt în proiect devin `archived` (doar ale acestei conexiuni; arhiva altor surse nu se atinge).
 * Întoarce câte au fost marcate.
 */
export async function archiveMissingKeywords(db: Db, scope: { tenant_id: string; brand_id: string }, connectionId: string, current: Set<string>, at: string): Promise<number> {
  const filter = `tenant_id=eq.${scope.tenant_id}&brand_id=eq.${scope.brand_id}&source_id=eq.${connectionId}`
  const active = new Set<string>()
  for (let page = 0; page < MAX_PAGES; page++) {
    const rows = await db.select<{ keyword_id: string; tenant_id: string; brand_id: string; source_id: string }>(
      'keywords',
      `select=keyword_id,tenant_id,brand_id,source_id&${filter}&status=eq.active&order=keyword_id&limit=${PAGE}&offset=${page * PAGE}`,
    )
    for (const r of rows) {
      if (r.tenant_id !== scope.tenant_id || r.brand_id !== scope.brand_id || r.source_id !== connectionId) throw new Error('keywords: rând citit din alt client, brand sau conexiune; opresc rularea.')
      active.add(r.keyword_id)
    }
    if (rows.length < PAGE) break
  }
  const gone = [...active].filter((id) => !current.has(id) && /^[0-9]+$/.test(id))
  let archived = 0
  for (let i = 0; i < gone.length; i += ID_CHUNK) {
    const ids = gone.slice(i, i + ID_CHUNK)
    const rows = await db.update<{ tenant_id: string; brand_id: string; source_id: string }>('keywords', `${filter}&keyword_id=in.(${ids.join(',')})`, { status: 'archived', archived_detected_at: at })
    for (const r of rows) {
      if (r.tenant_id !== scope.tenant_id || r.brand_id !== scope.brand_id || r.source_id !== connectionId) throw new Error('keywords: rând scris în alt client, brand sau conexiune; opresc rularea.')
    }
    archived += rows.length
  }
  return archived
}

async function runBrand(deps: SerankingDeps, client: SerankingClient, conn: Conn, account: Account, now: () => Date): Promise<SerankingOutcome> {
  const { db } = deps
  const scope = scopeOf(conn)
  assertUuid(conn.id, 'connection_id')
  const siteId = conn.external_account_id
  const end = previousCalendarDayInBucharest(now())
  const cutover = await archiveLastDate(db, scope, conn.id)
  const lookback = (await hasOwnRows(db, scope, conn.id)) ? SERANKING_LOOKBACK_DAYS : SERANKING_BACKFILL_DAYS
  const earliest = addDaysIso(end, -(lookback - 1))
  const afterArchive = cutover === null ? earliest : addDaysIso(cutover, 1)
  /** Prima zi care se scrie. După `end` când arhiva acoperă deja ziua de ieri: atunci nu se scrie nicio zi. */
  const start = afterArchive > earliest ? afterArchive : earliest
  const nothingNew = start > end

  const handle = await startSyncRun(db, { ...scope, source: SOURCE_SERANKING, source_connection_id: conn.id, period_start: nothingNew ? end : start, period_end: end }, now)
  const errors: SyncRunError[] = []
  let rows = 0
  const finish = async (fatal: boolean, coverage?: SyncRunResult['coverage']): Promise<SerankingOutcome> => {
    const status = statusOf(errors, rows, fatal)
    await finishSyncRun(db, handle, { status, rows_written: rows, attempt_count: 1, errors, ...(coverage ? { coverage } : {}) }, now)
    return { tenant_id: conn.tenant_id, brand_id: conn.brand_id, connection_id: conn.id, source: SOURCE_SERANKING, status, sync_run_id: handle.id, rows_written: rows, errors }
  }

  try {
    if (!account.ok) {
      errors.push(account.error)
      return await finish(true)
    }
    const site = account.sites.get(siteId)
    if (!site) {
      errors.push({ code: 'site_not_found', status: null, dimension: `site:${siteId}`, message: 'Proiectul nu există în contul SE Ranking sau cheia nu are acces la el.' })
      return await finish(true)
    }
    const domain = normalizeDomain(site.name)
    if (!domain) {
      errors.push({ code: 'invalid_domain', status: null, dimension: `site:${siteId}`, message: 'Adresa site-ului din proiectul SE Ranking nu e un domeniu valid.' })
      return await finish(true)
    }
    if (site.is_active === 0 || site.is_active === '0') errors.push(note('proiectul e pus pe pauză în SE Ranking: nu apar verificări noi', 'site'))
    if (cutover !== null && afterArchive > earliest) errors.push(note(`zilele până la ${cutover} rămân din arhiva sursei vechi; se scriu doar zile de după`, 'archive'))
    if (nothingNew) errors.push(note('nicio zi nouă de scris încă: arhiva acoperă deja ziua de ieri', 'archive'))

    const provenance: Provenance = { ...scope, source_id: conn.id, campaign_id: siteId, sync_run_id: handle.id, collected_at: now().toISOString() }

    // 1. Cuvintele proiectului.
    const kw = await client.get(ROUTES.keywords, { site_id: siteId })
    if (!kw.ok) {
      errors.push(httpError(kw, 'keywords'))
      return await finish(true)
    }
    const keywords = normalizeKeywords(kw.payload, provenance, kw.payloadHash)
    errors.push(...issueErrors(keywords.issues))
    if (!keywords.ok) return await finish(true)

    // 2. Motoarele proiectului: cel mult unul pe dispozitiv.
    const eng = await client.get(ROUTES.siteEngines, { site_id: siteId })
    const parsedEngines = eng.ok ? parseList('site_engines', SiteEngineSchema, eng.payload) : null
    if (!eng.ok) errors.push(httpError(eng, 'site_engines'))
    else if (!parsedEngines!.ok) errors.push(invalidPayload('site_engines', eng.payload))
    const { chosen, notes: engineNotes } = chooseEngines(parsedEngines?.ok ? parsedEngines.items : [], account.catalogue)
    for (const n of engineNotes) errors.push(note(n, 'site_engines'))
    if (parsedEngines?.ok) {
      errors.push(...issueErrors(parsedEngines.issues))
      if (chosen.length === 0) errors.push({ code: 'no_google_engine', status: null, dimension: 'site_engines', message: 'Proiectul nu are niciun motor Google de colectat.' })
    }

    // 3. Pozițiile, vizibilitatea și zilele verificate, pe fiecare motor ales.
    const ranks: Row[] = []
    const visibility: Row[] = []
    const volumes = new Map<string, number | null>()
    let volumesKnown = false
    const checked = new Set<string>()
    let checkedKnown = chosen.length > 0 && !nothingNew
    // Fără zile noi se cere doar ziua de ieri, pentru volumele cuvintelor; rândurile ei nu se scriu.
    const windows = nothingNew ? [{ start: end, end }] : rangeWindows(start, end, SERANKING_WINDOW_DAYS)
    for (const engine of [...chosen].sort((a, b) => (a.device === b.device ? 0 : a.device === 'mobile' ? -1 : 1))) {
      const dim = (what: string) => `${what}:${engine.device}`
      for (const w of windows) {
        const range = { site_id: siteId, site_engine_id: engine.site_engine_id, date_from: w.start, date_to: w.end }
        const pos = await client.get(ROUTES.positions, { ...range, with_landing_pages: 1 })
        if (!pos.ok) errors.push(httpError(pos, dim('positions')))
        else {
          const n = normalizePositions(pos.payload, { ...provenance, domain, device: engine.device, engineId: engine.site_engine_id, start, end, groupOf: keywords.groupOf }, pos.payloadHash)
          errors.push(...issueErrors(n.issues))
          if (!n.ok) errors.push(invalidPayload(dim('positions'), pos.payload))
          else {
            ranks.push(...n.rows)
            // Volumul motorului de desktop are prioritate (se parcurge ultimul); altfel rămâne cel de mobil.
            for (const [id, v] of n.volumes) if (v !== null || !volumes.has(id)) volumes.set(id, v)
            volumesKnown = true
          }
        }
        if (nothingNew) continue

        const vis = await client.get(ROUTES.history, { ...range, type: 'visibility_percent' })
        if (!vis.ok) errors.push(httpError(vis, dim('visibility')))
        else {
          const series = historySeries('history', vis.payload, engine.site_engine_id)
          errors.push(...issueErrors(series.issues))
          if (!series.ok) errors.push(invalidPayload(dim('visibility'), vis.payload))
          else {
            const avg = await client.get(ROUTES.history, { ...range, type: 'avg_pos' })
            const avgSeries = avg.ok ? historySeries('history', avg.payload, engine.site_engine_id) : null
            if (!avg.ok) errors.push(httpError(avg, dim('avg_pos')))
            else if (!avgSeries!.ok) errors.push(invalidPayload(dim('avg_pos'), avg.payload))
            else errors.push(...issueErrors(avgSeries!.issues))
            visibility.push(...visibilityRows(series.points, avgSeries?.ok ? avgSeries.points : null, { ...provenance, domain, device: engine.device, start, end }, vis.payloadHash))
          }
        }

        const dates = await client.get(ROUTES.checkDates, range)
        const parsedDates = dates.ok ? checkDates(dates.payload) : null
        if (!dates.ok) errors.push(httpError(dates, dim('check_dates')))
        else if (!parsedDates!.ok) errors.push(invalidPayload(dim('check_dates'), dates.payload))
        if (parsedDates?.ok) {
          for (const d of parsedDates.dates) if (d >= start && d <= end) checked.add(d)
        } else checkedKnown = false
      }
    }

    // 4. Scrierea: cuvintele (cu volumul, când a fost citit), apoi pozițiile și vizibilitatea.
    const keywordRows = volumesKnown ? keywords.rows.map((r) => ({ ...r, search_volume: volumes.get(String(r.keyword_id)) ?? null })) : keywords.rows
    rows += await upsertScoped(db, 'keywords', KEYS.keywords, keywordRows, scope)
    const archived = await archiveMissingKeywords(db, scope, conn.id, new Set(keywords.rows.map((r) => String(r.keyword_id))), now().toISOString())
    if (archived > 0) errors.push(note(`${archived} ${archived === 1 ? 'cuvânt nu mai e' : 'cuvinte nu mai sunt'} în proiect: marcate ca arhivate`, 'keywords'))
    rows += await upsertScoped(db, 'rank_observations', KEYS.rank_observations, ranks, scope)
    rows += await upsertScoped(db, 'seomonitor_group_visibility_daily', KEYS.seomonitor_group_visibility_daily, visibility, scope)

    // 5. Acoperirea: zile scrise din zilele în care SE Ranking a verificat efectiv pozițiile.
    const covered = new Set(ranks.map((r) => String(r.date))).size
    const expected = checked.size
    const coverage = checkedKnown && expected > 0 ? { ranks: { expected_days: expected, covered_days: Math.min(covered, expected), coverage: Math.round((Math.min(covered, expected) / expected) * 10_000) / 10_000 } } : undefined
    if (!nothingNew && checkedKnown && expected === 0) errors.push(note(`SE Ranking nu a verificat pozițiile în nicio zi din ${daysInclusive(start, end)} cerute`, 'check_dates'))
    return await finish(false, coverage)
  } catch (err) {
    errors.push({ code: 'exception', status: null, message: (err as Error).message })
    return await finish(true)
  }
}
