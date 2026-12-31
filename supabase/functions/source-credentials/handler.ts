// Funcția server pentru credențialele surselor. Independentă de runtime (doar fetch), testabilă în Node.
//
// POST { action: "set_token", connection_id, token }  → scrie tokenul în Vault (doar agency_admin)
// POST { action: "validate", connection_id }           → un singur apel la furnizor; consumă din bugetul zilnic
// POST { action: "list_accounts", connection_id, kind } → conturile pe care le vede cheia clientului (doar ID și nume)
// POST { action: "competitor_suggestions", brand_id }   → propuneri pentru setul de competitori (Planable, răspunsurile AI)
//
// Tokenul nu apare niciodată în răspuns sau în loguri.

import { ALLOWED_HEADERS } from '../_shared/cors.ts'
import { MFA_REQUIRED, passedMfa } from '../_shared/mfa.ts'
import { planableCompetitors, rankDomains } from './competitors.ts'
import { DISCOVER, DISCOVER_DAILY_LIMIT, SERANKING_KEY_RENEW, SERANKING_SITES_URL, discover, type DiscoverKind } from './discover.ts'

export type HandlerEnv = {
  supabaseUrl: string
  serviceRoleKey: string
  anonKey: string
  allowedOrigin?: string
}

export type HandlerDeps = {
  env: HandlerEnv
  fetch: (input: string, init?: RequestInit) => Promise<Response>
  now: () => Date
}

export const CLARITY_ENDPOINT = 'https://www.clarity.ms/export-data/api/v1/project-live-insights'

/**
 * Furnizorii care se pot testa cu un singur apel de citire. `limit` = testele permise pe zi (UTC) per conexiune:
 * la Clarity e chiar bugetul furnizorului (10 apeluri/zi, comun cu colectarea); la ceilalți e o limită proprie, ca
 * testele repetate să nu consume cota zilnică.
 */
type Validator = {
  label: string
  limit: number
  url: string
  headers: (token: string) => Record<string, string>
  renew: string
  /** Cum se numește credențialul în mesaje (implicit „tokenul”). */
  what?: string
  /** Coduri HTTP care înseamnă „token refuzat” (implicit 401 și 403; Meta răspunde 400 cu cod 190). */
  invalidStatuses?: number[]
}
export const VALIDATORS: Record<string, Validator> = {
  clarity: {
    label: 'Clarity', limit: 10, url: `${CLARITY_ENDPOINT}?numOfDays=1`,
    headers: (t) => ({ Authorization: `Bearer ${t}` }), renew: 'Generează un token nou din Settings → Data Export.',
  },
  meta_account: {
    label: 'Meta', limit: 20, url: 'https://graph.facebook.com/v26.0/me?fields=id',
    headers: (t) => ({ Authorization: `Bearer ${t}`, Accept: 'application/json' }), renew: 'Generează un token nou pentru system user din Business Settings → System users (permisiunea ads_read).',
    invalidStatuses: [400, 401, 403],
  },
  planable_account: {
    label: 'Planable', limit: 20, url: 'https://api.planable.io/api/v1/workspaces',
    headers: (t) => ({ Authorization: `Bearer ${t}`, Accept: 'application/json' }), renew: 'Creează un token nou (scope Read) din Company settings → API tokens.',
  },
  // Cheia API a contului SE Ranking, folosită și de SE Visible. Testul citește lista proiectelor (o cerere, fără cost).
  seranking_account: {
    label: 'SE Ranking', limit: 20, url: SERANKING_SITES_URL,
    headers: (t) => ({ Authorization: `Token ${t}`, Accept: 'application/json' }), renew: SERANKING_KEY_RENEW, what: 'cheia',
  },
}
export const DAILY_LIMIT: Record<string, number> = Object.fromEntries(Object.entries(VALIDATORS).map(([k, v]) => [k, v.limit]))

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Connection = {
  id: string
  tenant_id: string
  brand_id: string | null
  provider: string
  status: string
  credential_status: string
}

class HttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function corsHeaders(env: HandlerEnv): Record<string, string> {
  if (!env.allowedOrigin) return {}
  return {
    'Access-Control-Allow-Origin': env.allowedOrigin,
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

function json(env: HandlerEnv, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(env) },
  })
}

