/**
 * Evenimentele de pe un grafic de evoluție (decizia BB): unde cade fiecare pe axa timpului. Aici nu se calculează niciun
 * indicator: se așază o dată calendaristică între punctele graficului.
 */
export interface ChartEvent {
  id: string
  /** Ziua evenimentului, ISO (`YYYY-MM-DD`), în calendarul României. */
  date: string
  label: string
}

export interface PlacedEvent extends ChartEvent {
  /** Locul pe axă, în unități de punct: 2,5 = la jumătatea drumului dintre al treilea și al patrulea punct. */
  position: number
  /** Punctul cel mai apropiat: la el apare evenimentul în tooltip. */
  index: number
}

const DAY = 86_400_000
const dayNumber = (iso: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY : null
}

/**
 * Așază evenimentele pe punctele unui grafic. `dates` sunt zilele punctelor, în ordine. Un eveniment dintre două puncte
 * (de ex. miercuri, pe un grafic săptămânal) cade între ele, proporțional cu zilele. `tailDays` = câte zile mai acoperă
 * ultimul punct după data lui (6 pentru un punct care ține o săptămână). Un eveniment din afara graficului nu se desenează.
 */
export function placeEvents(dates: readonly string[], events: readonly ChartEvent[], tailDays = 0): PlacedEvent[] {
  const days = dates.map(dayNumber)
  if (days.length === 0 || days.some((d) => d === null)) return []
  const axis = days as number[]
  const last = axis.length - 1
  const placed: PlacedEvent[] = []
  for (const e of events) {
    const d = dayNumber(e.date)
    if (d === null || d < axis[0]! || d > axis[last]! + tailDays) continue
    let i = last
    while (i > 0 && axis[i]! > d) i--
    const next = axis[i + 1]
    const span = next === undefined ? 0 : next - axis[i]!
    const position = i === last || span <= 0 ? i : i + (d - axis[i]!) / span
    placed.push({ ...e, position, index: Math.min(last, Math.round(position)) })
  }
  return placed.sort((a, b) => a.position - b.position || a.label.localeCompare(b.label, 'ro'))
}
