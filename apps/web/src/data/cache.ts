import type { DataProviders } from '../contracts'

/**
 * Păstrarea rezultatelor în memoria paginii (decizia BN). Datele se schimbă când se termină o colectare sau când cineva
 * scrie ceva din aplicație, nu la fiecare deschidere de pagină; aceeași cerere (același site, aceeași perioadă, aceleași
 * filtre) făcută a doua oară primește răspunsul deja venit.
 *
 * Reguli:
 * - un răspuns de cel mult `FRESH_MS` se dă direct, fără cerere;
 * - unul mai vechi, dar de cel mult `MAX_AGE_MS`, se dă pe loc și se cere din nou în fundal; dacă noul răspuns diferă,
 *   paginile deschise îl primesc;
 * - unul și mai vechi se aruncă: pagina trece prin „se încarcă”;
 * - erorile și „fără sursă” nu se păstrează niciodată (regula 8: eroarea e o stare, nu o valoare de reafișat);
 * - orice scriere prin furnizori golește tot ce s-a păstrat;
 * - nimic nu se scrie în `localStorage`, `sessionStorage` sau IndexedDB: memoria dispare la reîncărcarea paginii, iar
 *   `CachedDataProviders` o înlocuiește la schimbarea utilizatorului (regula 3).
 */
export const FRESH_MS = 5 * 60_000
export const MAX_AGE_MS = 60 * 60_000
export const MAX_ENTRIES = 300

type Namespace = Exclude<keyof DataProviders, 'kind'>
type Methods = { readonly [K in Namespace]?: { readonly [M in keyof DataProviders[K]]?: true } }

/** Citirile paginilor de analiză: se păstrează. */
export const CACHED_READS = {
  metrics: { definitions: true, registry: true, metrics: true, trends: true, evidence: true, changeDriver: true },
  insights: { list: true, summary: true, actionBoard: true, annotations: true },
  mentions: { list: true, sentiment: true, overview: true, sources: true, sourceTypes: true, reviewSummary: true },
  brands: { list: true, competitorSet: true, portfolioStatus: true },
  ai: { groups: true, engines: true, trends: true, topicMatrix: true, citedSources: true, answers: true, answer: true },
  search: { keywords: true, landingPages: true, contentGaps: true, queries: true, rankDistribution: true, shareOfSearch: true, brandSplit: true, indexStatus: true, aiCrawlerAccess: true },
  traffic: { channels: true, aiReferrals: true, aiReferralWeeks: true, devices: true, clarityDevices: true, uxTrend: true, uxPages: true, trackingQuality: true },
  paid: { summary: true, budget: true, series: true, rows: true, breakdown: true },
  social: { summary: true, posts: true, groups: true, calendar: true, competitors: true, followers: true, timing: true },
  competition: { matrix: true, channels: true, gaps: true, ads: true },
  disease: { report: true },
} as const satisfies Methods

/**
 * Citiri care nu se păstrează și nu golesc nimic: ecranele de administrare și de stare a colectării (unde contează
 * clipa de față), listele de lucru ale echipei și apelurile către funcțiile server.
 */
export const LIVE_READS = {
  mentions: { pvLog: true, pvPreview: true },
  sources: { statuses: true, freshness: true, dataStatus: true, setupGaps: true, connections: true, syncRuns: true, listAccounts: true, inspectAirbyte: true, tenantConnections: true, startOAuth: true },
  ai: { domainTypes: true },
  assistant: { settings: true, serverStatus: true, ask: true, documents: true },
  users: { people: true },
  config: { brandTerms: true, competitorVersions: true, competitorSuggestions: true, aliases: true },
  clients: { list: true },
} as const satisfies Methods

interface Entry {
  key: string
  promise: Promise<unknown>
  settled: boolean
  value: unknown
  at: number
  revalidating: boolean
}

