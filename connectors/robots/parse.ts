// Interpretarea fișierului robots.txt (RFC 9309), cât e nevoie pentru întrebarea „ce reguli se aplică acestui robot?”.
// Aici nu se hotărăște starea (permis, blocat…): regulile se scriu cum sunt, iar starea o calculează baza de date
// (`metrics.ai_crawler_status`), ca formula să stea într-un singur loc (regula 4).
// Contract: docs/contracts/robots.md.

export type Rule = { type: 'allow' | 'disallow'; path: string }
export type Group = { agents: string[]; rules: Rule[] }
export type RuleScope = 'robot' | 'general' | 'none'
export type AppliedRules = { scope: RuleScope; rules: Rule[]; total: number }

/** Câte reguli se păstrează pe robot și cât de lungă poate fi o cale. Peste limită, `total` spune câte erau. */
export const RULES_MAX = 100
export const PATH_MAX = 512

/**
 * Grupurile din fișier. Un grup începe cu una sau mai multe linii `User-agent` și ține până la următoarea linie
 * `User-agent` venită după o regulă. Liniile care nu țin de protocol (Sitemap, Crawl-delay, Host…) se ignoră și nu
 * închid grupul (RFC 9309, 2.2.4). O regulă dinaintea oricărui `User-agent` nu ține de niciun grup.
 */
export function parseRobots(text: string): Group[] {
  const groups: Group[] = []
  let current: Group | null = null
  let namingAgents = false
  for (const raw of text.replace(/^﻿/, '').split(/\r\n|\r|\n/)) {
    const hash = raw.indexOf('#')
    const line = (hash === -1 ? raw : raw.slice(0, hash)).trim()
    const colon = line.indexOf(':')
    if (colon === -1) continue
    const key = line.slice(0, colon).trim().toLowerCase()
    const value = line.slice(colon + 1).trim()
    if (key === 'user-agent') {
      if (!current || !namingAgents) {
        current = { agents: [], rules: [] }
        groups.push(current)
        namingAgents = true
      }
      if (value !== '') current.agents.push(value.toLowerCase())
    } else if (key === 'allow' || key === 'disallow') {
      namingAgents = false
      if (current) current.rules.push({ type: key, path: value })
    }
  }
  return groups
}

/** Tokenul de produs dintr-o valoare `User-agent` („GPTBot/1.0” → „gptbot”); `*` rămâne `*`. */
function productToken(agent: string): string {
  if (agent === '*') return '*'
  return /^[a-z0-9_-]+/.exec(agent)?.[0] ?? ''
}

const isFull = (path: string) => {
  const stem = path.replace(/\*+$/, '')
  return stem === '/' || (stem === '' && path !== '')
}

/**
 * Regulile care se aplică unui robot: cele din grupurile care îl numesc (potrivire pe token, fără majuscule; mai multe
 * grupuri se adună), altfel cele din grupurile `*`, altfel nimic. Un robot nu moștenește grupul altuia cu nume apropiat.
 */
export function rulesFor(groups: Group[], robot: string): AppliedRules {
  const token = robot.toLowerCase()
  const pick = (name: string) => groups.filter((g) => g.agents.some((a) => productToken(a) === name))
  const own = pick(token)
  const general = own.length > 0 ? [] : pick('*')
  const scope: RuleScope = own.length > 0 ? 'robot' : general.length > 0 ? 'general' : 'none'

  const seen = new Set<string>()
  const all: Rule[] = []
  for (const g of own.length > 0 ? own : general) {
    for (const r of g.rules) {
      const rule: Rule = { type: r.type, path: r.path.slice(0, PATH_MAX) }
      const k = `${rule.type} ${rule.path}`
      if (seen.has(k)) continue
      seen.add(k)
      all.push(rule)
    }
  }
  if (all.length <= RULES_MAX) return { scope, rules: all, total: all.length }
  // Peste limită: regulile care hotărăsc starea (toate `Allow` și interdicțiile pe tot site-ul) se păstrează sigur,
  // restul în ordinea din fișier, cât încape. Ordinea din fișier rămâne.
  const decisive = new Set(all.filter((r) => r.type === 'allow' || isFull(r.path)).slice(0, RULES_MAX))
  let room = RULES_MAX - decisive.size
  const kept = all.filter((r) => decisive.has(r) || room-- > 0)
  return { scope, rules: kept, total: all.length }
}
