// Colectarea SE Visible: întrebările urmărite și răspunsurile asistenților AI (text, citări, branduri menționate), per brand.
// Configurare: conexiunea `seranking_account` a clientului (cheia API în Vault, aceeași ca la SE Ranking) și câte o
// conexiune `sevisible` per brand (external_account_id = UUID-ul proiectului din SE Visible). Contract: docs/contracts/sevisible.md.
//
// Fără cheie (lipsă sau invalidă), conexiunile brandurilor clientului raportează `not_connected`: fără sync_run, fără cereri.
// Fiecare brand are un sync_run cu sursa `sevisible`. Eșecul unui brand nu le oprește pe celelalte.
//
// Arhiva rămâne neatinsă (decizia CF-20): se scriu doar zile de după ultima zi scrisă pentru brand de o altă conexiune,
// ca aceeași zi să nu fie numărată din două surse.

import type { ZodType } from 'zod'
import { getSourceToken, loadActiveConnections, recordProviderCalls, utcDay } from '../shared/connections.ts'
import { previousCalendarDayInBucharest } from '../shared/dates.ts'
import { DEMO_SKIP_REASON, loadDemoTenantIds } from '../shared/demo.ts'
import { CallBudget, type FetchLike, type Sleep } from '../shared/http-budget.ts'
import { finishSyncRun, startSyncRun, type SyncRunError, type SyncRunResult } from '../shared/sync-runs.ts'
import { assertUuid, type Db, type Row } from '../shared/supabase-rest.ts'
import { addDaysIso, isIsoDate } from '../google/dates.ts'
import { SerankingClient, type GetResult, type Params } from '../seranking/client.ts'
import { archiveMissingKeywords } from '../seranking/collect-core.ts'
import { SERANKING_CREDENTIAL_PROVIDER } from '../seranking/config.ts'
import { parseList, payloadShape, type ParseIssue, type Provenance } from '../seranking/normalize.ts'
import {
  ENGINES,
  ROUTES,
  SEVISIBLE_BACKFILL_DAYS,
  SEVISIBLE_BASE_URL,
  SEVISIBLE_LOOKBACK_DAYS,
  SEVISIBLE_MAX_CALLS,
  SEVISIBLE_MAX_PAGES,
  SEVISIBLE_PAGE,
  SEVISIBLE_PROVIDER,
  SOURCE_SEVISIBLE,
} from './config.ts'
import {
  BrandSchema,
  EngineSchema,
  LocationsSchema,
  ProjectDetailsSchema,
  ProjectSchema,
  PromptSchema,
  ResultDetailSchema,
  ResultSchema,
  answerRows,
  chooseResults,
  needsDetail,
  normalizePrompts,
  normalizeTopics,
  parseObject,
  checkFinishedOn,
  parsePage,
  trackedBrands,
  type ChosenResult,
  type Prompt,
  type Result,
} from './normalize.ts'
import { answerKey, refreshAiDaily, upsertAnswers, upsertReturning, type Original } from './write.ts'

export type SevisibleDeps = {
  db: Db
  fetch?: FetchLike
  sleep?: Sleep
  now?: () => Date
  random?: () => number
  maxCalls?: number
  /**
   * Doar la o rulare manuală, la cerere (decizia CF-31): ziua de azi intră și când verificarea ei e încă în curs în
   * SE Visible. Ziua se scrie cu ce e procesat până acum, cu o notă, și nu se numără ca zi acoperită.
   */
  includeTodayInProgress?: boolean
}

export type SevisibleOutcome = {
  tenant_id: string
  brand_id: string | null
  connection_id: string
  source: typeof SOURCE_SEVISIBLE
  status: 'succeeded' | 'partial' | 'failed' | 'not_connected'
  sync_run_id: string | null
  rows_written: number
  errors: SyncRunError[]
  reason?: string
}

