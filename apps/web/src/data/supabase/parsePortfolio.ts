import { OPEN_ACTION_STATES, PORTFOLIO_TRENDS, type InsightsSummary, type PortfolioAction, type PortfolioStatus } from '../../contracts'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isDate = (v: unknown): v is string => typeof v === 'string' && ISO_DATE.test(v)
/** Numărători: întregi nenegativi. Un `null` aici ar fi o abatere de la contract, nu o lipsă (regula 8). */
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0

/** Validează răspunsul `brand_portfolio_status`; orice abatere de la contract e eroare, nu lipsă. */
export function parsePortfolioStatus(d: unknown): PortfolioStatus | null {
  if (!isRecord(d) || !isDate(d.as_of) || !Array.isArray(d.metric_keys) || !d.metric_keys.every((k) => typeof k === 'string')) return null
  if (d.status !== null && !(PORTFOLIO_TRENDS as readonly unknown[]).includes(d.status)) return null
  if (!isCount(d.up) || !isCount(d.down) || !isCount(d.compared) || d.up + d.down > d.compared) return null
  // Fără niciun indicator comparabil nu există stare; cu cel puțin unul, există mereu.
  if ((d.compared === 0) !== (d.status === null)) return null
  const o = d.open_actions
  if (!isRecord(o) || !isCount(o.value) || !isCount(o.open) || !isCount(o.in_progress) || !isCount(o.overdue)) return null
  if (o.open + o.in_progress !== o.value || o.overdue > o.value) return null
  if (!Array.isArray(d.actions) || d.actions.length > o.value) return null
  const actions: PortfolioAction[] = []
  for (const a of d.actions as unknown[]) {
    if (!isRecord(a) || typeof a.id !== 'string' || typeof a.title !== 'string' || !(a.due_date === null || isDate(a.due_date))) return null
    if (!(OPEN_ACTION_STATES as readonly unknown[]).includes(a.state) || typeof a.overdue !== 'boolean') return null
    if (a.overdue && a.due_date === null) return null
    actions.push({ id: a.id, title: a.title, due_date: a.due_date, state: a.state as PortfolioAction['state'], overdue: a.overdue })
  }
  return {
    as_of: d.as_of,
    metric_keys: d.metric_keys as string[],
    status: d.status as PortfolioStatus['status'],
    up: d.up,
    down: d.down,
    compared: d.compared,
    open_actions: { value: o.value, open: o.open, in_progress: o.in_progress, overdue: o.overdue },
    actions,
  }
}

/** Validează răspunsul `brand_insights_summary`. */
export function parseInsightsSummary(d: unknown): InsightsSummary | null {
  if (!isRecord(d) || !isDate(d.as_of) || !isCount(d.published)) return null
  const w = d.window
  if (!isRecord(w) || !isCount(w.days) || w.days < 1 || !isDate(w.from) || !isDate(w.to) || w.from > w.to) return null
  const a = d.actions
  if (!isRecord(a) || !isCount(a.open) || !isCount(a.in_progress) || !isCount(a.closed) || !isCount(a.overdue) || a.overdue > a.open + a.in_progress) return null
  return { as_of: d.as_of, window: { days: w.days, from: w.from, to: w.to }, published: d.published, actions: { open: a.open, in_progress: a.in_progress, closed: a.closed, overdue: a.overdue } }
}
