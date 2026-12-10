// Alerta la scăderi bruște (decizia BZ): un indicator principal care scade abrupt de la o săptămână la alta.
// Calculul e în SQL (`metric_drop_candidates`, cu aceleași formule ca ecranele); aici doar textul alertei și coada.
// Coada e `ops_notifications` (tipul `metric_drop`), deci destinatarii sunt `alert_contacts`: liste interne ale agenției.
// Clientul nu primește nimic. O alertă per brand, metrică și săptămână: rularea zilnică nu o repetă.

import type { Db, Row } from '../shared/supabase-rest.ts'
import { DbError, assertUuid } from '../shared/supabase-rest.ts'

export type DropDriver = { dimension: string; label: string; value: number; comparison_value: number; relative_change: number | null }
export type DropCandidate = {
  tenant_id: string
  brand_id: string
  brand_name: string
  metric_key: string
  metric_name: string
  source: string
  unit: string
  value: number
  comparison_value: number
  relative_change: number
  period: { start: string; end: string }
  comparison_period: { start: string; end: string }
  driver: DropDriver | null
}
export type DropScan = { threshold_percent: number; period: { start: string; end: string }; candidates: DropCandidate[] }

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const KEY = /^[a-z0-9_]+$/
const NUMBER = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 1 })

/**
 * Pragul vine din `DROP_ALERT_THRESHOLD_PERCENT` (variabilă GitHub), dacă e setat; altfel rămâne cel implicit al
 * funcției SQL (30). O valoare greșită oprește rularea: un prag citit pe jumătate ar trimite alerte false sau niciuna.
 */
export function thresholdFromEnv(env: { DROP_ALERT_THRESHOLD_PERCENT?: string }): number | undefined {
  const raw = env.DROP_ALERT_THRESHOLD_PERCENT?.trim()
  if (!raw) return undefined
  const n = Number(raw.replace(',', '.'))
  if (!Number.isFinite(n) || n <= 0 || n > 100) throw new Error(`DROP_ALERT_THRESHOLD_PERCENT invalid: ${JSON.stringify(raw)} (aștept un număr între 1 și 100)`)
  return n
}

function period(v: unknown, label: string): { start: string; end: string } {
  const o = v as { start?: unknown; end?: unknown } | null
  if (!o || typeof o.start !== 'string' || typeof o.end !== 'string' || !ISO_DATE.test(o.start) || !ISO_DATE.test(o.end)) throw new Error(`metric_drop_candidates: ${label} invalid`)
  return { start: o.start, end: o.end }
}
function num(v: unknown, label: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`metric_drop_candidates: ${label} invalid`)
  return v
}
function text(v: unknown, label: string): string {
  if (typeof v !== 'string' || v.trim() === '') throw new Error(`metric_drop_candidates: ${label} invalid`)
  return v
}

/** Răspunsul funcției SQL, verificat câmp cu câmp: nimic dedus, nimic completat. */
export function parseDropScan(raw: unknown): DropScan {
  const r = raw as { threshold_percent?: unknown; period?: unknown; candidates?: unknown } | null
  if (!r || !Array.isArray(r.candidates)) throw new Error('metric_drop_candidates: răspuns invalid')
  return {
    threshold_percent: num(r.threshold_percent, 'threshold_percent'),
    period: period(r.period, 'period'),
    candidates: r.candidates.map((c, i): DropCandidate => {
      const o = c as Record<string, unknown>
      const at = `candidates[${i}]`
      const tenant = text(o.tenant_id, `${at}.tenant_id`)
      const brand = text(o.brand_id, `${at}.brand_id`)
      assertUuid(tenant, `${at}.tenant_id`)
      assertUuid(brand, `${at}.brand_id`)
      const key = text(o.metric_key, `${at}.metric_key`)
      const source = text(o.source, `${at}.source`)
      if (!KEY.test(key) || !KEY.test(source)) throw new Error(`metric_drop_candidates: ${at}.metric_key sau source invalid`)
      const d = o.driver as Record<string, unknown> | null | undefined
      return {
        tenant_id: tenant,
        brand_id: brand,
        brand_name: text(o.brand_name, `${at}.brand_name`),
        metric_key: key,
        metric_name: text(o.metric_name, `${at}.metric_name`),
        source,
        unit: text(o.unit, `${at}.unit`),
        value: num(o.value, `${at}.value`),
        comparison_value: num(o.comparison_value, `${at}.comparison_value`),
        relative_change: num(o.relative_change, `${at}.relative_change`),
        period: period(o.period, `${at}.period`),
        comparison_period: period(o.comparison_period, `${at}.comparison_period`),
        driver:
          d === null || d === undefined
            ? null
            : {
                dimension: text(d.dimension, `${at}.driver.dimension`),
                label: text(d.label, `${at}.driver.label`),
                value: num(d.value, `${at}.driver.value`),
                comparison_value: num(d.comparison_value, `${at}.driver.comparison_value`),
                relative_change: d.relative_change === null || d.relative_change === undefined ? null : num(d.relative_change, `${at}.driver.relative_change`),
              },
      }
    }),
  }
}