export async function handle(req: Request, deps: HandlerDeps): Promise<Response> {
  const { env } = deps
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(env) })
  if (req.method !== 'POST') return json(env, 405, { error: 'Metodă nepermisă.' })

  try {
    const userId = await authenticate(req, deps)

    let body: { action?: unknown; connection_id?: unknown; token?: unknown; kind?: unknown; brand_id?: unknown }
    try {
      body = (await req.json()) as typeof body
    } catch {
      throw new HttpError(400, 'Corp JSON invalid.')
    }
    if (body.action === 'competitor_suggestions') {
      if (typeof body.brand_id !== 'string' || !UUID.test(body.brand_id)) throw new HttpError(400, 'brand_id invalid.')
      return json(env, 200, await competitorSuggestions(deps, userId, body.brand_id))
    }
    if (typeof body.connection_id !== 'string' || !UUID.test(body.connection_id)) {
      throw new HttpError(400, 'connection_id invalid.')
    }

    if (body.action === 'set_token') {
      if (typeof body.token !== 'string') throw new HttpError(400, 'Lipsește tokenul.')
      return json(env, 200, await setToken(deps, userId, body.connection_id, body.token))
    }
    if (body.action === 'validate') {
      return json(env, 200, await validate(deps, userId, body.connection_id))
    }
    if (body.action === 'list_accounts') {
      if (typeof body.kind !== 'string' || !(body.kind in DISCOVER)) throw new HttpError(400, 'Tip de cont necunoscut.')
      return json(env, 200, await listAccounts(deps, userId, body.connection_id, body.kind as DiscoverKind))
    }
    throw new HttpError(400, 'Acțiune necunoscută.')
  } catch (err) {
    if (err instanceof HttpError) return json(env, err.status, { error: err.message })
    console.error('source-credentials: eroare internă', (err as Error).name)
    return json(env, 500, { error: 'Eroare internă.' })
  }
}

// --- Autentificare și autorizare --------------------------------------------------------------

async function authenticate(req: Request, { env, fetch }: HandlerDeps): Promise<string> {
  const auth = req.headers.get('authorization') ?? ''
  if (!/^Bearer\s+\S+$/i.test(auth)) throw new HttpError(401, 'Autentificare necesară.')
  const res = await fetch(`${env.supabaseUrl}/auth/v1/user`, {
    headers: { apikey: env.anonKey, Authorization: auth },
  })
  if (!res.ok) throw new HttpError(401, 'Sesiune invalidă sau expirată.')
  const user = (await res.json()) as { id?: unknown }
  if (typeof user.id !== 'string' || !UUID.test(user.id)) throw new HttpError(401, 'Sesiune invalidă.')
  if (!passedMfa(auth)) throw new HttpError(403, MFA_REQUIRED)
  return user.id
}

function serviceHeaders(env: HandlerEnv): Record<string, string> {
  return {
    apikey: env.serviceRoleKey,
    Authorization: `Bearer ${env.serviceRoleKey}`,
    'Content-Type': 'application/json',
  }
}

