/**
 * Raportul Disease intelligence (decizia CJ). Contract: `docs/contracts/disease-report.md`.
 *
 * Fișierul nu importă nimic: îl folosesc și aplicația (la citire), și workerul `connectors/disease-reports` (înainte de
 * scriere), ca ambele să accepte exact aceeași formă.
 *
 * Textele (`Rich`) admit doar două marcaje: `**accent**` și `[text](https://…)`. Nu se interpretează HTML.
 */
export type Rich = string

/** Secțiunile raportului: aceleași segmente ca în meniul spațiului. */
export const DISEASE_SECTIONS = ['overview', 'searches', 'ai-answers', 'conversations', 'journey', 'language', 'press', 'proposal'] as const
export type DiseaseSection = (typeof DISEASE_SECTIONS)[number]

/** O bară: `null` = fără date (volum prea mic pentru a fi estimat), diferit de 0. */
export interface DiseaseBar {
  label: string
  value: number | null
  /** Baza unei numărători: „7 din 10”. */
  of?: number
  highlight?: boolean
}

export interface DiseaseStat {
  value: string
  label?: string
  title?: string
  text?: Rich
  dots?: { filled: number; total: number }
  bars?: { max: number; items: DiseaseBar[] }
}

export type DiseaseCell = { text: Rich; note?: string } | { state: 'yes' | 'partial' | 'no'; text: string } | { number: number }

export interface DiseaseItem {
  title: string
  text?: Rich[]
  list?: string[]
  highlight?: boolean
}

export type DiseaseBlock =
  | { kind: 'statement'; title: Rich; text?: Rich[]; points?: DiseaseItem[] }
  | { kind: 'stats'; title: string; items: DiseaseStat[] }
  | { kind: 'bars'; title: string; description?: string; max: number; items: DiseaseBar[]; text?: Rich[]; note?: string; half?: boolean }
  | { kind: 'table'; title: string; description?: string; columns: string[]; rows: Array<{ cells: DiseaseCell[]; highlight?: boolean }>; note?: string }
  | { kind: 'trend'; title: string; description?: string; labels: string[]; series: Array<{ name: string; values: Array<number | null>; dashed?: boolean }>; event?: { index: number; label: string }; text?: Rich[]; note?: string }
  | { kind: 'cards'; title: string; description?: string; items: DiseaseItem[]; note?: Rich }
  | { kind: 'split'; title: string; items: Array<{ value: number; title: string; text?: Rich }> }
  | { kind: 'journey'; title: Rich; text?: Rich; stages: Array<{ title: string; context: string; finding: string; evidence: string; highlight?: boolean }>; gap?: { after: number; label: string } }
  | { kind: 'language'; title: string; description?: string; groups: Array<{ title: string; highlight?: boolean; terms: Array<{ phrase: string; term: string; source: string }> }> }
  | { kind: 'flow'; title: Rich; from: string; channels: string[]; via: string; to: string; direct?: { channel: number; label: string }; points?: DiseaseItem[] }
  | { kind: 'summary'; title: Rich; text?: Rich[]; items: Array<{ label: string; text: Rich }> }

export interface DiseaseContent {
  sections: Partial<Record<DiseaseSection, DiseaseBlock[]>>
}

export interface DiseaseReport {
  id: string
  period: { from: string; to: string }
  report_date: string
  title: string
  subtitle: string | null
  content: DiseaseContent
}

/* Validarea. Orice abatere, inclusiv o cheie necunoscută, e o eroare cu locul ei: nimic nu se ghicește și nu se sare. */

type Obj = Record<string, unknown>
type Check = (v: unknown, at: string) => void

const fail = (at: string, what: string): never => {
  throw new Error(`${at}: ${what}`)
}
const str: Check = (v, at) => {
  if (typeof v !== 'string' || v.trim() === '') fail(at, 'text lipsă')
}
const rich: Check = (v, at) => {
  str(v, at)
  for (const m of (v as string).matchAll(/\]\(([^)]*)\)/g)) if (!/^https:\/\/[^\s"<>]+$/.test(m[1] ?? '')) fail(at, 'legătură care nu e https')
}
const num: Check = (v, at) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) fail(at, 'număr lipsă sau negativ')
}
const count: Check = (v, at) => {
  num(v, at)
  if (!Number.isInteger(v)) fail(at, 'număr întreg așteptat')
}
const bool: Check = (v, at) => {
  if (typeof v !== 'boolean') fail(at, 'adevărat sau fals așteptat')
}
const nullable = (c: Check): Check => (v, at) => {
  if (v !== null) c(v, at)
}
const list = (c: Check, min = 1): Check => (v, at) => {
  if (!Array.isArray(v) || v.length < min) return fail(at, `listă cu cel puțin ${min} elemente așteptată`)
  v.forEach((x, i) => c(x, `${at}[${i}]`))
}
const shape = (required: Record<string, Check>, optional: Record<string, Check> = {}): Check => (v, at) => {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return fail(at, 'obiect așteptat')
  const o = v as Obj
  for (const k of Object.keys(o)) if (!Object.hasOwn(required, k) && !Object.hasOwn(optional, k)) fail(`${at}.${k}`, 'câmp necunoscut')
  for (const [k, c] of Object.entries(required)) c(o[k], `${at}.${k}`)
  for (const [k, c] of Object.entries(optional)) if (o[k] !== undefined) c(o[k], `${at}.${k}`)
}

