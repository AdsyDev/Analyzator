import { CRAWLER_EFFECTS, CRAWLER_STATUSES, failed, notConnected, ready, type AiCrawler, type AiCrawlerAccess, type CrawlerEffect, type CrawlerRule, type CrawlerStatus, type ProviderResult } from '../../contracts'

const CONTRACT = 'Răspunsul serverului nu respectă contractul așteptat. Reîncearcă sau anunță echipa tehnică.'
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

const isStatus = (v: unknown): v is CrawlerStatus => (CRAWLER_STATUSES as readonly unknown[]).includes(v)
const isEffect = (v: unknown): v is CrawlerEffect => (CRAWLER_EFFECTS as readonly unknown[]).includes(v)

/** Starea și efectul regulii generale merg împreună: doar un robot nenumit are „regulă generală”. Altfel răspunsul e respins. */
function statePair(status: unknown, general: unknown): { status: CrawlerStatus; general_effect: CrawlerEffect | null } {
  if (!isStatus(status)) throw new Error(CONTRACT)
  if (status === 'unspecified' ? !isEffect(general) : general !== null && general !== undefined) throw new Error(CONTRACT)
  return { status, general_effect: status === 'unspecified' ? (general as CrawlerEffect) : null }
}

function parseRobot(r: Record<string, unknown> | null): AiCrawler {
  if (!r || typeof r.robot !== 'string' || r.robot === '' || typeof r.operator !== 'string' || r.operator === '') throw new Error(CONTRACT)
  if (!(r.purpose === null || (typeof r.purpose === 'string' && r.purpose !== ''))) throw new Error(CONTRACT)
  if (!Array.isArray(r.rules) || typeof r.rules_total !== 'number' || !Number.isInteger(r.rules_total) || r.rules_total < r.rules.length) throw new Error(CONTRACT)
  const rules = (r.rules as Array<Record<string, unknown> | null>).map((x): CrawlerRule => {
    if (!x || (x.type !== 'allow' && x.type !== 'disallow') || typeof x.path !== 'string') throw new Error(CONTRACT)
    return { type: x.type, path: x.path }
  })
  const p = r.previous as Record<string, unknown> | null | undefined
  if (p === undefined) throw new Error(CONTRACT)
  let previous: AiCrawler['previous'] = null
  if (p !== null) {
    if (typeof p.changed_on !== 'string' || !ISO_DATE.test(p.changed_on)) throw new Error(CONTRACT)
    previous = { ...statePair(p.status, p.general_effect), changed_on: p.changed_on }
  }
  return { robot: r.robot, operator: r.operator, purpose: r.purpose, ...statePair(r.status, r.general_effect), rules, rules_total: r.rules_total, previous }
}

/**
 * Răspunsul `brand_ai_crawler_access` (decizia BG). Fără nicio citire nu există stare de arătat: lipsă de date, nu
 * „permis”. Starea vine de la server; aici doar se verifică forma, iar un răspuns incomplet e respins, nu completat.
 */
export function parseAiCrawlerAccess(data: unknown): ProviderResult<AiCrawlerAccess> {
  const d = data as Record<string, unknown> | null
  if (!d || typeof d.domain_set !== 'boolean' || d.checked_on === undefined) return failed(CONTRACT)
  if (d.checked_on === null) {
    return notConnected(d.domain_set ? 'Fișierul robots.txt al site-ului nu a fost citit încă. Se citește săptămânal.' : 'Brandul nu are un domeniu configurat, deci nu există un fișier robots.txt de citit.')
  }
  if (typeof d.checked_on !== 'string' || !ISO_DATE.test(d.checked_on) || typeof d.file_found !== 'boolean' || typeof d.robots_url !== 'string' || !Array.isArray(d.robots) || d.robots.length === 0) return failed(CONTRACT)
  try {
    const robots = (d.robots as Array<Record<string, unknown> | null>).map(parseRobot)
    // Fără fișier nu există reguli: niciun robot nu poate fi „numit”.
    if (!d.file_found && robots.some((r) => r.status !== 'unspecified' || r.general_effect !== 'allowed' || r.rules.length > 0)) return failed(CONTRACT)
    return ready({ checked_on: d.checked_on, file_found: d.file_found, robots_url: d.robots_url, robots })
  } catch {
    return failed(CONTRACT)
  }
}