async function rest<T>(deps: HandlerDeps, path: string, init: RequestInit = {}): Promise<T> {
  const res = await deps.fetch(`${deps.env.supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: { ...serviceHeaders(deps.env), ...(init.headers as Record<string, string> | undefined) },
  })
  const text = await res.text()
  if (!res.ok) {
    let code = ''
    try {
      code = (JSON.parse(text) as { code?: string }).code ?? ''
    } catch {
      // ignorat
    }
    if (code === '42501') throw new HttpError(403, 'Acces refuzat.')
    if (code === 'P0002') throw new HttpError(404, 'Conexiune inexistentă, inactivă sau fără token.')
    if (code === '22023') throw new HttpError(422, 'Token gol sau prea lung.')
    throw new Error(`REST ${path.split('?')[0]}: ${res.status}`)
  }
  return (text ? JSON.parse(text) : null) as T
}

async function loadConnection(deps: HandlerDeps, connectionId: string): Promise<Connection> {
  const rows = await rest<Connection[]>(
    deps,
    `source_connections?select=id,tenant_id,brand_id,provider,status,credential_status&id=eq.${connectionId}`,
  )
  const conn = rows[0]
  if (!conn || conn.status !== 'active') throw new HttpError(404, 'Conexiune inexistentă sau inactivă.')
  return conn
}

/** Verificare explicită: utilizatorul e agency_admin activ în tenantul conexiunii (sau al brandului). */
async function assertAgencyAdmin(deps: HandlerDeps, userId: string, tenantId: string, notFound = 'Conexiune inexistentă sau inactivă.'): Promise<void> {
  const rows = await rest<Array<{ role: string }>>(
    deps,
    `memberships?select=role,tenants!inner(status)&tenant_id=eq.${tenantId}&user_id=eq.${userId}` +
      `&revoked_at=is.null&role=eq.agency_admin&tenants.status=eq.active`,
  )
  if (rows.length === 1) return
  // Fără niciun rol în tenant: 404, ca la RLS (nu confirmăm existența conexiunii altui client).
  const member = await rest<Array<{ role: string }>>(
    deps,
    `memberships?select=role&tenant_id=eq.${tenantId}&user_id=eq.${userId}&revoked_at=is.null`,
  )
  if (member.length === 0) throw new HttpError(404, notFound)
  throw new HttpError(403, 'Doar agency_admin al clientului poate gestiona sursele.')
}

// --- Acțiuni ---------------------------------------------------------------------------------

async function setToken(deps: HandlerDeps, userId: string, connectionId: string, token: string) {
  const conn = await loadConnection(deps, connectionId)
  await assertAgencyAdmin(deps, userId, conn.tenant_id)
  // Verificarea de rol se repetă în corpul funcției SQL.
  const status = await rest<string>(deps, 'rpc/set_source_token', {
    method: 'POST',
    body: JSON.stringify({ p_actor_user_id: userId, p_connection_id: connectionId, p_token: token }),
  })
  return { connection_id: connectionId, credential_status: status }
}

function utcDay(d: Date): string {
  return d.toISOString().slice(0, 10)
}

async function callsToday(deps: HandlerDeps, connectionId: string, day: string): Promise<number> {
  const rows = await rest<Array<{ calls: number }>>(
    deps,
    `provider_api_calls?select=calls&source_connection_id=eq.${connectionId}&call_date_utc=eq.${day}`,
  )
  return rows.reduce((sum, r) => sum + r.calls, 0)
}

async function validate(deps: HandlerDeps, userId: string, connectionId: string) {
  const conn = await loadConnection(deps, connectionId)
  await assertAgencyAdmin(deps, userId, conn.tenant_id)

  const validator = VALIDATORS[conn.provider]
  if (validator === undefined) throw new HttpError(422, `Validarea nu e disponibilă pentru ${conn.provider}.`)
  const limit = validator.limit
  if (conn.credential_status === 'missing') throw new HttpError(409, 'Conexiunea nu are token.')

  const day = utcDay(deps.now())
  const used = await callsToday(deps, connectionId, day)
  if (used >= limit) {
    return {
      connection_id: connectionId,
      credential_status: conn.credential_status,
      calls_today: used,
      daily_limit: limit,
      outcome: 'budget_exhausted',
      message: `Bugetul zilnic de ${limit} apeluri e consumat. Testarea nu a fost rulată.`,
    }
  }

  const token = await rest<string>(deps, 'rpc/get_source_token', {
    method: 'POST',
    body: JSON.stringify({ p_connection_id: connectionId }),
  })

  // Apelul se contorizează înainte de a fi făcut: un apel pornit consumă bugetul chiar dacă eșuează.
  await rest(deps, 'provider_api_calls', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      tenant_id: conn.tenant_id,
      brand_id: conn.brand_id,
      source_connection_id: connectionId,
      call_date_utc: day,
      purpose: 'validate',
      calls: 1,
      actor_user_id: userId,
    }),
  })

  let httpStatus: number | null = null
  try {
    const res = await deps.fetch(validator.url, { headers: validator.headers(token) })
    httpStatus = res.status
    await res.body?.cancel()
  } catch {
    httpStatus = null
  }

  let outcome: 'valid' | 'invalid' | 'rate_limited' | 'provider_error'
  let message: string
  let credentialStatus = conn.credential_status
  if (httpStatus !== null && httpStatus >= 200 && httpStatus < 300) {
    outcome = 'valid'
    message = 'Conexiunea funcționează.'
  } else if (httpStatus !== null && (validator.invalidStatuses ?? [401, 403]).includes(httpStatus)) {
    outcome = 'invalid'
    message = `${validator.label} a refuzat ${validator.what ?? 'tokenul'} (${httpStatus}). ${validator.renew}`
  } else if (httpStatus === 429) {
    outcome = 'rate_limited'
    message = `${validator.label} a răspuns 429: limita de apeluri e atinsă. Starea ${validator.what === 'cheia' ? 'cheii' : 'tokenului'} nu s-a schimbat.`
  } else {
    outcome = 'provider_error'
    message = `${validator.label} nu a răspuns corect (${httpStatus ?? 'eroare de rețea'}). Starea ${validator.what === 'cheia' ? 'cheii' : 'tokenului'} nu s-a schimbat.`
  }

  if (outcome === 'valid' || outcome === 'invalid') {
    credentialStatus = await rest<string>(deps, 'rpc/record_source_validation', {
      method: 'POST',
      body: JSON.stringify({
        p_connection_id: connectionId,
        p_ok: outcome === 'valid',
        p_error: outcome === 'invalid' ? `HTTP ${httpStatus}` : null,
      }),
    })
  }

  await rest(deps, 'audit_events', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      tenant_id: conn.tenant_id,
      brand_id: conn.brand_id,
      actor_user_id: userId,
      actor_type: 'user',
      action: 'credential_validated',
      entity_type: 'source_connections',
      entity_id: connectionId,
      after: { outcome, http_status: httpStatus, credential_status: credentialStatus },
    }),
  })

  return {
    connection_id: connectionId,
    credential_status: credentialStatus,
    calls_today: used + 1,
    daily_limit: limit,
    outcome,
    message,
  }
}

/**
 * Conturile pe care le vede cheia clientului, pentru selectorul din pagina site-ului. Doar conexiunile de client
 * (`brand_id` NULL) ale furnizorului potrivit; rezultatul are doar ID-ul, numele și un detaliu, niciodată cheia.
 * O listare reușită confirmă cheia (`valid`); un refuz al furnizorului o marchează `invalid`.
 */
async function listAccounts(deps: HandlerDeps, userId: string, connectionId: string, kind: DiscoverKind) {
  const conn = await loadConnection(deps, connectionId)
  await assertAgencyAdmin(deps, userId, conn.tenant_id)
  if (conn.brand_id !== null || conn.provider !== DISCOVER[kind].tenantProvider) {
    throw new HttpError(422, 'Conexiunea nu e cheia clientului pentru această sursă.')
  }
  if (conn.credential_status === 'missing') throw new HttpError(409, 'Cheia clientului nu e salvată.')

  const day = utcDay(deps.now())
  const rows = await rest<Array<{ calls: number }>>(
    deps,
    `provider_api_calls?select=calls&source_connection_id=eq.${connectionId}&call_date_utc=eq.${day}&purpose=eq.discover`,
  )
  const used = rows.reduce((sum, r) => sum + r.calls, 0)
  if (used >= DISCOVER_DAILY_LIMIT) {
    return {
      connection_id: connectionId,
      kind,
      outcome: 'budget_exhausted',
      credential_status: conn.credential_status,
      accounts: [],
      truncated: false,
      message: `Limita de ${DISCOVER_DAILY_LIMIT} listări pe zi e atinsă pentru această cheie. Poți introduce contul manual.`,
    }
  }

  const token = await rest<string>(deps, 'rpc/get_source_token', {
    method: 'POST',
    body: JSON.stringify({ p_connection_id: connectionId }),
  })
  // Listarea se contorizează înainte de a fi făcută, ca testul.
  await rest(deps, 'provider_api_calls', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ tenant_id: conn.tenant_id, brand_id: null, source_connection_id: connectionId, call_date_utc: day, purpose: 'discover', calls: 1, actor_user_id: userId }),
  })

  const result = await discover(kind, token, deps.fetch, deps.now())

  let credentialStatus = conn.credential_status
  if (result.ok || result.reason === 'invalid') {
    credentialStatus = await rest<string>(deps, 'rpc/record_source_validation', {
      method: 'POST',
      body: JSON.stringify({ p_connection_id: connectionId, p_ok: result.ok, p_error: result.ok ? null : result.status ? `HTTP ${result.status}` : 'cheie invalidă' }),
    })
  }

  await rest(deps, 'audit_events', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      tenant_id: conn.tenant_id,
      brand_id: null,
      actor_user_id: userId,
      actor_type: 'user',
      action: 'accounts_listed',
      entity_type: 'source_connections',
      entity_id: connectionId,
      after: { kind, outcome: result.ok ? 'ok' : result.reason, accounts: result.ok ? result.accounts.length : 0, credential_status: credentialStatus },
    }),
  })

  return {
    connection_id: connectionId,
    kind,
    outcome: result.ok ? 'ok' : result.reason,
    credential_status: credentialStatus,
    accounts: result.ok ? result.accounts : [],
    truncated: result.ok ? result.truncated : false,
    message: result.ok ? null : result.message,
  }
}

/** Fereastra în care se caută domeniile concurenților în răspunsurile AI colectate. */
export const AI_DOMAINS_LOOKBACK_DAYS = 120
/** Plafon de rânduri citite din observații pentru o propunere. */
const AI_DOMAINS_ROW_LIMIT = 10000

/**
 * Propuneri pentru setul de competitori al unui brand (Configurare → Competitori). Nu scrie nimic în set:
 * adminul alege și confirmă, iar versiunea se creează prin `create_competitor_set_version` (E4).
 * - Răspunsurile AI: domeniile concurenților din `ai_brand_observations` (deja colectate, inclusiv arhiva dinaintea
 *   schimbării sursei, decizia CF), fără apel la furnizor. „Neconectată” doar când brandul nu are nici observații în
 *   fereastră, nici o conexiune activă pentru răspunsurile AI.
 * - Planable: profilurile urmărite drept competitori pe paginile workspace-ului brandului (cheia clientului, din Vault).
 * Fiecare sursă are starea ei: „neconectată”, eroare și listă goală sunt distincte.
 */
async function competitorSuggestions(deps: HandlerDeps, userId: string, brandId: string) {
  const brands = await rest<Array<{ id: string; tenant_id: string; domain: string | null; status: string }>>(
    deps,
    `brands?select=id,tenant_id,domain,status&id=eq.${brandId}`,
  )
  const brand = brands[0]
  if (!brand || brand.status !== 'active') throw new HttpError(404, 'Spațiu de brand inexistent sau arhivat.')
  const tenantId = brand.tenant_id
  await assertAgencyAdmin(deps, userId, tenantId, 'Spațiu de brand inexistent sau arhivat.')

  // Răspunsurile AI ---------------------------------------------------------------------------
  const now = deps.now()
  const since = utcDay(new Date(now.getTime() - AI_DOMAINS_LOOKBACK_DAYS * 86_400_000))
  const rows = await rest<Array<{ observed_domain: string; keyword_id: string }>>(
    deps,
    `ai_brand_observations?select=observed_domain,keyword_id&tenant_id=eq.${tenantId}&brand_id=eq.${brandId}` +
      `&is_own_brand=is.false&crawl_at=gte.${since}&order=crawl_at.desc&limit=${AI_DOMAINS_ROW_LIMIT}`,
  )
  let aiDomains: { outcome: 'ok' | 'not_connected'; message: string | null; since: string; domains: Array<{ domain: string; keywords: number }> }
  const domains = rankDomains(rows, brand.domain)
  if (rows.length === 0 && (await rest<Array<{ id: string }>>(
    deps,
    `source_connections?select=id&tenant_id=eq.${tenantId}&provider=eq.sevisible&status=eq.active&limit=1`,
  )).length === 0) {
    aiDomains = { outcome: 'not_connected', message: 'Brandul nu are urmărirea răspunsurilor AI conectată.', since, domains: [] }
  } else {
    aiDomains = {
      outcome: 'ok',
      message: domains.length === 0 ? 'Nu au apărut competitori în răspunsurile AI ale brandului în ultimele 120 de zile.' : null,
      since,
      domains,
    }
  }

  // Planable ----------------------------------------------------------------------------------
  type PlanableResult = {
    outcome: 'ok' | 'not_connected' | 'invalid' | 'rate_limited' | 'provider_error' | 'budget_exhausted'
    message: string | null
    competitors: Array<{ platform: string; handle: string; name: string; tracked_from: string[] }>
    pages_checked: number
    notes: string[]
  }
  const planableEmpty = (outcome: PlanableResult['outcome'], message: string): PlanableResult => ({ outcome, message, competitors: [], pages_checked: 0, notes: [] })
  let planable: PlanableResult
  const brandConn = await rest<Array<{ id: string; external_account_id: string | null }>>(
    deps,
    `source_connections?select=id,external_account_id&tenant_id=eq.${tenantId}&brand_id=eq.${brandId}&provider=eq.planable&status=eq.active&limit=1`,
  )
  const tenantConn = await rest<Array<{ id: string; credential_status: string }>>(
    deps,
    `source_connections?select=id,credential_status&tenant_id=eq.${tenantId}&brand_id=is.null&provider=eq.planable_account&status=eq.active&limit=1`,
  )
  const workspace = brandConn[0]?.external_account_id ?? null
  const keyConn = tenantConn[0]
  if (!workspace) {
    planable = planableEmpty('not_connected', 'Brandul nu are un workspace Planable ales în pagina site-ului.')
  } else if (!keyConn || keyConn.credential_status === 'missing') {
    planable = planableEmpty('not_connected', 'Clientul nu are tokenul Planable salvat.')
  } else {
    const day = utcDay(now)
    const used = (await rest<Array<{ calls: number }>>(
      deps,
      `provider_api_calls?select=calls&source_connection_id=eq.${keyConn.id}&call_date_utc=eq.${day}&purpose=eq.discover`,
    )).reduce((sum, r) => sum + r.calls, 0)
    if (used >= DISCOVER_DAILY_LIMIT) {
      planable = planableEmpty('budget_exhausted', `Limita de ${DISCOVER_DAILY_LIMIT} apeluri de listare pe zi e atinsă pentru tokenul Planable. Reîncearcă mâine sau completează manual.`)
    } else {
      const token = await rest<string>(deps, 'rpc/get_source_token', { method: 'POST', body: JSON.stringify({ p_connection_id: keyConn.id }) })
      const record = (calls: number) =>
        rest(deps, 'provider_api_calls', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ tenant_id: tenantId, brand_id: null, source_connection_id: keyConn.id, call_date_utc: day, purpose: 'discover', calls, actor_user_id: userId }),
        })
      // Primul apel se contorizează înainte de a fi făcut (ca la listare); restul, după, cu numărul real.
      await record(1)
      const result = await planableCompetitors(token, workspace, deps.fetch)
      if (result.requests > 1) await record(result.requests - 1)
      let credentialStatus = keyConn.credential_status
      if (result.ok || result.reason === 'invalid') {
        credentialStatus = await rest<string>(deps, 'rpc/record_source_validation', {
          method: 'POST',
          body: JSON.stringify({ p_connection_id: keyConn.id, p_ok: result.ok, p_error: result.ok ? null : `HTTP ${result.status}` }),
        })
      }
      planable = result.ok
        ? {
            outcome: 'ok',
            message: result.competitors.length === 0 ? 'Paginile brandului din Planable nu urmăresc niciun competitor (Analytics → Competitors).' : null,
            competitors: result.competitors,
            pages_checked: result.pages_checked,
            notes: result.notes,
          }
        : planableEmpty(result.reason, result.message)
      await rest(deps, 'audit_events', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          tenant_id: tenantId,
          brand_id: brandId,
          actor_user_id: userId,
          actor_type: 'user',
          action: 'competitors_suggested',
          entity_type: 'source_connections',
          entity_id: keyConn.id,
          after: { outcome: planable.outcome, competitors: planable.competitors.length, requests: result.requests, credential_status: credentialStatus },
        }),
      })
    }
  }

  return { brand_id: brandId, planable, ai_domains: aiDomains }
}