interface Store {
  entries: Map<string, Entry>
  listeners: Map<string, Set<(value: unknown) => void>>
  now: () => number
}

/** Promisiunea dată unui apelant → intrarea ei. Așa află `useAsync` dacă răspunsul e deja venit, fără să cunoască cheia. */
const byPromise = new WeakMap<Promise<unknown>, { store: Store; entry: Entry }>()

let forcing = false

/** Rulează `fn` cerând răspunsuri noi: citirile făcute direct în `fn` ocolesc ce s-a păstrat („Reîncearcă”, `reload`). */
export function forcingRefresh<T>(fn: () => T): T {
  const before = forcing
  forcing = true
  try {
    return fn()
  } finally {
    forcing = before
  }
}

/** Răspunsul deja venit al unei promisiuni date de furnizorii cu memorie; `null` pentru orice altă promisiune. */
export function cachedValue<T>(promise: Promise<T>): { value: T } | null {
  const hit = byPromise.get(promise)
  return hit && hit.entry.settled ? { value: hit.entry.value as T } : null
}

/** Anunță când aceeași cerere primește în fundal un răspuns diferit. Întoarce dezabonarea. */
export function watchCached<T>(promise: Promise<T>, onChange: (value: T) => void): () => void {
  const hit = byPromise.get(promise)
  if (!hit) return () => {}
  const { store, entry } = hit
  const listener = onChange as (value: unknown) => void
  let set = store.listeners.get(entry.key)
  if (!set) store.listeners.set(entry.key, (set = new Set()))
  set.add(listener)
  return () => {
    const current = store.listeners.get(entry.key)
    if (!current) return
    current.delete(listener)
    if (current.size === 0) store.listeners.delete(entry.key)
  }
}

/** Un răspuns cu date: nici eroarea, nici „fără sursă”, nici valorile goale. Doar acestea se păstrează. */
export function hasData(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false
  return !('kind' in value) || (value as { kind: unknown }).kind === 'ready'
}

const sorted = (_key: string, value: unknown): unknown =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    : value

/** Cheia cererii: metoda și argumentele ei, cu câmpurile în ordine fixă. `null` = argumente care nu pot fi cheie. */
function requestKey(name: string, args: readonly unknown[]): string | null {
  try {
    return `${name}:${JSON.stringify(args, sorted)}`
  } catch {
    return null
  }
}