type BrandConnection = { id: string; tenant_id: string; brand_id: string | null; provider: string; external_account_id: string; status: string }
type Conn = BrandConnection & { brand_id: string }
type Account = { ok: true; projects: Set<string> } | { ok: false; error: SyncRunError; credentialInvalid: boolean }
type Failure = Extract<GetResult, { ok: false }>
type Scope = { tenant_id: string; brand_id: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Notele (platforme sărite, răspunsuri în plus, întrebări arhivate) se raportează, dar nu schimbă statusul rulării. */
const isNote = (e: SyncRunError) => e.code.startsWith('parser_')
const note = (message: string, dimension?: string): SyncRunError => ({ code: 'parser_note', status: null, message, ...(dimension ? { dimension } : {}) })
const issueErrors = (issues: ParseIssue[]): SyncRunError[] => issues.map((i) => ({ code: `parser_${i.code}`, status: null, dimension: i.route, message: i.detail }))
const httpError = (r: Failure, dimension: string): SyncRunError => ({ code: r.kind, status: r.status, dimension, message: r.message })
/** Forma primită (tipuri și nume de câmpuri, fără valori) intră în mesaj: colectorul e scris din documentație, iar diferențele se văd doar pe contul real. */
const invalidPayload = (dimension: string, payload?: unknown): SyncRunError => ({
  code: 'invalid_payload',
  status: null,
  dimension,
  message: `Forma răspunsului ${dimension} s-a schimbat.${payload === undefined ? '' : ` Primit: ${payloadShape(payload)}.`}`,
})
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function statusOf(errors: SyncRunError[], rows: number, fatal: boolean): SyncRunResult['status'] {
  const real = errors.filter((e) => !isNote(e))
  if (fatal && rows === 0) return 'failed'
  if (real.length > 0) return rows > 0 ? 'partial' : 'failed'
  return 'succeeded'
}

/** Punctul de intrare: toate conexiunile `sevisible` active, grupate pe client. */
export async function collectSevisible(deps: SevisibleDeps): Promise<SevisibleOutcome[]> {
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
    await db.select<BrandConnection>('source_connections', `select=id,tenant_id,brand_id,provider,external_account_id,status&provider=eq.${SEVISIBLE_PROVIDER}&status=eq.active`)
  ).sort((a, b) => a.id.localeCompare(b.id))
  const demoTenants = connections.length > 0 ? await loadDemoTenantIds(db) : new Set<string>()
  const byTenant = new Map<string, Conn[]>()
  const brandsSeen = new Set<string>()
  const outcomes: SevisibleOutcome[] = []
  const notConnected = (c: BrandConnection, reason: string) =>
    outcomes.push({ tenant_id: c.tenant_id, brand_id: c.brand_id, connection_id: c.id, source: SOURCE_SEVISIBLE, status: 'not_connected', sync_run_id: null, rows_written: 0, errors: [], reason })
  for (const c of connections) {
    if (c.provider !== SEVISIBLE_PROVIDER || c.status !== 'active') throw new Error(`Conexiunea ${c.id} nu corespunde filtrului; opresc rularea.`)
    if (demoTenants.has(c.tenant_id)) notConnected(c, DEMO_SKIP_REASON)
    else if (!c.brand_id) notConnected(c, 'conexiune SE Visible fără brand')
    else if (!UUID.test(c.external_account_id.toLowerCase())) notConnected(c, 'id-ul proiectului SE Visible nu e un UUID')
    else if (!credentialByTenant.has(c.tenant_id)) notConnected(c, skippedReason.get(c.tenant_id) ?? 'cheie SE Ranking neconfigurată pentru acest client')
    // Tabelele țin un singur răspuns pe întrebare, platformă și zi: un brand are un singur proiect colectat.
    else if (brandsSeen.has(`${c.tenant_id}|${c.brand_id}`)) notConnected(c, 'brandul are deja o conexiune SE Visible activă; doar prima se colectează')
    else {
      brandsSeen.add(`${c.tenant_id}|${c.brand_id}`)
      byTenant.set(c.tenant_id, [...(byTenant.get(c.tenant_id) ?? []), { ...c, brand_id: c.brand_id }])
    }
  }

  for (const [tenantId, list] of byTenant) outcomes.push(...(await collectTenant(deps, credentialByTenant.get(tenantId)!.id, list)))
  return outcomes
}

