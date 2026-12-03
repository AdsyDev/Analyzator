// Intervalele pentru utilizatorii activi GA4 (nesumabili: câte un raport pe fiecare interval cerut).
// 1. Presetările din specificație (cap. 9): ultima săptămână completă, ultimele 4 și 13 săptămâni, luna calendaristică
//    precedentă; plus perioada anterioară de aceeași lungime pentru comparație.
// 2. Perioadele pe care le cere aplicația (decizia AN): ultimele 7, 28, 90 și 365 de zile și luna curentă, toate
//    terminate ieri, fiecare cu perioada anterioară și cu aceeași perioadă de acum un an. Capetele sunt cele din
//    `resolvePeriod` și `comparisonRange` (apps/web/src/lib/period.ts), oglinda lui `metrics.comparison_period`:
//    cardul primește valoare doar dacă raportul e pe exact intervalul cerut.
// Intervalele personalizate nu au raport precalculat și rămân „indisponibil" (metrics.compute, interval_report_only).

export type DateInterval = {
  start: string
  end: string
  kind: 'week' | '4_weeks' | '13_weeks' | 'month' | 'last_7_days' | 'last_28_days' | 'last_90_days' | 'last_365_days' | 'month_to_date'
  comparison_of: string | null
}

const DAY = 86_400_000
const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`)
const iso = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (isoDate: string, n: number) => iso(new Date(toDate(isoDate).getTime() + n * DAY))
const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / DAY)

/** `today` = ziua curentă (YYYY-MM-DD) în fusul proprietății. Sfârșitul = cea mai recentă duminică < today. */
export function lastCompleteSunday(today: string): string {
  const dow = toDate(today).getUTCDay() // 0 = duminică
  return addDays(today, dow === 0 ? -7 : -dow)
}

export function previousPeriod(start: string, end: string): { start: string; end: string } {
  const length = daysBetween(start, end) + 1
  return { start: addDays(start, -length), end: addDays(start, -1) }
}

export function activeUsersIntervals(today: string): DateInterval[] {
  const sunday = lastCompleteSunday(today)
  const base: Array<Omit<DateInterval, 'comparison_of'>> = [
    { kind: 'week', start: addDays(sunday, -6), end: sunday },
    { kind: '4_weeks', start: addDays(sunday, -27), end: sunday },
    { kind: '13_weeks', start: addDays(sunday, -90), end: sunday },
  ]
  // Luna calendaristică precedentă (completă).
  const [y, m] = today.split('-').map(Number) as [number, number]
  const firstOfThis = new Date(Date.UTC(y, m - 1, 1))
  const lastOfPrev = new Date(firstOfThis.getTime() - DAY)
  const firstOfPrev = new Date(Date.UTC(lastOfPrev.getUTCFullYear(), lastOfPrev.getUTCMonth(), 1))
  base.push({ kind: 'month', start: iso(firstOfPrev), end: iso(lastOfPrev) })

  const out: DateInterval[] = []
  const seen = new Set<string>()
  const push = (i: DateInterval) => {
    const key = `${i.start}|${i.end}`
    if (!seen.has(key)) {
      seen.add(key)
      out.push(i)
    }
  }
  for (const b of base) {
    push({ ...b, comparison_of: null })
    const prev = previousPeriod(b.start, b.end)
    push({ kind: b.kind, ...prev, comparison_of: `${b.start}|${b.end}` })
  }

  // Perioadele aplicației, terminate ieri (ziua curentă nu e încheiată).
  const yesterday = addDays(today, -1)
  const monthStart = `${yesterday.slice(0, 8)}01`
  const rolling: Array<Omit<DateInterval, 'comparison_of'>> = [
    { kind: 'last_7_days', start: addDays(yesterday, -6), end: yesterday },
    { kind: 'last_28_days', start: addDays(yesterday, -27), end: yesterday },
    { kind: 'last_90_days', start: addDays(yesterday, -89), end: yesterday },
    { kind: 'last_365_days', start: addDays(yesterday, -364), end: yesterday },
  ]
  for (const r of rolling) {
    const of = `${r.start}|${r.end}`
    push({ ...r, comparison_of: null })
    push({ kind: r.kind, ...previousPeriod(r.start, r.end), comparison_of: of })
    push({ kind: r.kind, start: yearBefore(r.start), end: yearBefore(r.end), comparison_of: of })
  }
  const mtd = { kind: 'month_to_date' as const, start: monthStart, end: yesterday }
  push({ ...mtd, comparison_of: null })
  push({ kind: mtd.kind, ...sameDaysOfPreviousMonth(mtd.start, mtd.end), comparison_of: `${mtd.start}|${mtd.end}` })
  push({ kind: mtd.kind, start: yearBefore(mtd.start), end: yearBefore(mtd.end), comparison_of: `${mtd.start}|${mtd.end}` })
  return out
}

/** Aceeași zi cu un an înainte; 29 februarie devine 28 februarie (ca `date - interval '1 year'` în Postgres). */
export function yearBefore(isoDate: string): string {
  const d = toDate(isoDate)
  const month = d.getUTCMonth()
  d.setUTCFullYear(d.getUTCFullYear() - 1)
  if (d.getUTCMonth() !== month) d.setUTCDate(0)
  return iso(d)
}

/** Comparația lunii curente: aceleași zile din luna precedentă, limitate la sfârșitul ei (`metrics.comparison_period`, mtd). */
export function sameDaysOfPreviousMonth(start: string, end: string): { start: string; end: string } {
  const first = `${start.slice(0, 8)}01`
  const prevEnd = addDays(first, -1)
  const prevFirst = `${prevEnd.slice(0, 8)}01`
  const min = (a: string, b: string) => (a < b ? a : b)
  return { start: min(addDays(prevFirst, daysBetween(first, start)), prevEnd), end: min(addDays(prevFirst, daysBetween(first, end)), prevEnd) }
}