function same(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

function call(fetch: () => Promise<unknown>): Promise<unknown> {
  try {
    return Promise.resolve(fetch())
  } catch (e) {
    return Promise.reject(e)
  }
}

function put(store: Store, entry: Entry): void {
  store.entries.delete(entry.key)
  store.entries.set(entry.key, entry)
  byPromise.set(entry.promise, { store, entry })
  while (store.entries.size > MAX_ENTRIES) {
    const oldest = store.entries.keys().next()
    if (oldest.done) break
    store.entries.delete(oldest.value)
  }
}

function start(store: Store, key: string, fetch: () => Promise<unknown>): Promise<unknown> {
  const promise = call(fetch)
  const entry: Entry = { key, promise, settled: false, value: undefined, at: store.now(), revalidating: false }
  put(store, entry)
  promise.then(
    (value) => {
      // O scriere sau o cerere mai nouă a scos intrarea între timp: răspunsul ajunge la apelant, dar nu se păstrează.
      if (store.entries.get(key) !== entry) return
      if (!hasData(value)) {
        store.entries.delete(key)
        return
      }
      entry.settled = true
      entry.value = value
      entry.at = store.now()
    },
    () => {
      if (store.entries.get(key) === entry) store.entries.delete(key)
    },
  )
  return promise
}

function revalidate(store: Store, entry: Entry, fetch: () => Promise<unknown>): void {
  if (entry.revalidating) return
  entry.revalidating = true
  call(fetch).then(
    (value) => {
      entry.revalidating = false
      if (store.entries.get(entry.key) !== entry) return
      if (!hasData(value)) {
        // Cererea din fundal nu a adus date: ce e pe ecran rămâne, dar următoarea deschidere cere din nou și arată starea reală.
        store.entries.delete(entry.key)
        return
      }
      const changed = !same(value, entry.value)
      put(store, { key: entry.key, promise: Promise.resolve(value), settled: true, value, at: store.now(), revalidating: false })
      if (changed) for (const listener of [...(store.listeners.get(entry.key) ?? [])]) listener(value)
    },
    () => {
      entry.revalidating = false
      if (store.entries.get(entry.key) === entry) store.entries.delete(entry.key)
    },
  )
}

function read(store: Store, key: string, fetch: () => Promise<unknown>): Promise<unknown> {
  const entry = forcing ? undefined : store.entries.get(key)
  if (entry) {
    // O cerere în curs se împarte între toți cei care o fac în același timp.
    if (!entry.settled) return entry.promise
    const age = store.now() - entry.at
    if (age <= MAX_AGE_MS) {
      if (age > FRESH_MS) revalidate(store, entry, fetch)
      return entry.promise
    }
  }
  store.entries.delete(key)
  return start(store, key, fetch)
}

/** O citire în curs își găsește intrarea scoasă și nu se mai păstrează (vezi `start`). */
function invalidate(store: Store): void {
  store.entries.clear()
}

function write(store: Store, run: () => unknown): unknown {
  // Golim și la pornire, și la sfârșit: o citire pornită în timpul scrierii nu rămâne păstrată cu starea dinainte.
  invalidate(store)
  const result = run()
  Promise.resolve(result).then(
    () => invalidate(store),
    () => invalidate(store),
  )
  return result
}

/**
 * Aceiași furnizori, cu memorie. Fiecare apel al acestei funcții are memoria lui: una nouă înseamnă că nimic din ce a
 * văzut utilizatorul precedent nu mai poate fi dat.
 *
 * O metodă care nu e nici în `CACHED_READS`, nici în `LIVE_READS` e tratată ca scriere. O metodă nouă, uitată din liste,
 * golește deci memoria degeaba, dar nu poate afișa date vechi.
 */
export function withCache(base: DataProviders, now: () => number = Date.now): DataProviders {
  const store: Store = { entries: new Map(), listeners: new Map(), now }

  const wrapNamespace = (ns: string, target: object): object => {
    const cached = new Set<PropertyKey>(Object.keys((CACHED_READS as Record<string, object>)[ns] ?? {}))
    const live = new Set<PropertyKey>(Object.keys((LIVE_READS as Record<string, object>)[ns] ?? {}))
    const wrappers = new Map<PropertyKey, (...args: unknown[]) => unknown>()
    // Ținta proxy-ului e un obiect gol: un furnizor înghețat (`Object.freeze`) nu poate fi învelit direct.
    return new Proxy({}, {
      has: (_empty, prop) => Reflect.has(target, prop),
      get(_empty, prop) {
        // Funcția de bază se citește la fiecare apel, nu la creare: o metodă înlocuită ulterior rămâne cea chemată.
        if (typeof Reflect.get(target, prop) !== 'function') return Reflect.get(target, prop)
        let wrapper = wrappers.get(prop)
        if (!wrapper) {
          wrapper = (...args: unknown[]) => {
            const fn = Reflect.get(target, prop) as (...a: unknown[]) => Promise<unknown>
            const run = () => fn.apply(target, args)
            if (live.has(prop)) return run()
            if (!cached.has(prop)) return write(store, run)
            const key = requestKey(`${ns}.${String(prop)}`, args)
            return key === null ? run() : read(store, key, run)
          }
          wrappers.set(prop, wrapper)
        }
        return wrapper
      },
    })
  }

  const out: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(base)) out[name] = value !== null && typeof value === 'object' ? wrapNamespace(name, value) : value
  return out as unknown as DataProviders
}