async function collectTenant(deps: SevisibleDeps, credentialId: string, list: Conn[]): Promise<SevisibleOutcome[]> {
  const { db } = deps
  const now = deps.now ?? (() => new Date())
  const token = await getSourceToken(db, credentialId)
  const client = new SerankingClient({ token, budget: new CallBudget(deps.maxCalls ?? SEVISIBLE_MAX_CALLS), fetch: deps.fetch, sleep: deps.sleep, random: deps.random, baseUrl: SEVISIBLE_BASE_URL })

  const account = await loadAccount(client)
  await recordProviderCalls(db, { tenant_id: list[0]!.tenant_id, brand_id: null, source_connection_id: credentialId, call_date_utc: utcDay(now()), purpose: 'collect', calls: client.budget.used })
  // Doar 401 înseamnă cheie greșită. 403 = cheie bună, dar fără drept pe SE Visible (documentat): cheia rămâne validă
  // pentru SE Ranking, care o folosește și el.
  if (!account.ok && account.credentialInvalid) {
    await db.rpc('record_source_validation', { p_connection_id: credentialId, p_ok: false, p_error: `HTTP ${account.error.status ?? ''}`.trim() }).catch(() => undefined)
  } else if (account.ok) {
    await db.rpc('record_source_validation', { p_connection_id: credentialId, p_ok: true }).catch(() => undefined)
  }

  const out: SevisibleOutcome[] = []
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
  const projects = await client.get(ROUTES.projects)
  if (!projects.ok) return { ok: false, error: httpError(projects, 'projects'), credentialInvalid: projects.status === 401 }
  // Documentat ca listă simplă; lista împachetată (`items`, `data`, `projects`) e acceptată la fel, ca la listarea din aplicație.
  const body = projects.payload as Record<string, unknown> | unknown[] | null
  const list = Array.isArray(body) ? body : (['items', 'data', 'projects'] as const).map((k) => body?.[k]).find(Array.isArray)
  const parsed = parseList('projects', ProjectSchema, list)
  if (!parsed.ok) return { ok: false, error: invalidPayload('projects', projects.payload), credentialInvalid: false }
  return { ok: true, projects: new Set(parsed.items.map((p) => p.id.toLowerCase())) }
}

type DatedRow = { crawl_at: string; tenant_id: string; brand_id: string; source_id: string }

/** Ultima zi scrisă pentru brand de o altă conexiune (arhiva), în răspunsuri, citări sau prezențe. Filtrat explicit pe client și brand. */
async function archiveLastDate(db: Db, scope: Scope, connectionId: string): Promise<string | null> {
  let last: string | null = null
  for (const table of ['ai_answers', 'ai_citations', 'ai_brand_observations']) {
    const rows = await db.select<DatedRow>(
      table,
      `select=crawl_at,tenant_id,brand_id,source_id&tenant_id=eq.${scope.tenant_id}&brand_id=eq.${scope.brand_id}&source_id=neq.${connectionId}&order=crawl_at.desc&limit=1`,
    )
    for (const r of rows) {
      if (r.tenant_id !== scope.tenant_id || r.brand_id !== scope.brand_id || r.source_id === connectionId) throw new Error(`${table}: rând citit din alt client, brand sau conexiune; opresc rularea.`)
      if (last === null || r.crawl_at > last) last = r.crawl_at
    }
  }
  return last
}

type StoredAnswer = DatedRow & { engine: string; keyword_id: string; payload_hash: string }

/** Amprentele răspunsurilor deja salvate de această conexiune într-un interval (`range` lipsă: un singur rând, din orice zi). */
async function storedAnswers(db: Db, scope: Scope, connectionId: string, range: { start: string; end: string } | null): Promise<Map<string, string>> {
  const filter = `select=engine,keyword_id,crawl_at,payload_hash,tenant_id,brand_id,source_id&tenant_id=eq.${scope.tenant_id}&brand_id=eq.${scope.brand_id}&source_id=eq.${connectionId}`
  const out = new Map<string, string>()
  const pages = range ? SEVISIBLE_MAX_PAGES : 1
  for (let page = 0; page < pages; page++) {
    const query = range
      ? `${filter}&crawl_at=gte.${range.start}&crawl_at=lte.${range.end}&order=crawl_at,engine,keyword_id&limit=${SEVISIBLE_PAGE}&offset=${page * SEVISIBLE_PAGE}`
      : `${filter}&limit=1`
    const rows = await db.select<StoredAnswer>('ai_answers', query)
    for (const r of rows) {
      if (r.tenant_id !== scope.tenant_id || r.brand_id !== scope.brand_id || r.source_id !== connectionId) throw new Error('ai_answers: rând citit din alt client, brand sau conexiune; opresc rularea.')
      out.set(answerKey(r), r.payload_hash)
    }
    if (rows.length < SEVISIBLE_PAGE) break
  }
  return out
}

