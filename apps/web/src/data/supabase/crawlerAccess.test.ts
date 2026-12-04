import { describe, expect, it } from 'vitest'
import { parseAiCrawlerAccess } from './crawlerAccess'
import { createSupabaseSearch } from './trafficSearchProvider'
import { fakeDataClient } from '../../test/fakeDataClient'

const robot = (o: Record<string, unknown> = {}) => ({ robot: 'GPTBot', operator: 'OpenAI', purpose: 'pentru antrenare', status: 'blocked', general_effect: null, rules: [{ type: 'disallow', path: '/' }], rules_total: 1, previous: null, ...o })
const answer = (o: Record<string, unknown> = {}) => ({ checked_on: '2026-12-08', domain_set: true, robots_url: 'https://exemplu.ro/robots.txt', file_found: true, robots: [robot()], ...o })

describe('brand_ai_crawler_access', () => {
  it('cheamă funcția brandului și întoarce starea hotărâtă de server, neschimbată', async () => {
    const full = answer({
      robots: [
        robot({ previous: { status: 'allowed', general_effect: null, changed_on: '2026-12-01' } }),
        robot({ robot: 'ClaudeBot', operator: 'Anthropic', purpose: null, status: 'unspecified', general_effect: 'partial', rules: [{ type: 'disallow', path: '/cont' }], rules_total: 140, previous: { status: 'unspecified', general_effect: 'allowed', changed_on: '2026-12-08' } }),
      ],
    })
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: full }) })
    const r = await createSupabaseSearch(client).aiCrawlerAccess('b1')
    expect(rpcs[0]).toEqual({ fn: 'brand_ai_crawler_access', args: { p_brand_id: 'b1' } })
    expect(r).toEqual({
      kind: 'ready',
      data: {
        checked_on: '2026-12-08', file_found: true, robots_url: 'https://exemplu.ro/robots.txt',
        robots: [
          { robot: 'GPTBot', operator: 'OpenAI', purpose: 'pentru antrenare', status: 'blocked', general_effect: null, rules: [{ type: 'disallow', path: '/' }], rules_total: 1, previous: { status: 'allowed', general_effect: null, changed_on: '2026-12-01' } },
          { robot: 'ClaudeBot', operator: 'Anthropic', purpose: null, status: 'unspecified', general_effect: 'partial', rules: [{ type: 'disallow', path: '/cont' }], rules_total: 140, previous: { status: 'unspecified', general_effect: 'allowed', changed_on: '2026-12-08' } },
        ],
      },
    })
  })

  it('fără nicio citire e lipsă de date, cu motivul potrivit; nu „permis”', () => {
    const unread = parseAiCrawlerAccess({ checked_on: null, domain_set: true })
    expect(unread).toEqual({ kind: 'not_connected', reason: 'Fișierul robots.txt al site-ului nu a fost citit încă. Se citește săptămânal.' })
    const noDomain = parseAiCrawlerAccess({ checked_on: null, domain_set: false })
    expect(noDomain.kind === 'not_connected' && noDomain.reason).toMatch(/nu are un domeniu configurat/)
  })

  it('site fără robots.txt: roboții sunt nespecificați, fără restricții', () => {
    const r = parseAiCrawlerAccess(answer({ file_found: false, robots: [robot({ status: 'unspecified', general_effect: 'allowed', rules: [], rules_total: 0 })] }))
    expect(r.kind === 'ready' && [r.data.file_found, r.data.robots[0]!.status, r.data.robots[0]!.general_effect]).toEqual([false, 'unspecified', 'allowed'])
    // „Fără fișier” cu un robot blocat se contrazice: răspuns respins.
    expect(parseAiCrawlerAccess(answer({ file_found: false })).kind).toBe('error')
  })

  it('accesul refuzat și eroarea de citire sunt erori, nu lipsă de date', async () => {
    const denied = await createSupabaseSearch(fakeDataClient({ rpc: () => ({ error: { code: '42501', message: 'x' } }) }).client).aiCrawlerAccess('b1')
    expect(denied).toEqual({ kind: 'error', message: 'Nu ai acces la acest spațiu de brand.' })
    const broken = await createSupabaseSearch(fakeDataClient({ rpc: () => ({ error: { code: 'XX000', message: 'x' } }) }).client).aiCrawlerAccess('b1')
    expect(broken.kind).toBe('error')
  })

  it('un răspuns incomplet sau cu o stare necunoscută e respins, nu completat', () => {
    const bad: unknown[] = [
      null,
      {},
      { checked_on: null },
      answer({ domain_set: undefined }),
      answer({ checked_on: '8 dec.' }),
      answer({ file_found: undefined }),
      answer({ robots_url: null }),
      answer({ robots: [] }),
      answer({ robots: [robot({ status: 'permis' })] }),
      answer({ robots: [robot({ status: undefined })] }),
      // Starea și regula generală merg împreună.
      answer({ robots: [robot({ status: 'unspecified', general_effect: null })] }),
      answer({ robots: [robot({ status: 'blocked', general_effect: 'blocked' })] }),
      answer({ robots: [robot({ status: 'unspecified', general_effect: 'unspecified' })] }),
      answer({ robots: [robot({ rules: undefined })] }),
      answer({ robots: [robot({ rules: [{ type: 'noindex', path: '/' }] })] }),
      answer({ robots: [robot({ rules: [{ type: 'disallow' }] })] }),
      answer({ robots: [robot({ rules_total: 0 })] }),
      answer({ robots: [robot({ rules_total: null })] }),
      answer({ robots: [robot({ operator: '' })] }),
      answer({ robots: [robot({ purpose: undefined })] }),
      answer({ robots: [robot({ previous: undefined })] }),
      answer({ robots: [robot({ previous: { status: 'allowed', general_effect: null } })] }),
      answer({ robots: [robot({ previous: { status: 'ok', general_effect: null, changed_on: '2026-12-01' } })] }),
      answer({ robots: [null] }),
    ]
    for (const d of bad) expect(parseAiCrawlerAccess(d).kind, JSON.stringify(d)).toBe('error')
  })
})
