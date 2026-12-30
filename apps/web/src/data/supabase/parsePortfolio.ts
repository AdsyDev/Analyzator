import {
  ACTION_STAGES,
  ANNOTATION_MODULES,
  BOARD_STATES,
  INSIGHT_STATUSES,
  OPEN_ACTION_STATES,
  PORTFOLIO_TRENDS,
  type ActionBoard,
  type ActionStage,
  type AnnotationList,
  type BoardAction,
  type BoardState,
  type ChartAnnotation,
  type InsightsSummary,
  type Person,
  type PortfolioAction,
  type PortfolioStatus,
} from '../../contracts'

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

/** Serverul își numește echipa „Echipa agenției”; în aplicație, numele aprobat e „Echipa Analyzator” (decizia CG). */
export const teamRole = (role: string): string => (role === 'Echipa agenției' ? 'Echipa Analyzator' : role)

const PERSON = (v: unknown): v is Person => isRecord(v) && typeof v.id === 'string' && typeof v.name === 'string' && v.name !== '' && typeof v.role === 'string'
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const isTextOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string'

function parseBoardAction(v: unknown, asOf: string): BoardAction | null {
  if (!isRecord(v) || !isText(v.id) || !isText(v.title) || !PERSON(v.owner)) return null
  if (!(BOARD_STATES as readonly unknown[]).includes(v.state) || !(ACTION_STAGES as readonly unknown[]).includes(v.stage)) return null
  const state = v.state as BoardState
  const stage = v.stage as ActionStage
  // Starea afișată trebuie să fie cea a stadiului: aceeași grupare ca `metrics.action_state`.
  if (STATE_OF[stage] !== state) return null
  if (!(v.due === null || isDate(v.due)) || typeof v.overdue !== 'boolean' || !(v.implemented_at === null || isDate(v.implemented_at))) return null
  // „Întârziată” e doar o acțiune deschisă sau în lucru, cu termen trecut.
  if (v.overdue && (v.due === null || v.due >= asOf || (state !== 'open' && state !== 'in_progress'))) return null
  if (!(v.priority === null || v.priority === 1 || v.priority === 2 || v.priority === 3)) return null
  if (!isTextOrNull(v.effort) || !isTextOrNull(v.result_note)) return null
  // O acțiune încheiată are data încheierii; una măsurată are și rezultatul.
  if (state === 'closed' && v.implemented_at === null) return null
  if (stage === 'measured' && !isText(v.result_note)) return null
  const t = v.tracked_metric
  if (!(t === null || (isRecord(t) && isText(t.metric_key) && isText(t.label)))) return null
  const i = v.insight
  if (!isRecord(i) || !isText(i.id) || !isText(i.title) || !(INSIGHT_STATUSES as readonly unknown[]).includes(i.status)) return null
  return {
    id: v.id, title: v.title, state, stage, owner: { id: v.owner.id, name: v.owner.name, role: teamRole(v.owner.role) }, due: v.due, overdue: v.overdue,
    priority: v.priority as BoardAction['priority'], effort: v.effort, tracked_metric: t === null ? null : { metric_key: (t as { metric_key: string }).metric_key, label: (t as { label: string }).label },
    result_note: v.result_note, implemented_at: v.implemented_at, insight: { id: i.id, title: i.title, status: i.status as BoardAction['insight']['status'] },
  }
}
const STATE_OF: Record<ActionStage, BoardState> = { proposed: 'open', agreed: 'open', in_progress: 'in_progress', done: 'closed', measured: 'closed', cancelled: 'cancelled' }

/** Validează răspunsul `brand_action_board`. Un răspuns în afara contractului e respins întreg, nu completat. */
export function parseActionBoard(d: unknown): ActionBoard | null {
  if (!isRecord(d) || !isDate(d.as_of) || typeof d.can_edit !== 'boolean' || !isCount(d.limit) || d.limit < 1 || !Array.isArray(d.actions)) return null
  const w = d.window
  if (!isRecord(w) || !isCount(w.days) || w.days < 1 || !isDate(w.from) || !isDate(w.to) || w.from > w.to) return null
  const c = d.counts
  if (!isRecord(c) || !BOARD_STATES.every((s) => isCount(c[s]))) return null
  const actions: BoardAction[] = []
  for (const raw of d.actions) {
    const a = parseBoardAction(raw, d.as_of)
    if (!a) return null
    actions.push(a)
  }
  // Fiecare stare are în listă exact câte acțiuni numără, cel mult până la limită.
  for (const s of BOARD_STATES) {
    if (actions.filter((a) => a.state === s).length !== Math.min(c[s] as number, d.limit)) return null
  }
  if (new Set(actions.map((a) => a.id)).size !== actions.length) return null
  return { as_of: d.as_of, window: { days: w.days, from: w.from, to: w.to }, can_edit: d.can_edit, limit: d.limit, counts: { open: c.open as number, in_progress: c.in_progress as number, closed: c.closed as number, cancelled: c.cancelled as number }, actions }
}

/** Validează răspunsul `brand_annotations`. */
export function parseAnnotations(d: unknown): AnnotationList | null {
  if (!isRecord(d) || typeof d.can_edit !== 'boolean' || !isCount(d.limit) || d.limit < 1 || !isCount(d.total) || !Array.isArray(d.annotations)) return null
  const annotations: ChartAnnotation[] = []
  for (const v of d.annotations) {
    if (!isRecord(v) || !isText(v.id) || !isDate(v.date) || !isText(v.label) || !Array.isArray(v.modules)) return null
    if (v.kind !== 'note' && v.kind !== 'competitor_set') return null
    if (!v.modules.every((m) => (ANNOTATION_MODULES as readonly unknown[]).includes(m))) return null
    // O adnotare scrisă are autor; schimbarea setului de competitori nu are.
    if (v.kind === 'note' ? !PERSON(v.author) : v.author !== null) return null
    const author = v.kind === 'note' ? (v.author as Person) : null
    annotations.push({ id: v.id, kind: v.kind, date: v.date, label: v.label, modules: v.modules as ChartAnnotation['modules'], author: author ? { id: author.id, name: author.name, role: teamRole(author.role) } : null })
  }
  if (new Set(annotations.map((a) => a.id)).size !== annotations.length) return null
  if (annotations.filter((a) => a.kind === 'note').length !== Math.min(d.total, d.limit)) return null
  return { can_edit: d.can_edit, limit: d.limit, total: d.total, annotations }
}