const bar = shape({ label: str, value: nullable(num) }, { of: count, highlight: bool })
const dots: Check = (v, at) => {
  shape({ filled: count, total: count })(v, at)
  const d = v as { filled: number; total: number }
  if (d.total < 1 || d.total > 200 || d.filled > d.total) fail(at, 'puncte în afara totalului')
}
const barsIn = (v: unknown, at: string) => {
  const { max, items } = v as { max: number; items: DiseaseBar[] }
  if (max <= 0 || items.some((i) => i.value !== null && i.value > max)) fail(at, 'valoare peste maximul scalei')
}
const miniBars: Check = (v, at) => {
  shape({ max: num, items: list(bar) })(v, at)
  barsIn(v, at)
}
const item = shape({ title: str }, { text: list(rich), list: list(str), highlight: bool })
const cell: Check = (v, at) => {
  if (v !== null && typeof v === 'object' && 'number' in v) return shape({ number: count })(v, at)
  if (v !== null && typeof v === 'object' && 'state' in v) {
    if (!['yes', 'partial', 'no'].includes(String(v.state))) fail(at, 'stare necunoscută')
    return shape({ state: str, text: str })(v, at)
  }
  // O celulă goală e permisă (de ex. niciun brand numit): textul e '' explicit, nu lipsă.
  shape({ text: (t, a) => (t === '' ? undefined : rich(t, a)) }, { note: str })(v, at)
}

const kind: Check = () => {}
const BLOCKS: Record<DiseaseBlock['kind'], Check> = {
  statement: shape({ kind, title: rich }, { text: list(rich), points: list(item) }),
  stats: shape({ kind, title: str, items: list(shape({ value: str }, { label: str, title: str, text: rich, dots, bars: miniBars })) }),
  bars: (v, at) => {
    shape({ kind, title: str, max: num, items: list(bar) }, { description: str, text: list(rich), note: str, half: bool })(v, at)
    barsIn(v, at)
  },
  table: (v, at) => {
    shape({ kind, title: str, columns: list(str), rows: list(shape({ cells: list(cell) }, { highlight: bool })) }, { description: str, note: str })(v, at)
    const t = v as { columns: string[]; rows: Array<{ cells: unknown[] }> }
    t.rows.forEach((r, i) => r.cells.length !== t.columns.length && fail(`${at}.rows[${i}]`, 'numărul de celule diferă de cel al coloanelor'))
  },
  trend: (v, at) => {
    shape({ kind, title: str, labels: list(str, 2), series: list(shape({ name: str, values: list(nullable(num)) }, { dashed: bool })) }, { description: str, event: shape({ index: count, label: str }), text: list(rich), note: str })(v, at)
    const t = v as { labels: string[]; series: Array<{ values: unknown[] }>; event?: { index: number } }
    if (t.series.some((s) => s.values.length !== t.labels.length)) fail(at, 'serie cu alt număr de puncte decât etichetele')
    if (t.event && t.event.index >= t.labels.length) fail(at, 'eveniment în afara graficului')
  },
  cards: shape({ kind, title: str, items: list(item) }, { description: str, note: rich }),
  split: shape({ kind, title: str, items: list(shape({ value: count, title: str }, { text: rich })) }),
  journey: (v, at) => {
    shape({ kind, title: rich, stages: list(shape({ title: str, context: str, finding: str, evidence: str }, { highlight: bool }), 2) }, { text: rich, gap: shape({ after: count, label: str }) })(v, at)
    const j = v as { stages: unknown[]; gap?: { after: number } }
    if (j.gap && (j.gap.after < 1 || j.gap.after >= j.stages.length)) fail(at, 'întreruperea nu e între două etape')
  },
  language: shape({ kind, title: str, groups: list(shape({ title: str, terms: list(shape({ phrase: str, term: str, source: str })) }, { highlight: bool })) }, { description: str }),
  flow: (v, at) => {
    shape({ kind, title: rich, from: str, channels: list(str), via: str, to: str }, { direct: shape({ channel: count, label: str }), points: list(item) })(v, at)
    const f = v as { channels: unknown[]; direct?: { channel: number } }
    if (f.direct && f.direct.channel >= f.channels.length) fail(at, 'canal inexistent')
  },
  summary: shape({ kind, title: rich, items: list(shape({ label: str, text: rich })) }, { text: list(rich) }),
}

/** Verifică forma conținutului; aruncă o eroare cu locul abaterii. */
export function parseDiseaseContent(v: unknown): DiseaseContent {
  shape({ sections: kind })(v, 'content')
  const sections = (v as Obj).sections
  if (sections === null || typeof sections !== 'object' || Array.isArray(sections)) return fail('content.sections', 'obiect așteptat')
  for (const [name, blocks] of Object.entries(sections)) {
    if (!(DISEASE_SECTIONS as readonly string[]).includes(name)) fail(`sections.${name}`, 'secțiune necunoscută')
    list((b, at) => {
      const k = b !== null && typeof b === 'object' ? (b as Obj).kind : undefined
      if (typeof k !== 'string' || !Object.hasOwn(BLOCKS, k)) return fail(at, 'tip de bloc necunoscut')
      BLOCKS[k as DiseaseBlock['kind']](b, at)
    })(blocks, `sections.${name}`)
  }
  return v as DiseaseContent
}