/** Toate paginile unei liste `{ items, total }`. Se oprește la prima pagină eșuată sau cu altă formă. */
async function getAllPages<T>(
  client: SerankingClient,
  path: string,
  params: Params,
  route: string,
  schema: ZodType<T>,
): Promise<{ ok: true; items: T[]; issues: ParseIssue[]; payloadHash: string } | { ok: false; failure: Failure | null; payload?: unknown }> {
  const items: T[] = []
  const issues: ParseIssue[] = []
  let payloadHash = ''
  for (let page = 0; page < SEVISIBLE_MAX_PAGES; page++) {
    const res = await client.get(path, { ...params, limit: SEVISIBLE_PAGE, offset: page * SEVISIBLE_PAGE })
    if (!res.ok) return { ok: false, failure: res }
    const parsed = parsePage(route, schema, res.payload)
    if (!parsed.ok) return { ok: false, failure: null, payload: res.payload }
    if (page === 0) payloadHash = res.payloadHash
    items.push(...parsed.items)
    issues.push(...parsed.issues)
    const pageSize = (res.payload as { items: unknown[] }).items.length
    if (pageSize < SEVISIBLE_PAGE || (parsed.total !== null && (page + 1) * SEVISIBLE_PAGE >= parsed.total)) break
  }
  return { ok: true, items, issues, payloadHash }
}