const day = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`
const week = (p: { start: string; end: string }) => `${day(p.start)} - ${day(p.end)}`
const amount = (v: number, unit: string) => (unit === 'percent' ? `${NUMBER.format(v)} %` : NUMBER.format(v))
const DIMENSION: Record<string, string> = { channel: 'canalul' }

/** Textul alertei: doar formatare. Cifrele și variațiile sunt cele primite de la server. */
export function dropAlertMessage(c: DropCandidate, thresholdPercent: number, appBaseUrl?: string): { subject: string; body: string } {
  const drop = NUMBER.format(Math.abs(c.relative_change))
  const d = c.driver
  return {
    subject: `[Analyzator] Scădere bruscă: ${c.metric_name}, ${c.brand_name}, cu ${drop} % mai puțin`.slice(0, 300),
    body: [
      `Indicatorul „${c.metric_name}” al brandului ${c.brand_name} a scăzut cu ${drop} % față de săptămâna dinainte.`,
      '',
      `Săptămâna ${week(c.period)}: ${amount(c.value, c.unit)}`,
      `Săptămâna ${week(c.comparison_period)}: ${amount(c.comparison_value, c.unit)}`,
      ...(d
        ? [
            `Cea mai mare scădere: ${DIMENSION[d.dimension] ?? 'segmentul'} ${d.label}, de la ${amount(d.comparison_value, c.unit)} la ${amount(d.value, c.unit)}` +
              (d.relative_change === null ? '.' : ` (cu ${NUMBER.format(Math.abs(d.relative_change))} % mai puțin).`),
          ]
        : []),
      '',
      'Este un semnal automat, calculat pe date complete în ambele săptămâni. Cauza nu e verificată: poate fi o campanie oprită, o schimbare de măsurare sau o scădere reală.',
      `Pragul alertei: ${NUMBER.format(thresholdPercent)} %.`,
      ...(appBaseUrl ? [`Brandul în aplicație: ${appBaseUrl.replace(/\/+$/, '')}/brands/${c.brand_id}`] : []),
    ]
      .join('\n')
      .slice(0, 5000),
  }
}

export type DropEnqueueSummary = { period: { start: string; end: string }; threshold_percent: number; candidates: number; enqueued: number; already_queued: number }

/**
 * Citește scăderile săptămânii și pune în coadă câte o alertă nouă. Idempotent: o alertă deja în coadă (trimisă sau nu)
 * nu se mai scrie; cheia unică din tabelă oprește și două rulări simultane.
 */
export async function enqueueDropAlerts(deps: { db: Db; env: { DROP_ALERT_THRESHOLD_PERCENT?: string; APP_BASE_URL?: string } }): Promise<DropEnqueueSummary> {
  const { db, env } = deps
  const threshold = thresholdFromEnv(env)
  const scan = parseDropScan(await db.rpc<unknown>('metric_drop_candidates', threshold === undefined ? {} : { p_threshold_percent: threshold }))
  const summary: DropEnqueueSummary = { period: scan.period, threshold_percent: scan.threshold_percent, candidates: scan.candidates.length, enqueued: 0, already_queued: 0 }

  for (const c of scan.candidates) {
    // Regula 3: clientul și brandul candidatului se verifică în brands înainte de orice scriere.
    const brand = await db.select<Row>('brands', `select=id,tenant_id&id=eq.${c.brand_id}&tenant_id=eq.${c.tenant_id}`)
    if (brand.length !== 1) throw new Error('metric_drop: brandul candidatului nu aparține clientului primit')

    const existing = await db.select<Row>(
      'ops_notifications',
      `select=id&tenant_id=eq.${c.tenant_id}&brand_id=eq.${c.brand_id}&kind=eq.metric_drop&metric_key=eq.${c.metric_key}&period_start=eq.${c.period.start}`,
    )
    if (existing.length > 0) {
      summary.already_queued++
      continue
    }
    const m = dropAlertMessage(c, scan.threshold_percent, env.APP_BASE_URL)
    try {
      const rows = await db.insert<Row>('ops_notifications', {
        tenant_id: c.tenant_id, brand_id: c.brand_id, kind: 'metric_drop', source: c.source, metric_key: c.metric_key, period_start: c.period.start, subject: m.subject, body: m.body,
      })
      const row = rows[0]
      if (!row || row.tenant_id !== c.tenant_id || row.brand_id !== c.brand_id) throw new Error('ops_notifications: rândul întors nu corespunde clientului și brandului')
      summary.enqueued++
    } catch (err) {
      // 409 = cheia unică: altă rulare a scris aceeași alertă între citire și scriere.
      if (err instanceof DbError && err.status === 409) summary.already_queued++
      else throw err
    }
  }
  return summary
}
