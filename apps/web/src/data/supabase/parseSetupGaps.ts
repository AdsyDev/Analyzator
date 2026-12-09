import { SETUP_GAP_DIMENSIONS, type SetupGap, type SetupGapDimension, type SetupGaps } from '../../contracts'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isDate = (v: unknown): v is string => typeof v === 'string' && ISO_DATE.test(v)
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const isTextOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string'
const isDimension = (v: unknown): v is SetupGapDimension => (SETUP_GAP_DIMENSIONS as readonly unknown[]).includes(v)

function gap(i: unknown): SetupGap | null {
  if (!isRecord(i)) return null
  switch (i.code) {
    case 'no_competitor_set':
      return isCount(i.tracked_keywords) && isCount(i.tracked_profiles) ? { code: i.code, tracked_keywords: i.tracked_keywords, tracked_profiles: i.tracked_profiles } : null
    case 'competitor_tracking_missing':
      return isDimension(i.dimension) ? { code: i.code, dimension: i.dimension } : null
    case 'tracker_unmatched': {
      if (!isDimension(i.dimension) || !isTextOrNull(i.label) || !isTextOrNull(i.display_name) || !isTextOrNull(i.platform)) return null
      // Fără nume și fără etichetă nu avem ce arăta: nu inventăm un nume pentru element.
      if (!i.label?.trim() && !i.display_name?.trim()) return null
      return { code: i.code, dimension: i.dimension, label: i.label, display_name: i.display_name, platform: i.platform }
    }
    case 'competitor_untracked': {
      const m = i.member
      if (!isDimension(i.dimension) || !isRecord(m) || typeof m.label !== 'string' || typeof m.name !== 'string' || !m.name.trim()) return null
      if (!Array.isArray(i.looked_for) || !i.looked_for.every((w) => typeof w === 'string')) return null
      return { code: i.code, dimension: i.dimension, member: { label: m.label, name: m.name }, looked_for: i.looked_for as string[] }
    }
    case 'competitor_no_domain': {
      const m = i.member
      if (!isRecord(m) || typeof m.label !== 'string' || typeof m.name !== 'string' || !m.name.trim()) return null
      return { code: i.code, member: { label: m.label, name: m.name } }
    }
    case 'no_key_events':
      // Elementul apare doar când există zile cu sesiuni; zero ar contrazice regula serverului.
      return isCount(i.sessions_days) && i.sessions_days > 0 ? { code: i.code, sessions_days: i.sessions_days } : null
    default:
      return null
  }
}

/**
 * Validează răspunsul `brand_setup_gaps` (docs/contracts/setup-gaps.md). Orice abatere dă `null`: interfața spune că
 * răspunsul nu respectă contractul, în loc să arate o listă pe jumătate. Câmpurile în plus ale serverului nu trec.
 */
export function parseSetupGaps(raw: unknown): SetupGaps | null {
  if (!isRecord(raw) || !isDate(raw.as_of)) return null
  const w = raw.window
  if (!isRecord(w) || !isDate(w.from) || !isDate(w.to) || !isCount(w.days) || w.days === 0 || w.from > w.to) return null
  const s = raw.competitor_set
  if (s !== null && !(isRecord(s) && isCount(s.version) && s.version > 0 && isDate(s.effective_from) && isCount(s.members))) return null
  if (!Array.isArray(raw.items)) return null
  const items: SetupGap[] = []
  for (const i of raw.items as unknown[]) {
    const parsed = gap(i)
    if (!parsed) return null
    items.push(parsed)
  }
  // Fără set nu există elemente pe competitori, iar cu set nu există „fără set”: cele două nu pot veni împreună.
  const noSet = items.some((i) => i.code === 'no_competitor_set')
  if (noSet !== (s === null)) return null
  if (noSet && items.some((i) => i.code === 'competitor_tracking_missing' || i.code === 'tracker_unmatched' || i.code === 'competitor_untracked' || i.code === 'competitor_no_domain')) return null
  return {
    as_of: raw.as_of,
    window: { from: w.from, to: w.to, days: w.days },
    competitor_set: s === null ? null : { version: (s as Record<string, number>).version!, effective_from: (s as Record<string, string>).effective_from!, members: (s as Record<string, number>).members! },
    items,
  }
}
