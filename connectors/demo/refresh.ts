// Contul demonstrativ (decizia CA): clientul „Demo” cu brandul aspirina.ro și date fictive la toate capitolele.
// Datele le scrie baza (`public.demo_generate`); aici e doar mersul: pregătirea contului, apoi intervalul de scris,
// în ferestre scurte, de la vechi spre nou. Doar worker (service role). Nu atinge niciun client real: funcțiile SQL
// scriu numai într-un client marcat `is_demo`.

import { previousCalendarDayInBucharest } from '../shared/dates.ts'
import { DbError, type Db } from '../shared/supabase-rest.ts'

/** Câte zile de istoric se scriu la prima rulare: destul pentru comparația cu aceeași perioadă de anul trecut. */
export const DEMO_HISTORY_DAYS = 460
/** Câte zile scrie un apel. Ferestre scurte: fiecare apel trebuie să încapă în limita de timp a bazei de date. */
export const DEMO_CHUNK_DAYS = 5
/** Zilele recente rescrise la fiecare rulare (mențiunile verificate, postările încă tinere). */
export const DEMO_OVERLAP_DAYS = 3
/** Limita unui apel în SQL (`demo_generate` refuză mai mult). */
const MAX_CHUNK_DAYS = 62

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export type DemoSetup =
  | { status: 'archived' }
  | { status: 'ok'; created: boolean; tenant_id: string; brand_id: string; admins: number; data_from: string | null; data_through: string | null }

export type DemoRefreshReport = {
  status: 'ok' | 'archived'
  created: boolean
  /** Fără un membru de agenție în clientul demo nu se pot scrie analizele, verificările de sentiment și bugetul. */
  has_author: boolean
  admins: number
  from: string | null
  to: string | null
  calls: number
  rows: Record<string, number>
}

export type DemoDeps = {
  db: Db
  now?: () => Date
  historyDays?: number
  chunkDays?: number
  overlapDays?: number
}

const addDays = (isoDay: string, days: number) => {
  const [y, m, d] = isoDay.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const dayOrNull = (value: unknown): string | null | undefined => (value === null ? null : typeof value === 'string' && ISO_DAY.test(value) ? value : undefined)

/** Răspunsul lui `demo_setup`. Orice abatere de la formă oprește rularea: nu se ghicește starea contului. */
export function parseDemoSetup(value: unknown): DemoSetup {
  if (!isObject(value)) throw new Error('demo_setup: răspuns neașteptat')
  if (value.status === 'archived') return { status: 'archived' }
  const from = dayOrNull(value.data_from)
  const through = dayOrNull(value.data_through)
  if (value.status !== 'ok' || typeof value.created !== 'boolean' || typeof value.tenant_id !== 'string' || !UUID.test(value.tenant_id)
      || typeof value.brand_id !== 'string' || !UUID.test(value.brand_id) || typeof value.admins !== 'number' || !Number.isInteger(value.admins) || value.admins < 0
      || from === undefined || through === undefined) {
    throw new Error('demo_setup: răspuns neașteptat')
  }
  return { status: 'ok', created: value.created, tenant_id: value.tenant_id, brand_id: value.brand_id, admins: value.admins, data_from: from, data_through: through }
}

type Generated = { has_author: boolean; rows: Record<string, number> }

function parseGenerated(value: unknown, tenantId: string, brandId: string, from: string, to: string): Generated {
  if (!isObject(value) || value.status !== 'ok' || !isObject(value.rows) || typeof value.has_author !== 'boolean') throw new Error('demo_generate: răspuns neașteptat')
  // Regula 3: răspunsul trebuie să fie despre clientul și brandul pregătite de demo_setup, pe intervalul cerut.
  if (value.tenant_id !== tenantId || value.brand_id !== brandId) throw new Error('demo_generate: răspuns pentru alt client sau alt brand')
  if (value.from !== from || value.to !== to) throw new Error('demo_generate: răspuns pentru alt interval')
  const rows: Record<string, number> = {}
  for (const [key, n] of Object.entries(value.rows)) {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) throw new Error('demo_generate: număr de rânduri neașteptat')
    rows[key] = n
  }
  return { has_author: value.has_author, rows }
}

/** Limita de timp a bazei (57014) sau a porții dinaintea ei: fereastra se scurtează și apelul se repetă. */
const timedOut = (err: unknown) => err instanceof DbError && (err.status === 504 || /\b57014\b|statement timeout/i.test(err.message))

/**
 * Pregătește contul demo și scrie datele care lipsesc până ieri (Europe/Bucharest). Prima rulare scrie tot istoricul;
 * următoarele, zilele noi și ultimele câteva zile. Se poate relua oricând: scrierea e upsert, iar reluarea pornește
 * de la ultima zi scrisă.
 */
export async function refreshDemo(deps: DemoDeps): Promise<DemoRefreshReport> {
  const { db } = deps
  const now = deps.now ?? (() => new Date())
  const historyDays = deps.historyDays ?? DEMO_HISTORY_DAYS
  const overlapDays = deps.overlapDays ?? DEMO_OVERLAP_DAYS
  let chunkDays = deps.chunkDays ?? DEMO_CHUNK_DAYS
  for (const [name, n, max] of [['historyDays', historyDays, 800], ['overlapDays', overlapDays, 30], ['chunkDays', chunkDays, MAX_CHUNK_DAYS]] as const) {
    if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`${name} invalid: ${n}`)
  }

  const setup = parseDemoSetup(await db.rpc<unknown>('demo_setup', {}))
  const report: DemoRefreshReport = { status: setup.status, created: false, has_author: false, admins: 0, from: null, to: null, calls: 0, rows: {} }
  if (setup.status === 'archived') return report
  report.created = setup.created
  report.admins = setup.admins

  const yesterday = previousCalendarDayInBucharest(now())
  const through = setup.data_through !== null && setup.data_through < yesterday ? setup.data_through : yesterday
  let start = setup.data_through === null ? addDays(yesterday, -(historyDays - 1)) : addDays(through, -overlapDays)
  report.from = start
  report.to = yesterday

  while (start <= yesterday) {
    const candidate = addDays(start, chunkDays - 1)
    const end = candidate < yesterday ? candidate : yesterday
    let generated: Generated
    try {
      generated = parseGenerated(await db.rpc<unknown>('demo_generate', { p_from: start, p_to: end }), setup.tenant_id, setup.brand_id, start, end)
    } catch (err) {
      if (!timedOut(err) || chunkDays === 1) throw err
      chunkDays = Math.max(1, Math.floor(chunkDays / 2))
      continue
    }
    report.calls += 1
    report.has_author = generated.has_author
    for (const [key, n] of Object.entries(generated.rows)) report.rows[key] = (report.rows[key] ?? 0) + n
    start = addDays(end, 1)
  }
  return report
}
