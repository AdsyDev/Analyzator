// Descărcarea fișierului /robots.txt al unui domeniu. Domeniul vine din configurarea brandului, deci adresa se
// verifică înainte de fiecare cerere: doar https pe portul implicit, doar nume de domeniu publice, redirecționări
// urmate manual (cel mult 5), cel mult 500 KiB citiți și un timp limită.

import { lookup as dnsLookup } from 'node:dns/promises'
import type { FetchLike } from '../shared/http-budget.ts'

export const ROBOTS_MAX_BYTES = 500 * 1024
export const ROBOTS_MAX_REDIRECTS = 5
export const ROBOTS_TIMEOUT_MS = 15_000
const USER_AGENT = 'robots-txt-check/1.0'

export type RobotsFile =
  | { status: 200; url: string; text: string; truncated: boolean }
  /** Site-ul nu are robots.txt. */
  | { status: 404 | 410; url: string }

export type RobotsFetchCode = 'domain_invalid' | 'host_not_public' | 'redirect_invalid' | 'too_many_redirects' | 'http_error' | 'not_text' | 'unreachable'

/** Fișierul nu a putut fi citit. Nu e același lucru cu „site-ul nu are robots.txt” (regula 8). */
export class RobotsFetchError extends Error {
  readonly code: RobotsFetchCode
  readonly httpStatus: number | null
  constructor(code: RobotsFetchCode, message: string, httpStatus: number | null = null) {
    super(message)
    this.name = 'RobotsFetchError'
    this.code = code
    this.httpStatus = httpStatus
  }
}

export type Lookup = (host: string) => Promise<string[]>
export type FetchDeps = { fetch?: FetchLike; lookup?: Lookup; timeoutMs?: number }

const HOST = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/
const INTERNAL_TLDS = new Set(['local', 'localhost', 'internal', 'intranet', 'lan', 'home', 'corp', 'invalid'])

/** Numele de domeniu din configurarea brandului, verificat. `null` = nu e un domeniu public. */
export function publicHost(domain: string): string | null {
  const host = domain.trim().toLowerCase().replace(/\.$/, '')
  if (!HOST.test(host)) return null
  return INTERNAL_TLDS.has(host.slice(host.lastIndexOf('.') + 1)) ? null : host
}

/** Adresă care nu e pe internetul public: buclă locală, rețele private, link-local, CGNAT, multicast, rezervate. */
export function isPrivateAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)
  const v4 = mapped ? mapped[1]! : address
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) {
    const [a, b] = v4.split('.').map(Number) as [number, number]
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19))
  }
  const v6 = address.toLowerCase()
  if (!v6.includes(':')) return true
  return v6 === '::' || v6 === '::1' || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith('ff') || v6.startsWith('::ffff:')
}

const defaultLookup: Lookup = async (host) => (await dnsLookup(host, { all: true })).map((a) => a.address)

async function assertPublic(host: string, lookup: Lookup): Promise<void> {
  let addresses: string[]
  try {
    addresses = await lookup(host)
  } catch {
    throw new RobotsFetchError('unreachable', `Domeniul ${host} nu a putut fi rezolvat.`)
  }
  if (addresses.length === 0) throw new RobotsFetchError('unreachable', `Domeniul ${host} nu a putut fi rezolvat.`)
  if (addresses.some(isPrivateAddress)) throw new RobotsFetchError('host_not_public', `Domeniul ${host} nu duce la o adresă publică.`)
}

/** Corpul răspunsului, cel mult `ROBOTS_MAX_BYTES` (restul nu se citește: și crawlerele îl ignoră). */
async function readCapped(res: Response): Promise<{ text: string; truncated: boolean }> {
  const reader = res.body?.getReader()
  if (!reader) return { text: '', truncated: false }
  const chunks: Uint8Array[] = []
  let size = 0
  let truncated = false
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (size + value.byteLength > ROBOTS_MAX_BYTES) {
      chunks.push(value.subarray(0, ROBOTS_MAX_BYTES - size))
      truncated = true
      await reader.cancel().catch(() => undefined)
      break
    }
    chunks.push(value)
    size += value.byteLength
  }
  return { text: new TextDecoder('utf-8').decode(Buffer.concat(chunks)), truncated }
}

/**
 * Citește `https://<domeniu>/robots.txt`. 200 = fișierul; 404 și 410 = site-ul nu are fișier. Orice altceva (alt răspuns,
 * pagină HTML în loc de text, domeniu de neatins) e `RobotsFetchError`: nu știm ce spune fișierul.
 */
export async function fetchRobots(domain: string, deps: FetchDeps = {}): Promise<RobotsFile> {
  const doFetch = deps.fetch ?? globalThis.fetch
  const lookup = deps.lookup ?? defaultLookup
  const host = publicHost(domain)
  if (!host) throw new RobotsFetchError('domain_invalid', 'Domeniul brandului nu e un nume de domeniu public valid.')

  let url = new URL(`https://${host}/robots.txt`)
  for (let hop = 0; ; hop++) {
    await assertPublic(url.hostname, lookup)
    let res: Response
    try {
      res = await doFetch(url.href, { method: 'GET', redirect: 'manual', headers: { 'User-Agent': USER_AGENT, Accept: 'text/plain, */*;q=0.1' }, signal: AbortSignal.timeout(deps.timeoutMs ?? ROBOTS_TIMEOUT_MS) })
    } catch {
      throw new RobotsFetchError('unreachable', `${url.hostname} nu a răspuns la cererea pentru robots.txt.`)
    }
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      await res.body?.cancel().catch(() => undefined)
      if (hop >= ROBOTS_MAX_REDIRECTS) throw new RobotsFetchError('too_many_redirects', `Prea multe redirecționări la citirea robots.txt (peste ${ROBOTS_MAX_REDIRECTS}).`)
      const location = res.headers.get('location')
      let next: URL | null = null
      try {
        next = location ? new URL(location, url) : null
      } catch {
        next = null
      }
      if (!next || next.protocol !== 'https:' || next.port !== '' || next.username !== '' || next.password !== '' || publicHost(next.hostname) === null) {
        throw new RobotsFetchError('redirect_invalid', 'Redirecționarea fișierului robots.txt duce la o adresă care nu poate fi urmată.')
      }
      url = next
      continue
    }
    if (res.status === 404 || res.status === 410) {
      await res.body?.cancel().catch(() => undefined)
      return { status: res.status, url: url.href }
    }
    if (res.status !== 200) {
      await res.body?.cancel().catch(() => undefined)
      throw new RobotsFetchError('http_error', `Cererea pentru robots.txt a primit răspunsul HTTP ${res.status}.`, res.status)
    }
    let body: { text: string; truncated: boolean }
    try {
      body = await readCapped(res)
    } catch {
      throw new RobotsFetchError('unreachable', `Răspunsul de la ${url.hostname} s-a întrerupt.`)
    }
    // O pagină HTML cu 200 (pagină de eroare, verificare anti-robot) nu e un robots.txt: nu se interpretează ca „fără reguli”.
    if (/^\s*<(!doctype|html|head|body)\b/i.test(body.text.slice(0, 1024))) {
      throw new RobotsFetchError('not_text', 'În locul fișierului robots.txt site-ul a răspuns cu o pagină HTML.', 200)
    }
    return { status: 200, url: url.href, text: body.text, truncated: body.truncated }
  }
}
