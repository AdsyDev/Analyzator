import { DATA_CHANNEL_KEYS, DATA_CHANNEL_STATES, type DataChannel, type DataChannelKey, type DataIssue, type DataStatus } from '../../contracts'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isDate = (v: unknown): v is string => typeof v === 'string' && ISO_DATE.test(v)
const isDateOrNull = (v: unknown): v is string | null => v === null || isDate(v)
const isInstantOrNull = (v: unknown): v is string | null => v === null || (typeof v === 'string' && !Number.isNaN(Date.parse(v)))
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const isCountOrNull = (v: unknown): v is number | null => v === null || isCount(v)
const isShare = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
const isTextOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string'
const isKey = (v: unknown): v is DataChannelKey => (DATA_CHANNEL_KEYS as readonly unknown[]).includes(v)

function channel(c: unknown): DataChannel | null {
  if (!isRecord(c) || !isKey(c.key) || typeof c.source !== 'string') return null
  if (!(DATA_CHANNEL_STATES as readonly unknown[]).includes(c.state)) return null
  if (!isTextOrNull(c.reason) || !isDateOrNull(c.data_as_of) || !isCountOrNull(c.grace_days)) return null
  if (!(c.coverage_unit === null || c.coverage_unit === 'day' || c.coverage_unit === 'week')) return null
  // Acoperirea vine întreagă sau deloc: fără unitate nu există numere, iar cu unitate nu lipsește niciunul (regula 8).
  if (c.coverage_unit === null ? !(c.covered === null && c.expected === null && c.coverage === null) : !(isCount(c.covered) && isCount(c.expected) && c.expected > 0 && c.covered <= c.expected && isShare(c.coverage))) return null
  if (c.state === 'not_connected' && c.coverage_unit !== null) return null
  if (!isInstantOrNull(c.last_import_at) || !isInstantOrNull(c.last_run_at)) return null
  if (!(c.last_import_method === null || c.last_import_method === 'api' || c.last_import_method === 'csv')) return null
  if (!(c.last_run_status === null || c.last_run_status === 'succeeded' || c.last_run_status === 'partial' || c.last_run_status === 'failed')) return null
  if (!Array.isArray(c.last_run_errors) || !isCount(c.consecutive_failures)) return null
  const errors: DataChannel['last_run_errors'] = []
  for (const e of c.last_run_errors as unknown[]) {
    if (!isRecord(e) || typeof e.code !== 'string' || !isTextOrNull(e.dimension ?? null)) return null
    errors.push({ code: e.code, dimension: (e.dimension as string | null | undefined) ?? null })
  }
  return {
    key: c.key,
    source: c.source,
    state: c.state as DataChannel['state'],
    reason: c.reason,
    data_as_of: c.data_as_of,
    grace_days: c.grace_days,
    coverage_unit: c.coverage_unit,
    covered: c.covered as number | null,
    expected: c.expected as number | null,
    coverage: c.coverage as number | null,
    last_import_at: c.last_import_at,
    last_import_method: c.last_import_method,
    last_run_at: c.last_run_at,
    last_run_status: c.last_run_status,
    last_run_errors: errors,
    last_run_coverage: c.last_run_coverage ?? null,
    consecutive_failures: c.consecutive_failures,
  }
}

function issue(i: unknown): DataIssue | null {
  if (!isRecord(i)) return null
  if (i.code === 'not_connected') {
    if (!Array.isArray(i.items) || i.items.length === 0) return null
    const items: Array<{ key: DataChannelKey; reason: string | null }> = []
    for (const x of i.items as unknown[]) {
      if (!isRecord(x) || !isKey(x.key) || !isTextOrNull(x.reason)) return null
      items.push({ key: x.key, reason: x.reason })
    }
    return { code: 'not_connected', items }
  }
  if (!isKey(i.key)) return null
  switch (i.code) {
    case 'failing':
      if (!(i.cause === 'credential_invalid' || i.cause === 'runs_failed') || !isCount(i.failures) || !isDateOrNull(i.data_as_of)) return null
      return { code: 'failing', key: i.key, cause: i.cause, failures: i.failures, data_as_of: i.data_as_of }
    case 'delayed':
      if (!isDateOrNull(i.data_as_of) || !isCountOrNull(i.grace_days) || !isInstantOrNull(i.last_import_at)) return null
      return { code: 'delayed', key: i.key, data_as_of: i.data_as_of, grace_days: i.grace_days, last_import_at: i.last_import_at }
    case 'last_run_failed':
    case 'last_run_partial':
      if (!isDateOrNull(i.data_as_of)) return null
      return { code: i.code, key: i.key, data_as_of: i.data_as_of }
    case 'no_data':
      return { code: 'no_data', key: i.key }
    case 'ai_engines_missing':
      if (i.key !== 'ai' || !Array.isArray(i.engines) || i.engines.length === 0 || !i.engines.every((e) => typeof e === 'string')) return null
      return { code: 'ai_engines_missing', key: 'ai', engines: i.engines as string[] }
    default:
      return null
  }
}

/** Validează răspunsul `brand_data_status`; orice abatere de la contract e eroare, nu lipsă și nu zero. */
export function parseDataStatus(d: unknown): DataStatus | null {
  if (!isRecord(d) || !isDate(d.as_of)) return null
  const w = d.window
  if (!isRecord(w) || !isDate(w.from) || !isDate(w.to) || !isCount(w.days) || w.days === 0) return null
  const s = d.summary
  if (!isRecord(s) || !isCount(s.tracked) || !isCount(s.current) || s.current > s.tracked) return null
  if (!(s.coverage_mean === null || isShare(s.coverage_mean)) || !isInstantOrNull(s.last_import_at)) return null
  if (!isCount(s.definitions_total) || !isCount(s.definitions_draft) || s.definitions_draft > s.definitions_total) return null
  if (!Array.isArray(d.channels) || !Array.isArray(d.issues)) return null
  const channels: DataChannel[] = []
  for (const c of d.channels as unknown[]) {
    const parsed = channel(c)
    if (!parsed) return null
    channels.push(parsed)
  }
  // Cardurile și tabelul spun același lucru: numărul de canale urmărite și la zi se regăsește în rânduri.
  if (channels.filter((c) => c.state !== 'not_connected').length !== s.tracked || channels.filter((c) => c.state === 'current').length !== s.current) return null
  const issues: DataIssue[] = []
  for (const i of d.issues as unknown[]) {
    const parsed = issue(i)
    if (!parsed) return null
    issues.push(parsed)
  }
  return {
    as_of: d.as_of,
    window: { from: w.from, to: w.to, days: w.days },
    summary: {
      tracked: s.tracked,
      current: s.current,
      coverage_mean: s.coverage_mean as number | null,
      last_import_at: s.last_import_at,
      definitions_total: s.definitions_total,
      definitions_draft: s.definitions_draft,
    },
    channels,
    issues,
  }
}
