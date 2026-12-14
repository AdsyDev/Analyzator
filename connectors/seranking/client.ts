// Client SE Ranking (Project API și, cu altă adresă de bază, SE Visible): `Authorization: Token <cheie>`, doar GET, cel mult 4 cereri pe secundă (limita
// documentată e 5), retry la 429/5xx cu jitter (Retry-After are prioritate), fără retry pe 400/403/404. Cheia nu se loghează.

import { createHash } from 'node:crypto'
import { CallBudget, fetchWithRetry, type FetchLike, type HttpFailure, type Sleep } from '../shared/http-budget.ts'
import { SERANKING_BASE_URL, SERANKING_MAX_RETRY_WAIT_MS, SERANKING_MIN_INTERVAL_MS, SERANKING_RETRY_DELAYS_MS } from './config.ts'

/** O listă repetă cheia, câte o dată pentru fiecare valoare (`model_types=a&model_types=b`), cum cere SE Visible. */
export type Params = Record<string, string | number | readonly (string | number)[] | undefined>
export type GetResult = { ok: true; payload: unknown; payloadHash: string; status: number } | ({ ok: false } & HttpFailure)

export type SerankingClientOptions = {
  token: string
  budget: CallBudget
  fetch?: FetchLike
  sleep?: Sleep
  now?: () => number
  /** Pentru jitter; implicit Math.random. */
  random?: () => number
  baseUrl?: string
}

export class SerankingClient {
  readonly budget: CallBudget
  readonly #token: string
  readonly #fetch: FetchLike
  readonly #sleep: Sleep
  readonly #now: () => number
  readonly #random: () => number
  readonly #baseUrl: string
  #lastRequestAt = Number.NEGATIVE_INFINITY

  constructor(options: SerankingClientOptions) {
    if (!options.token) throw new Error('Cheie SE Ranking lipsă.')
    this.#token = options.token
    this.budget = options.budget
    this.#fetch = options.fetch ?? globalThis.fetch
    this.#sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
    this.#now = options.now ?? Date.now
    this.#random = options.random ?? Math.random
    this.#baseUrl = (options.baseUrl ?? SERANKING_BASE_URL).replace(/\/+$/, '')
  }

  url(path: string, params: Params = {}): string {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (Array.isArray(value)) for (const v of value) search.append(key, String(v))
      else if (value !== undefined && value !== '') search.set(key, String(value))
    }
    const qs = search.toString()
    return `${this.#baseUrl}${path}${qs ? `?${qs}` : ''}`
  }

  async get(path: string, params: Params = {}): Promise<GetResult> {
    const wait = this.#lastRequestAt + SERANKING_MIN_INTERVAL_MS - this.#now()
    if (wait > 0) await this.#sleep(wait)
    this.#lastRequestAt = this.#now()
    const result = await fetchWithRetry(
      this.url(path, params),
      { method: 'GET', headers: { Authorization: `Token ${this.#token}`, Accept: 'application/json' } },
      {
        budget: this.budget,
        fetch: this.#fetch,
        sleep: this.#sleep,
        now: this.#now,
        delaysMs: SERANKING_RETRY_DELAYS_MS,
        maxDelayMs: SERANKING_MAX_RETRY_WAIT_MS,
        jitter: (ms) => ms * (0.8 + 0.4 * this.#random()),
      },
    )
    if (!result.ok) return result
    let payload: unknown
    try {
      payload = result.body === '' ? null : JSON.parse(result.body)
    } catch {
      return { ok: false, kind: 'unexpected_status', status: result.status, attempts: result.attempts, message: 'Răspuns non-JSON.' }
    }
    return { ok: true, payload, payloadHash: createHash('sha256').update(result.body).digest('hex'), status: result.status }
  }
}
