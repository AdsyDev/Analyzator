// Apelurile către GitHub Actions ale programatorului: pornirea unui workflow și citirea rulărilor lui recente.
// Tokenul vine doar din secretul Worker-ului și nu apare în niciun mesaj de eroare sau de jurnal.

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export type GithubDeps = {
  fetch: FetchLike
  sleep: (ms: number) => Promise<void>
  token: string
  /** `proprietar/repo`. */
  repo: string
  ref: string
}

export type DispatchResult = { ok: true; attempts: number } | { ok: false; attempts: number; status: number | null; reason: string }

const API = 'https://api.github.com'
/** Pauzele dintre încercări; după ultima, pornirea e socotită eșuată. */
export const RETRY_DELAYS_MS = [1_000, 5_000]

const headers = (token: string): Record<string, string> => ({
  authorization: `Bearer ${token}`,
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  'user-agent': 'analyzator-scheduler',
  'content-type': 'application/json',
})

const REASON: Record<number, string> = {
  401: 'tokenul GitHub e refuzat (expirat sau șters)',
  403: 'tokenul GitHub nu are permisiunea Actions: Read and write pe repo',
  404: 'workflow-ul sau repo-ul nu e vizibil tokenului',
  422: 'GitHub a respins cererea (ramură sau parametru necunoscut workflow-ului)',
}
const reasonFor = (status: number) => REASON[status] ?? `GitHub a răspuns ${status}`
const retryable = (status: number) => status === 429 || status >= 500

/**
 * Pornește un workflow prin `workflow_dispatch`, cu `scheduled = true`, ca workflow-ul să respecte comutatorul
 * `CONNECTOR_*_ENABLED`. Reîncearcă la erori de rețea, 429 și 5xx; un 4xx e definitiv.
 */
export async function dispatchWorkflow(deps: GithubDeps, workflow: string): Promise<DispatchResult> {
  const url = `${API}/repos/${deps.repo}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`
  const body = JSON.stringify({ ref: deps.ref, inputs: { scheduled: 'true' } })
  let last: { status: number | null; reason: string } = { status: null, reason: 'nicio încercare' }
  const max = RETRY_DELAYS_MS.length + 1
  for (let attempt = 1; attempt <= max; attempt++) {
    try {
      const res = await deps.fetch(url, { method: 'POST', headers: headers(deps.token), body })
      if (res.status === 204) return { ok: true, attempts: attempt }
      last = { status: res.status, reason: reasonFor(res.status) }
      if (!retryable(res.status)) return { ok: false, attempts: attempt, ...last }
    } catch {
      last = { status: null, reason: 'GitHub nu a putut fi contactat' }
    }
    const delay = RETRY_DELAYS_MS[attempt - 1]
    if (delay !== undefined) await deps.sleep(delay)
  }
  return { ok: false, attempts: max, ...last }
}

/** `true` dacă workflow-ul are o rulare pornită prin `workflow_dispatch` de la `since` încoace; `null` dacă nu s-a putut citi. */
export async function hasRunSince(deps: GithubDeps, workflow: string, since: Date): Promise<boolean | null> {
  const url = `${API}/repos/${deps.repo}/actions/workflows/${encodeURIComponent(workflow)}/runs?event=workflow_dispatch&per_page=10`
  try {
    const res = await deps.fetch(url, { method: 'GET', headers: headers(deps.token) })
    if (res.status !== 200) return null
    const data = (await res.json()) as { workflow_runs?: unknown }
    if (!Array.isArray(data.workflow_runs)) return null
    return data.workflow_runs.some((r: unknown) => {
      const created = typeof r === 'object' && r !== null ? (r as Record<string, unknown>).created_at : null
      const at = typeof created === 'string' ? Date.parse(created) : NaN
      return Number.isFinite(at) && at >= since.getTime()
    })
  } catch {
    return null
  }
}

/** Verifică tokenul cu o citire ieftină. `null` = valid; altfel motivul. */
export async function tokenProblem(deps: GithubDeps): Promise<string | null> {
  try {
    const res = await deps.fetch(`${API}/repos/${deps.repo}/actions/workflows?per_page=1`, { method: 'GET', headers: headers(deps.token) })
    if (res.status === 200) return null
    return retryable(res.status) ? null : reasonFor(res.status)
  } catch {
    return null
  }
}
