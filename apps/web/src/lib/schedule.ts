import type { SourceProviderId } from '../contracts'

/**
 * Programarea colectării, în ora României (decizia BJ): oglinda fișierului `server/scheduler/schedule.json`, din care
 * programatorul extern pornește colectările (un test compară cele două). Ora e locală, deci nu se mută la schimbarea orei.
 * Folosită doar pentru „Următoarea actualizare estimată": nu spune că rularea a avut loc și nu ține loc de
 * „Date până la". O sursă fără programare (import CSV) nu are estimare.
 */
export type Schedule = { kind: 'weekly'; weekday: number; hour: number; minute: number } | { kind: 'daily'; hour: number; minute: number }

const TZ = 'Europe/Bucharest'
const WEEKLY: Schedule = { kind: 'weekly', weekday: 2, hour: 6, minute: 0 }
/** Zilnic din 4 dec. 2026 (decizia BK): Google Analytics, Search Console și pozițiile din Google. */
const DAILY_MORNING: Schedule = { kind: 'daily', hour: 6, minute: 0 }

export const COLLECTION_SCHEDULE: Partial<Record<SourceProviderId, Schedule>> = {
  ga4: DAILY_MORNING,
  gsc: DAILY_MORNING,
  // Zilnic din 4 dec. 2026 (decizia BI); fereastra reimportată rămâne de 35 de zile.
  planable: { kind: 'daily', hour: 5, minute: 15 },
  // Pozițiile în Google, din SE Ranking (decizia CF): zilnic, până la ziua de ieri.
  seranking: { kind: 'daily', hour: 6, minute: 30 },
  // Răspunsurile asistenților AI, din SE Visible (decizia CF): zilnic, până la ziua de ieri.
  sevisible: { kind: 'daily', hour: 7, minute: 0 },
  google_ads: WEEKLY,
  meta_ads: WEEKLY,
  tiktok_ads: WEEKLY,
  // Imediat după miezul nopții: rularea stochează ziua anterioară, iar fereastra reală e de 24 h până la apel.
  clarity: { kind: 'daily', hour: 0, minute: 5 },
  airbyte: { kind: 'daily', hour: 8, minute: 20 },
}

/**
 * Sursele fără o colectare programată încă. Lista e goală de când SE Ranking (etapa 2) și SE Visible (etapa 3 a deciziei
 * CF) au colectorii lor; rămâne pentru o sursă nouă care apare în produs înaintea colectorului ei: fără „următoarea
 * actualizare”, cu frecvența „Încă neprogramată”.
 */
export const NOT_YET_SCHEDULED: readonly SourceProviderId[] = []

const PARTS = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** Data și ora din România ale unui moment, ca un „UTC fals” (câmpurile UTC ale rezultatului sunt cele locale). */
function localAsUtc(at: Date): number {
  const p: Record<string, number> = {}
  for (const part of PARTS.formatToParts(at)) if (part.type !== 'literal') p[part.type] = Number(part.value)
  return Date.UTC(p.year ?? 0, (p.month ?? 1) - 1, p.day ?? 1, p.hour ?? 0, p.minute ?? 0)
}

/** Momentul la care ceasul din România arată ziua și ora date. Programul nu are ore în intervalul schimbării orei (03:00–03:59). */
function instantOf(year: number, month: number, day: number, hour: number, minute: number): Date {
  const wanted = Date.UTC(year, month, day, hour, minute)
  let t = wanted
  for (let i = 0; i < 2; i++) t += wanted - localAsUtc(new Date(t))
  return new Date(t)
}

/** Următoarea rulare programată după `now`; `null` pentru o sursă fără programare. */
export function nextScheduledRun(provider: SourceProviderId, now: Date = new Date()): Date | null {
  const s = COLLECTION_SCHEDULE[provider]
  if (!s) return null
  const today = new Date(localAsUtc(now))
  for (let i = 0; i <= 8; i++) {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + i))
    if (s.kind === 'weekly' && day.getUTCDay() !== s.weekday) continue
    const at = instantOf(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), s.hour, s.minute)
    if (at.getTime() > now.getTime()) return at
  }
  return null
}

/** Cea mai apropiată rulare programată dintre mai multe surse. */
export function nextScheduledRunFor(providers: readonly SourceProviderId[], now: Date = new Date()): Date | null {
  const times = providers.map((p) => nextScheduledRun(p, now)).filter((d): d is Date => d !== null)
  return times.length === 0 ? null : new Date(Math.min(...times.map((d) => d.getTime())))
}
