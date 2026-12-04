// Programul colectărilor, în ora României (decizia BJ). Pur: fără rețea, fără ceas propriu.
//
// Sursa e `schedule.json`. Worker-ul (`worker.ts`) e trezit de Cloudflare la fiecare `tick_minutes` și pornește
// colectările a căror oră locală coincide cu tura. Ora e cea din `timezone`, deci nu se mută la schimbarea orei de vară.

export type ScheduleEntry = {
  /** Fișierul din `.github/workflows`, pornit prin `workflow_dispatch`. */
  workflow: string
  /** Sursele din aplicație alimentate de colectare (`lib/schedule` din apps/web); poate fi gol. */
  providers: string[]
  kind: 'daily' | 'weekly'
  /** 0 = duminică … 6 = sâmbătă; doar la `weekly`. */
  weekday?: number
  hour: number
  minute: number
}

export type ScheduleConfig = { timezone: string; tick_minutes: number; entries: ScheduleEntry[] }

export type LocalTime = { weekday: number; hour: number; minute: number }

const WORKFLOW_FILE = /^[a-z0-9][a-z0-9-]{0,62}\.yml$/
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

/**
 * Validează programul și îl întoarce tipat; aruncă la prima abatere, cu numele intrării.
 *   · minutul e multiplu de `tick_minutes`, altfel nicio tură nu l-ar prinde;
 *   · ora 3 e interzisă: în noaptea trecerii la ora de vară 03:00–03:59 nu există, iar la ora de iarnă apare de două ori;
 *   · un workflow apare o singură dată.
 */
export function parseSchedule(raw: unknown): ScheduleConfig {
  const fail = (msg: string): never => {
    throw new Error(`Program invalid: ${msg}`)
  }
  if (typeof raw !== 'object' || raw === null) return fail('nu e un obiect')
  const r = raw as Record<string, unknown>
  if (typeof r.timezone !== 'string' || r.timezone === '') return fail('lipsește timezone')
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: r.timezone })
  } catch {
    return fail(`timezone necunoscut (${r.timezone})`)
  }
  if (!isInt(r.tick_minutes, 1, 60) || 60 % r.tick_minutes !== 0) return fail('tick_minutes trebuie să împartă exact 60')
  if (!Array.isArray(r.entries) || r.entries.length === 0) return fail('lipsesc intrările')
  const seen = new Set<string>()
  const entries = r.entries.map((item: unknown, i: number): ScheduleEntry => {
    if (typeof item !== 'object' || item === null) return fail(`intrarea ${i + 1} nu e un obiect`)
    const e = item as Record<string, unknown>
    const name = typeof e.workflow === 'string' ? e.workflow : `intrarea ${i + 1}`
    if (typeof e.workflow !== 'string' || !WORKFLOW_FILE.test(e.workflow)) return fail(`${name}: nume de workflow invalid`)
    if (seen.has(e.workflow)) return fail(`${name}: apare de două ori`)
    seen.add(e.workflow)
    if (!Array.isArray(e.providers) || e.providers.some((p) => typeof p !== 'string' || p === '')) return fail(`${name}: providers invalid`)
    if (e.kind !== 'daily' && e.kind !== 'weekly') return fail(`${name}: kind trebuie să fie daily sau weekly`)
    if (!isInt(e.hour, 0, 23)) return fail(`${name}: oră invalidă`)
    if (e.hour === 3) return fail(`${name}: ora 3 e interzisă (schimbarea orei)`)
    if (!isInt(e.minute, 0, 59) || e.minute % (r.tick_minutes as number) !== 0) return fail(`${name}: minutul trebuie să fie multiplu de ${r.tick_minutes}`)
    if (e.kind === 'weekly' && !isInt(e.weekday, 0, 6)) return fail(`${name}: weekday între 0 și 6`)
    if (e.kind === 'daily' && e.weekday !== undefined) return fail(`${name}: o colectare zilnică nu are weekday`)
    const entry: ScheduleEntry = { workflow: e.workflow, providers: e.providers as string[], kind: e.kind, hour: e.hour, minute: e.minute }
    if (e.kind === 'weekly') entry.weekday = e.weekday as number
    return entry
  })
  return { timezone: r.timezone, tick_minutes: r.tick_minutes, entries }
}

/** Ziua săptămânii, ora și minutul unui moment, în fusul dat. */
export function localTime(at: Date, timezone: string): LocalTime {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  const weekday = WEEKDAYS.indexOf(get('weekday'))
  const hour = Number(get('hour'))
  const minute = Number(get('minute'))
  if (weekday < 0 || !Number.isInteger(hour) || !Number.isInteger(minute)) throw new Error(`Ora locală nu a putut fi citită pentru ${at.toISOString()}`)
  return { weekday, hour, minute }
}

/** Începutul turei în care cade momentul (secundele și minutele din afara pasului se taie). */
export function tickStart(at: Date, tickMinutes: number): Date {
  const step = tickMinutes * 60_000
  return new Date(Math.floor(at.getTime() / step) * step)
}

/** Colectările programate exact la tura dată. */
export function dueEntries(config: ScheduleConfig, tick: Date): ScheduleEntry[] {
  const t = localTime(tick, config.timezone)
  return config.entries.filter((e) => e.hour === t.hour && e.minute === t.minute && (e.kind === 'daily' || e.weekday === t.weekday))
}