async function runBrand(deps: SevisibleDeps, client: SerankingClient, conn: Conn, account: Account, now: () => Date): Promise<SevisibleOutcome> {
  const { db } = deps
  assertUuid(conn.tenant_id, 'tenant_id')
  assertUuid(conn.brand_id, 'brand_id')
  assertUuid(conn.id, 'connection_id')
  const scope: Scope = { tenant_id: conn.tenant_id, brand_id: conn.brand_id }
  const projectId = conn.external_account_id.toLowerCase()
  const yesterday = previousCalendarDayInBucharest(now())
  // Proiectul se citește înaintea ferestrei: el spune dacă verificarea de azi s-a încheiat. De regulă se citește până ieri;
  // ziua de azi intră doar când SE Visible o declară încheiată (un proiect nou are prima verificare în ziua adăugării).
  const det = account.ok && account.projects.has(projectId) ? await client.get(ROUTES.project(projectId)) : null
  const details = det?.ok ? parseObject('project', ProjectDetailsSchema, det.payload) : null
  const today = addDaysIso(yesterday, 1)
  const finishedToday = details?.ok === true && checkFinishedOn(details.value, today)
  /** Ziua de azi luată la cerere, cu verificarea în curs: e începută (apare între zilele verificate), dar nu e declarată încheiată. */
  const partialToday = !finishedToday && deps.includeTodayInProgress === true && details?.ok === true && (details.value.check_dates ?? []).includes(today)
  const end = finishedToday || partialToday ? today : yesterday
  const cutover = await archiveLastDate(db, scope, conn.id)
  const firstRun = (await storedAnswers(db, scope, conn.id, null)).size === 0
  const earliest = addDaysIso(end, -((firstRun ? SEVISIBLE_BACKFILL_DAYS : SEVISIBLE_LOOKBACK_DAYS) - 1))
  const afterArchive = cutover === null ? earliest : addDaysIso(cutover, 1)
  /** Prima zi care se scrie. După `end` când arhiva acoperă deja ziua de ieri: atunci nu se scrie nicio zi. */
  const start = afterArchive > earliest ? afterArchive : earliest
  const nothingNew = start > end

  const handle = await startSyncRun(db, { ...scope, source: SOURCE_SEVISIBLE, source_connection_id: conn.id, period_start: nothingNew ? end : start, period_end: end }, now)
  const errors: SyncRunError[] = []
  let rows = 0
  const finish = async (fatal: boolean, coverage?: SyncRunResult['coverage']): Promise<SevisibleOutcome> => {
    const status = statusOf(errors, rows, fatal)
    await finishSyncRun(db, handle, { status, rows_written: rows, attempt_count: 1, errors, ...(coverage ? { coverage } : {}) }, now)
    return { tenant_id: conn.tenant_id, brand_id: conn.brand_id, connection_id: conn.id, source: SOURCE_SEVISIBLE, status, sync_run_id: handle.id, rows_written: rows, errors }
  }
  // Aceeași eroare pe zeci de întrebări se raportează o dată, cu numărul de apariții.
  const repeated = new Map<string, { error: SyncRunError; base: string; count: number }>()
  const pushOnce = (e: SyncRunError) => {
    const key = `${e.code}|${e.dimension ?? ''}`
    const seen = repeated.get(key)
    if (seen) {
      seen.count++
      seen.error.message = `${seen.base} (de ${seen.count} ori)`
    } else {
      repeated.set(key, { error: e, base: e.message, count: 1 })
      errors.push(e)
    }
  }

  try {
    if (!account.ok) {
      errors.push(account.error)
      return await finish(true)
    }
    if (!account.projects.has(projectId)) {
      errors.push({ code: 'project_not_found', status: null, dimension: 'project', message: 'Proiectul nu există în contul SE Visible sau cheia nu are acces la el.' })
      return await finish(true)
    }

    // 1. Proiectul (citit mai sus): subiectele, zilele verificate, domeniul.
    if (!det || !det.ok) {
      errors.push(det ? httpError(det, 'project') : { code: 'exception', status: null, dimension: 'project', message: 'Proiectul nu a fost citit.' })
      return await finish(true)
    }
    if (!details || !details.ok) {
      errors.push(invalidPayload('project', det.payload))
      return await finish(true)
    }

    // 2. Brandurile urmărite: brandul principal și competitorii, cu domeniile lor.
    const br = await client.get(ROUTES.brands(projectId))
    if (!br.ok) {
      errors.push(httpError(br, 'brands'))
      return await finish(true)
    }
    const parsedBrands = parseList('brands', BrandSchema, br.payload)
    if (!parsedBrands.ok) {
      errors.push(invalidPayload('brands', br.payload))
      return await finish(true)
    }
    errors.push(...issueErrors(parsedBrands.issues))
    const brands = trackedBrands(parsedBrands.items, details.value.project.domain)
    if (!brands.ownDomain) {
      errors.push({ code: 'invalid_domain', status: null, dimension: 'project', message: 'Adresa site-ului din proiectul SE Visible nu e un domeniu valid.' })
      return await finish(true)
    }
    for (const n of brands.notes) errors.push(note(n, 'brands'))
    if (cutover !== null && afterArchive > earliest) errors.push(note(`zilele până la ${cutover} rămân din arhiva sursei vechi; se scriu doar zile de după`, 'archive'))
    if (nothingNew) errors.push(note('nicio zi nouă de scris încă: arhiva acoperă deja ziua de ieri', 'archive'))
    // Zilele verificate de SE Visible în fereastră. Fără niciuna, lista de răspunsuri e refuzată cu 400 („No checks found for
    // the given date range”, 30 dec. 2026): nu e o eroare, proiectul nu are încă date în perioada cerută. Lista lipsă = nu se știe.
    const checkDays = Array.isArray(details.value.check_dates) ? details.value.check_dates.filter((d) => isIsoDate(d)) : null
    const noChecks = !nothingNew && checkDays !== null && !checkDays.some((d) => d >= start && d <= end)
    if (noChecks) {
      const last = checkDays!.length ? checkDays![checkDays!.length - 1]! : null
      const percent = details.value.check?.processed_percent
      const progress = last === today ? ` (verificarea de azi: ${typeof percent === 'number' ? `${percent}% procesat` : 'în curs'}; se colectează după ce se încheie)` : ''
      errors.push(note(`SE Visible nu are verificări între ${start} și ${end}; ${last ? `ultima zi verificată: ${last}${progress}` : 'proiectul nu a fost verificat încă'}`, 'results'))
    } else if (partialToday) {
      const percent = details.value.check?.processed_percent
      errors.push(note(`ziua de azi (${today}) e colectată parțial, la cerere: ${typeof percent === 'number' ? `${percent}% procesat` : 'verificare în curs'} în SE Visible; se completează la rulările următoare`, 'results'))
    } else if (end === today) errors.push(note(`verificarea de azi (${today}) e încheiată în SE Visible și intră în colectare`, 'results'))

    // 3. Platformele proiectului: doar cele patru ale produsului.
    let models = Object.keys(ENGINES)
    const eng = await client.get(ROUTES.engines(projectId))
    const parsedEngines = eng.ok ? parseList('engines', EngineSchema, eng.payload) : null
    if (!eng.ok) errors.push(httpError(eng, 'engines'))
    else if (!parsedEngines!.ok) errors.push(invalidPayload('engines', eng.payload))
    else {
      const types = parsedEngines!.items.map((e) => e.engine_type)
      models = models.filter((m) => types.includes(m))
      const other = [...new Set(types.filter((t) => !ENGINES[t]))].map((t) => t.slice(0, 40))
      if (other.length) errors.push(note(`platforme din afara produsului, necolectate: ${other.join(', ')}`, 'engines'))
      if (models.length === 0) errors.push({ code: 'no_supported_engine', status: null, dimension: 'engines', message: 'Proiectul nu urmărește niciuna dintre platformele produsului (ChatGPT, Gemini, Perplexity, AI Overview).' })
    }

    // 4. Locațiile: tabelele țin un singur răspuns pe întrebare, platformă și zi, deci o singură locație.
    let locationId: string | null = null
    const loc = await client.get(ROUTES.locations(projectId))
    const parsedLocations = loc.ok ? parseObject('locations', LocationsSchema, loc.payload) : null
    if (!loc.ok) errors.push(httpError(loc, 'locations'))
    else if (!parsedLocations!.ok) errors.push(invalidPayload('locations', loc.payload))
    else if (parsedLocations!.value.locations.length > 1) {
      const first = parsedLocations!.value.locations[0]!
      if (UUID.test(first.id.toLowerCase())) {
        locationId = first.id.toLowerCase()
        errors.push(note(`proiectul are ${parsedLocations!.value.locations.length} locații; se colectează doar prima (${(first.country_code ?? '?').slice(0, 8)})`, 'locations'))
      }
    }

    // 5. Întrebările urmărite.
    const range = { 'date_range[0][from]': nothingNew ? end : start, 'date_range[0][to]': end }
    const provenance: Provenance = { ...scope, source_id: conn.id, campaign_id: projectId, sync_run_id: handle.id, collected_at: now().toISOString() }
    const list = await getAllPages<Prompt>(client, ROUTES.prompts(projectId), { group_mode: 'prompt', ...range }, 'prompts', PromptSchema)
    if (!list.ok) {
      errors.push(list.failure ? httpError(list.failure, 'prompts') : invalidPayload('prompts', list.payload))
      return await finish(true)
    }
    const prompts = normalizePrompts(list.items, provenance, list.payloadHash)
    errors.push(...issueErrors(list.issues), ...issueErrors(prompts.issues))
    const topics = normalizeTopics(details.value, provenance, det.payloadHash)
    errors.push(...issueErrors(topics.issues))

    // 6. Răspunsurile fiecărei întrebări, în fereastra cerută.
    const chosen: ChosenResult[] = []
    let extra = 0
    let exhausted = false
    const incomplete = new Set<string>()
    let listingComplete = true
    if (!nothingNew && !noChecks && models.length > 0) {
      const promptIds = prompts.rows.map((r) => String(r.keyword_id)).sort((a, b) => Number(a) - Number(b))
      for (const promptId of promptIds) {
        // Listele de valori se trimit cu paranteze (`model_types[]=a&model_types[]=b`): cheia repetată fără paranteze e respinsă
        // cu 422, „The model types field must be an array.” (prima rulare reală, 30 dec. 2026).
        const res = await getAllPages<Result>(client, ROUTES.results(projectId, promptId), { ...range, 'model_types[]': models, ...(locationId ? { 'location_ids[]': [locationId] } : {}) }, 'results', ResultSchema)
        if (!res.ok) {
          listingComplete = false
          pushOnce(res.failure ? httpError(res.failure, 'results') : invalidPayload('results', res.payload))
          if (res.failure?.kind === 'budget_exhausted') {
            exhausted = true
            break
          }
          continue
        }
        for (const i of issueErrors(res.issues)) pushOnce(i)
        const picked = chooseResults(promptId, res.items, { start, end })
        for (const i of issueErrors(picked.issues)) pushOnce(i)
        chosen.push(...picked.chosen)
        extra += picked.extra
      }
    }
    if (extra > 0) errors.push(note(`${plural(extra, 'răspuns în plus nu a fost salvat', 'răspunsuri în plus nu au fost salvate')}: se ține unul pe întrebare, platformă și zi`, 'results'))

    // 7. Detaliile (citări, branduri) doar pentru răspunsurile noi sau schimbate, de la ziua cea mai veche spre cea mai nouă.
    const stored = nothingNew ? new Map<string, string>() : await storedAnswers(db, scope, conn.id, { start, end })
    const keyOf = (c: ChosenResult) => answerKey({ engine: c.engine, keyword_id: c.promptId, crawl_at: c.day })
    const fresh = chosen.filter((c) => stored.get(keyOf(c)) !== c.hash).sort((a, b) => a.day.localeCompare(b.day) || Number(a.promptId) - Number(b.promptId) || a.engine.localeCompare(b.engine))
    const context = { ...provenance, ownDomain: brands.ownDomain, competitors: brands.competitors, groupOf: prompts.groupOf }
    const answers: Row[] = []
    const originals: Original[] = []
    const citations: Row[] = []
    const observations: Row[] = []
    for (const c of fresh) {
      if (exhausted) {
        incomplete.add(c.day)
        continue
      }
      let detail = null
      if (needsDetail(c.item)) {
        const res = await client.get(ROUTES.result(projectId, c.promptId, c.resultId))
        const parsed = res.ok ? parseObject('result', ResultDetailSchema, res.payload) : null
        if (!res.ok || !parsed!.ok) {
          // Fără detaliu, răspunsul nu se scrie deloc: scris fără citări, ar părea complet la rularea următoare.
          pushOnce(res.ok ? invalidPayload('result', res.payload) : httpError(res, 'result'))
          incomplete.add(c.day)
          if (!res.ok && res.kind === 'budget_exhausted') exhausted = true
          continue
        }
        detail = parsed!.value
      }
      const built = answerRows(c, detail, context)
      answers.push(built.answer)
      if (built.original) originals.push({ key: keyOf(c), ...built.original })
      citations.push(...built.citations)
      observations.push(...built.observations)
    }

    // 8. Scrierea: subiectele și întrebările, apoi citările și prezențele, la urmă răspunsurile. Un răspuns salvat
    //    înseamnă că restul rândurilor lui au fost scrise înainte.
    rows += (await upsertReturning(db, 'keyword_groups', topics.rows, scope)).length
    rows += (await upsertReturning(db, 'keywords', prompts.rows, scope)).length
    const archived = await archiveMissingKeywords(db, scope, conn.id, new Set(prompts.rows.map((r) => String(r.keyword_id))), now().toISOString())
    if (archived > 0) errors.push(note(`${plural(archived, 'întrebare nu mai e', 'întrebări nu mai sunt')} în proiect: marcate ca arhivate`, 'prompts'))
    rows += (await upsertReturning(db, 'ai_citations', citations, scope)).length
    rows += (await upsertReturning(db, 'ai_brand_observations', observations, scope)).length
    const written = await upsertAnswers(db, answers, originals, scope)
    rows += written.written
    if (written.originalsError) errors.push({ code: 'ai_originals_not_saved', status: null, dimension: 'ai_answer_originals', message: written.originalsError })
    if (answers.length > 0) {
      const refreshed = await refreshAiDaily(db, scope)
      if (refreshed.error) errors.push({ code: 'ai_daily_not_refreshed', status: null, dimension: 'ai_answer_daily', message: refreshed.error })
    }

    // 9. Acoperirea: zile cu toate răspunsurile salvate, din zilele în care SE Visible a verificat proiectul.
    const checkDates = details.value.check_dates
    const expectedDays = (checkDates ?? []).filter((d) => isIsoDate(d) && d >= start && d <= end)
    // O zi luată cu verificarea în curs nu e acoperită: îi lipsesc răspunsurile neprocesate încă.
    const coveredDays = new Set(chosen.map((c) => c.day).filter((d) => !incomplete.has(d) && !(partialToday && d === today)))
    const expected = new Set(expectedDays).size
    const covered = Math.min(coveredDays.size, expected)
    const coverage = !nothingNew && listingComplete && Array.isArray(checkDates) && expected > 0 ? { ai_answers: { expected_days: expected, covered_days: covered, coverage: Math.round((covered / expected) * 10_000) / 10_000 } } : undefined
    return await finish(false, coverage)
  } catch (err) {
    errors.push({ code: 'exception', status: null, message: (err as Error).message })
    return await finish(true)
  }
}
