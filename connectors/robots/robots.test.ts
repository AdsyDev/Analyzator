import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { collectRobots, loadCrawlers, parseCrawlers, ROBOTS_SOURCE, type Crawler } from './collect-core.ts'
import { fetchRobots, isPrivateAddress, publicHost, RobotsFetchError, ROBOTS_MAX_BYTES, ROBOTS_MAX_REDIRECTS } from './fetch.ts'
import { parseRobots, rulesFor, RULES_MAX, PATH_MAX } from './parse.ts'
import { fakeFetch, FakeDb, type FakeResponse } from '../shared/test-helpers.ts'

// Fișierele robots.txt de aici sunt scrise pentru teste; niciunul nu e al unui site real.

const T1 = '10000000-0000-0000-0000-000000000001'
const T2 = '10000000-0000-0000-0000-000000000002'
const B1 = '20000000-0000-0000-0000-000000000011'
const B2 = '20000000-0000-0000-0000-000000000012'
const B3 = '20000000-0000-0000-0000-000000000021'
const NOW = new Date('2026-12-08T22:30:00Z') // 9 decembrie, 00:30 în București
const publicLookup = async () => ['93.184.216.34']
const CRAWLERS: Crawler[] = [
  { robot: 'GPTBot', operator: 'OpenAI', purpose: 'pentru antrenare' },
  { robot: 'ClaudeBot', operator: 'Anthropic', purpose: null },
  { robot: 'PerplexityBot', operator: 'Perplexity', purpose: null },
]

describe('parseRobots', () => {
  test('grupuri, comentarii, majuscule, BOM și sfârșituri de linie diferite', () => {
    const groups = parseRobots('﻿# comentariu\r\nUser-Agent: GPTBot # antrenare\r\nDISALLOW: /\r\n\r\nuser-agent: *\rAllow: /blog\nDisallow: /cont # privat\n')
    assert.deepEqual(groups, [
      { agents: ['gptbot'], rules: [{ type: 'disallow', path: '/' }] },
      { agents: ['*'], rules: [{ type: 'allow', path: '/blog' }, { type: 'disallow', path: '/cont' }] },
    ])
  })

  test('mai multe linii User-agent la rând formează un singur grup; după o regulă începe altul', () => {
    const groups = parseRobots('User-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /\nUser-agent: PerplexityBot\nDisallow:\n')
    assert.equal(groups.length, 2)
    assert.deepEqual(groups[0]!.agents, ['gptbot', 'claudebot'])
    assert.deepEqual(groups[1], { agents: ['perplexitybot'], rules: [{ type: 'disallow', path: '' }] })
  })

  test('liniile din afara protocolului nu închid grupul (RFC 9309) și nu devin reguli', () => {
    const groups = parseRobots('User-agent: GPTBot\nCrawl-delay: 10\nUser-agent: ClaudeBot\nSitemap: https://exemplu.ro/sitemap.xml\nDisallow: /\nHost: exemplu.ro\nAllow: /a\n')
    assert.deepEqual(groups, [{ agents: ['gptbot', 'claudebot'], rules: [{ type: 'disallow', path: '/' }, { type: 'allow', path: '/a' }] }])
  })

  test('o regulă dinaintea oricărui User-agent nu ține de niciun grup; liniile fără două puncte se ignoră', () => {
    assert.deepEqual(parseRobots('Disallow: /\nceva fără sens\nUser-agent: *\nAllow: /\n'), [{ agents: ['*'], rules: [{ type: 'allow', path: '/' }] }])
    assert.deepEqual(parseRobots(''), [])
  })
})

describe('rulesFor', () => {
  const groups = parseRobots(['User-agent: *', 'Disallow: /cont', '', 'User-agent: GPTBot/1.0', 'Disallow: /', '', 'User-agent: gptbot', 'Allow: /blog', 'Disallow: /', '', 'User-agent: Google', 'Disallow: /'].join('\n'))

  test('robot numit: regulile grupurilor lui, adunate și fără dubluri; grupul general nu i se mai aplică', () => {
    assert.deepEqual(rulesFor(groups, 'GPTBot'), { scope: 'robot', rules: [{ type: 'disallow', path: '/' }, { type: 'allow', path: '/blog' }], total: 2 })
  })

  test('robot nenumit: regulile grupului general', () => {
    assert.deepEqual(rulesFor(groups, 'ClaudeBot'), { scope: 'general', rules: [{ type: 'disallow', path: '/cont' }], total: 1 })
  })

  test('un nume apropiat nu e același robot: grupul „Google” nu se aplică lui Google-Extended', () => {
    assert.equal(rulesFor(groups, 'Google-Extended').scope, 'general')
    assert.equal(rulesFor(parseRobots('User-agent: Google-Extended\nDisallow: /\n'), 'Google-Extended').scope, 'robot')
    assert.equal(rulesFor(parseRobots('User-agent: GPTBot-News\nDisallow: /\n'), 'GPTBot').scope, 'none')
  })

  test('fără niciun grup care să se aplice: nimic', () => {
    assert.deepEqual(rulesFor(parseRobots('User-agent: Googlebot\nDisallow: /\n'), 'GPTBot'), { scope: 'none', rules: [], total: 0 })
    assert.deepEqual(rulesFor([], 'GPTBot'), { scope: 'none', rules: [], total: 0 })
  })

  test('grupul robotului fără nicio regulă rămâne grupul lui (nu trece la regula generală)', () => {
    assert.deepEqual(rulesFor(parseRobots('User-agent: *\nDisallow: /\nUser-agent: GPTBot\nUser-agent: Alt\n'), 'GPTBot'), { scope: 'robot', rules: [], total: 0 })
  })

  test('peste limită: se păstrează sigur regulile care hotărăsc starea, în ordinea din fișier, și numărul total', () => {
    const lines = ['User-agent: GPTBot', ...Array.from({ length: 150 }, (_, i) => `Disallow: /p${i}`), 'Disallow: /', 'Allow: /deschis']
    const out = rulesFor(parseRobots(lines.join('\n')), 'GPTBot')
    assert.equal(out.total, 152)
    assert.equal(out.rules.length, RULES_MAX)
    assert.deepEqual(out.rules.slice(-2), [{ type: 'disallow', path: '/' }, { type: 'allow', path: '/deschis' }])
    assert.deepEqual(out.rules[0], { type: 'disallow', path: '/p0' })
    assert.deepEqual(out.rules[97], { type: 'disallow', path: '/p97' })
  })

  test('o cale foarte lungă se scurtează', () => {
    const out = rulesFor(parseRobots(`User-agent: *\nDisallow: /${'a'.repeat(2000)}\n`), 'GPTBot')
    assert.equal(out.rules[0]!.path.length, PATH_MAX)
  })
})

describe('adresa citită', () => {
  test('publicHost: doar nume de domeniu publice', () => {
    assert.equal(publicHost(' Exemplu.RO. '), 'exemplu.ro')
    assert.equal(publicHost('www.xn--exemplu-9za.ro'), 'www.xn--exemplu-9za.ro')
    for (const bad of ['', 'localhost', 'intern', '10.0.0.1', '[::1]', 'exemplu.ro/cale', 'https://exemplu.ro', 'exemplu.ro:8080', 'user@exemplu.ro', 'server.local', 'api.internal', 'a b.ro', '-x.ro']) {
      assert.equal(publicHost(bad), null, bad)
    }
  })

  test('isPrivateAddress: bucla locală, rețelele private, link-local, CGNAT și adresele mapate', () => {
    for (const a of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fc00::1', 'fd12::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:7f00:1', 'ceva']) {
      assert.equal(isPrivateAddress(a), true, a)
    }
    for (const a of ['93.184.216.34', '172.32.0.1', '100.128.0.1', '8.8.8.8', '2a00:1450:4001::1', '::ffff:8.8.8.8']) assert.equal(isPrivateAddress(a), false, a)
  })
})

describe('fetchRobots', () => {
  const run = (responses: FakeResponse[] | ((url: string, i: number) => FakeResponse), domain = 'exemplu.ro', lookup: (h: string) => Promise<string[]> = publicLookup) => {
    const f = fakeFetch(responses)
    return { f, result: fetchRobots(domain, { fetch: f.fetch, lookup }) }
  }
  const fails = async (p: Promise<unknown>, code: string, httpStatus: number | null = null) => {
    await assert.rejects(p, (err: unknown) => {
      assert.ok(err instanceof RobotsFetchError, String(err))
      assert.equal(err.code, code)
      assert.equal(err.httpStatus, httpStatus)
      return true
    })
  }

  test('200: textul fișierului, de la https://<domeniu>/robots.txt, fără urmarea automată a redirecționărilor', async () => {
    const { f, result } = run([{ status: 200, body: 'User-agent: *\nDisallow:\n' }], ' Exemplu.RO ')
    assert.deepEqual(await result, { status: 200, url: 'https://exemplu.ro/robots.txt', text: 'User-agent: *\nDisallow:\n', truncated: false })
    assert.equal(f.calls.length, 1)
    assert.equal(f.calls[0]!.url, 'https://exemplu.ro/robots.txt')
    assert.equal(f.calls[0]!.init?.redirect, 'manual')
  })

  test('404 și 410: site-ul nu are fișier (nu e o eroare)', async () => {
    assert.deepEqual(await run([{ status: 404, body: '<html>Not found</html>' }]).result, { status: 404, url: 'https://exemplu.ro/robots.txt' })
    assert.deepEqual(await run([{ status: 410 }]).result, { status: 410, url: 'https://exemplu.ro/robots.txt' })
  })

  test('alt răspuns e o eroare, cu codul lui: nu știm ce spune fișierul', async () => {
    await fails(run([{ status: 403, body: 'Forbidden' }]).result, 'http_error', 403)
    await fails(run([{ status: 503 }]).result, 'http_error', 503)
    await fails(run([{ status: 429 }]).result, 'http_error', 429)
    await fails(run([{ status: 500, body: 'User-agent: *\nDisallow:\n' }]).result, 'http_error', 500)
  })

  test('o pagină HTML cu 200 nu e un robots.txt', async () => {
    await fails(run([{ status: 200, body: '\n<!DOCTYPE html><html><body>Verificăm browserul…</body></html>' }]).result, 'not_text', 200)
    await fails(run([{ status: 200, body: '<html lang="ro">' }]).result, 'not_text', 200)
  })

  test('eroare de rețea sau domeniu de nerezolvat: de neatins', async () => {
    await fails(run([new Error('ECONNRESET')]).result, 'unreachable')
    const dead = run([], 'exemplu.ro', async () => { throw new Error('ENOTFOUND') })
    await fails(dead.result, 'unreachable')
    assert.equal(dead.f.calls.length, 0)
    await fails(run([], 'exemplu.ro', async () => []).result, 'unreachable')
  })

  test('domeniu nevalid sau adresă privată: nicio cerere', async () => {
    for (const bad of ['localhost', '127.0.0.1', 'exemplu.ro/x', 'server.internal']) {
      const r = run([], bad)
      await fails(r.result, 'domain_invalid')
      assert.equal(r.f.calls.length, 0)
    }
    const internal = run([], 'exemplu.ro', async () => ['93.184.216.34', '10.0.0.5'])
    await fails(internal.result, 'host_not_public')
    assert.equal(internal.f.calls.length, 0)
  })

  test('redirecționările se urmează manual; fiecare adresă nouă e verificată', async () => {
    const seen: string[] = []
    const ok = run([{ status: 301, headers: { location: 'https://www.exemplu.ro/robots.txt' } }, { status: 302, headers: { location: '/robots-nou.txt' } }, { status: 200, body: 'User-agent: *\n' }], 'exemplu.ro', async (h) => {
      seen.push(h)
      return ['93.184.216.34']
    })
    assert.deepEqual(await ok.result, { status: 200, url: 'https://www.exemplu.ro/robots-nou.txt', text: 'User-agent: *\n', truncated: false })
    assert.deepEqual(seen, ['exemplu.ro', 'www.exemplu.ro', 'www.exemplu.ro'])

    for (const location of ['http://exemplu.ro/robots.txt', 'https://127.0.0.1/robots.txt', 'https://exemplu.ro:8443/robots.txt', 'https://u:p@exemplu.ro/robots.txt', 'ftp://exemplu.ro/robots.txt', 'https://server.internal/robots.txt']) {
      const r = run([{ status: 301, headers: { location } }])
      await fails(r.result, 'redirect_invalid')
      assert.equal(r.f.calls.length, 1, location)
    }
    await fails(run([{ status: 301 }]).result, 'redirect_invalid')
    // Gazda redirecționării duce într-o rețea privată: nu se face cererea.
    const hop = run([{ status: 301, headers: { location: 'https://intern.exemplu.ro/robots.txt' } }], 'exemplu.ro', async (h) => (h === 'exemplu.ro' ? ['93.184.216.34'] : ['192.168.0.10']))
    await fails(hop.result, 'host_not_public')
    assert.equal(hop.f.calls.length, 1)
  })

  test('cel mult cinci redirecționări', async () => {
    const loop = run(() => ({ status: 302, headers: { location: 'https://exemplu.ro/robots.txt' } }))
    await fails(loop.result, 'too_many_redirects')
    assert.equal(loop.f.calls.length, ROBOTS_MAX_REDIRECTS + 1)
  })

  test('un fișier uriaș se citește doar până la limită', async () => {
    const big = `User-agent: *\nDisallow: /a\n${'#'.repeat(ROBOTS_MAX_BYTES + 5000)}`
    const out = await run([{ status: 200, body: big }]).result
    assert.equal(out.status, 200)
    if (out.status !== 200) return
    assert.equal(out.truncated, true)
    assert.equal(Buffer.byteLength(out.text), ROBOTS_MAX_BYTES)
  })
})

describe('configurarea roboților', () => {
  test('crawlers.json: lista din repo e validă și are roboții din machetă', () => {
    assert.deepEqual(loadCrawlers().map((c) => c.robot), ['GPTBot', 'OAI-SearchBot', 'Google-Extended', 'ClaudeBot', 'PerplexityBot'])
  })

  test('un robot scris de două ori sau un nume care nu e token e refuzat', () => {
    assert.throws(() => parseCrawlers({ version: '1', crawlers: [{ robot: 'GPTBot', operator: 'OpenAI', purpose: null }, { robot: 'gptbot', operator: 'OpenAI', purpose: null }] }), /de două ori/)
    assert.throws(() => parseCrawlers({ version: '1', crawlers: [{ robot: 'GPT Bot', operator: 'OpenAI', purpose: null }] }))
    assert.throws(() => parseCrawlers({ version: '1', crawlers: [] }))
    assert.throws(() => parseCrawlers({ version: '1', crawlers: [{ robot: 'GPTBot', operator: ' ', purpose: null }] }))
  })
})

describe('collectRobots', () => {
  const brand = (id: string, tenant: string, domain: string | null, status = 'active') => ({ id, tenant_id: tenant, domain, status })
  const setup = (brands: Array<Record<string, unknown>>, respond: (url: string, i: number) => FakeResponse, existing: Array<Record<string, unknown>> = []) => {
    const db = new FakeDb({ brands, ai_crawler_access: existing, sync_runs: [] })
    const f = fakeFetch(respond)
    return { db, f, deps: { db, fetch: f.fetch, lookup: publicLookup, now: () => NOW, crawlers: CRAWLERS } }
  }
  const ROBOTS = 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /cont\n'

  test('scrie câte un rând pe robot, cu regulile care i se aplică, ziua din București și rularea în sync_runs', async () => {
    const { db, deps } = setup([brand(B1, T1, 'exemplu.ro')], () => ({ status: 200, body: ROBOTS }))
    const [o] = await collectRobots(deps)
    assert.deepEqual({ status: o!.status, http_status: o!.http_status, rows_written: o!.rows_written, errors: o!.errors }, { status: 'succeeded', http_status: 200, rows_written: 3, errors: [] })

    const rows = db.tables.ai_crawler_access!
    assert.deepEqual(rows.map((r) => [r.robot, r.position, r.rule_scope, r.rules, r.rules_total]), [
      ['GPTBot', 1, 'robot', [{ type: 'disallow', path: '/' }], 1],
      ['ClaudeBot', 2, 'general', [{ type: 'disallow', path: '/cont' }], 1],
      ['PerplexityBot', 3, 'general', [{ type: 'disallow', path: '/cont' }], 1],
    ])
    for (const r of rows) {
      assert.equal(r.tenant_id, T1)
      assert.equal(r.brand_id, B1)
      assert.equal(r.checked_on, '2026-12-09')
      assert.equal(r.robots_url, 'https://exemplu.ro/robots.txt')
      assert.equal(r.http_status, 200)
      assert.match(String(r.payload_hash), /^[0-9a-f]{64}$/)
      // Starea nu se hotărăște în colector: o calculează baza de date din reguli.
      assert.equal('status' in r, false)
    }
    assert.deepEqual([rows[0]!.operator, rows[0]!.purpose, rows[1]!.purpose], ['OpenAI', 'pentru antrenare', null])

    const [run] = db.tables.sync_runs!
    assert.equal(run!.source, ROBOTS_SOURCE)
    assert.equal(run!.source_connection_id, null)
    assert.deepEqual([run!.tenant_id, run!.brand_id, run!.period_start, run!.period_end, run!.status, run!.rows_written], [T1, B1, '2026-12-09', '2026-12-09', 'succeeded', 3])
    assert.equal(rows[0]!.sync_run_id, run!.id)
  })

  test('a doua rulare din aceeași zi rescrie aceleași rânduri (idempotent); altă zi adaugă istoric', async () => {
    const { db, deps } = setup([brand(B1, T1, 'exemplu.ro')], (_, i) => ({ status: 200, body: i === 0 ? ROBOTS : 'User-agent: GPTBot\nAllow: /\n' }))
    await collectRobots(deps)
    await collectRobots(deps)
    assert.equal(db.tables.ai_crawler_access!.length, 3)
    assert.deepEqual(db.tables.ai_crawler_access![0]!.rules, [{ type: 'allow', path: '/' }])
    assert.equal(db.tables.ai_crawler_access![1]!.rule_scope, 'none')
    await collectRobots({ ...deps, now: () => new Date('2026-12-15T08:00:00Z') })
    assert.equal(db.tables.ai_crawler_access!.length, 6)
    assert.equal(db.tables.sync_runs!.length, 3)
  })

  test('site fără robots.txt: rânduri fără niciun grup, cu răspunsul 404; rularea e reușită', async () => {
    const { db, deps } = setup([brand(B1, T1, 'exemplu.ro')], () => ({ status: 404 }))
    const [o] = await collectRobots(deps)
    assert.deepEqual([o!.status, o!.http_status, o!.rows_written], ['succeeded', 404, 3])
    for (const r of db.tables.ai_crawler_access!) assert.deepEqual([r.rule_scope, r.rules, r.rules_total, r.http_status], ['none', [], 0, 404])
  })

  test('fișier necitit: rulare eșuată, cu motivul, și niciun rând (nici „permis”, nici „blocat”)', async () => {
    const old = { tenant_id: T1, brand_id: B1, robot: 'GPTBot', checked_on: '2026-12-02', rule_scope: 'robot', rules: [] }
    const { db, deps } = setup([brand(B1, T1, 'exemplu.ro')], () => ({ status: 503 }), [old])
    const [o] = await collectRobots(deps)
    assert.deepEqual([o!.status, o!.http_status, o!.rows_written], ['failed', 503, 0])
    assert.deepEqual(o!.errors.map((e) => [e.code, e.status]), [['http_error', 503]])
    // Citirea mai veche rămâne neatinsă.
    assert.deepEqual(db.tables.ai_crawler_access, [old])
    const [run] = db.tables.sync_runs!
    assert.deepEqual([run!.status, run!.rows_written], ['failed', 0])
    assert.equal((run!.errors as Array<{ code: string }>)[0]!.code, 'http_error')
  })

  test('brandul fără domeniu e sărit fără rulare; unul eșuat nu le oprește pe celelalte; fiecare rând rămâne la clientul lui', async () => {
    const { db, f, deps } = setup(
      [brand(B3, T2, 'alt-client.ro'), brand(B1, T1, 'exemplu.ro'), brand(B2, T1, '  ')],
      (url) => (url.includes('alt-client') ? { status: 200, body: 'User-agent: *\nDisallow: /\n' } : new Error('timeout')),
    )
    const outcomes = await collectRobots(deps)
    assert.deepEqual(outcomes.map((o) => [o.brand_id, o.status]), [[B1, 'failed'], [B2, 'not_configured'], [B3, 'succeeded']])
    assert.equal(outcomes[0]!.errors[0]!.code, 'unreachable')
    assert.equal(f.calls.length, 2)
    assert.equal(db.tables.sync_runs!.length, 2)
    assert.equal(db.tables.ai_crawler_access!.length, 3)
    for (const r of db.tables.ai_crawler_access!) assert.deepEqual([r.tenant_id, r.brand_id, r.rule_scope], [T2, B3, 'general'])
  })

  test('--brand: doar brandul cerut; un ID care nu e UUID e refuzat înainte de orice citire', async () => {
    const { db, f, deps } = setup([brand(B1, T1, 'exemplu.ro'), brand(B3, T2, 'alt-client.ro')], () => ({ status: 200, body: ROBOTS }))
    const outcomes = await collectRobots(deps, { brandId: B3 })
    assert.deepEqual(outcomes.map((o) => o.brand_id), [B3])
    assert.deepEqual(f.calls.map((c) => c.url), ['https://alt-client.ro/robots.txt'])
    const readsBefore = db.log.filter((l) => l.op === 'select').length
    await assert.rejects(collectRobots(deps, { brandId: "x' or 1=1" }), /brand invalid/)
    assert.equal(db.log.filter((l) => l.op === 'select').length, readsBefore)
  })

  test('brandul unui client demonstrativ nu se citește: fără cerere pe internet, fără rulare (decizia CA)', async () => {
    const { db, f, deps } = setup([brand(B1, T1, 'exemplu.ro'), brand(B3, T2, 'cont-demo.example')], () => ({ status: 200, body: ROBOTS }))
    db.tables.tenants = [{ id: T2, is_demo: true }, { id: T1, is_demo: false }]
    const outcomes = await collectRobots(deps)
    assert.deepEqual(outcomes.map((o) => [o.brand_id, o.status]), [[B1, 'succeeded'], [B3, 'not_configured']])
    assert.match(outcomes[1]!.reason ?? '', /demonstrativ/)
    assert.deepEqual(f.calls.map((c) => c.url), ['https://exemplu.ro/robots.txt'])
    assert.equal(db.tables.sync_runs!.length, 1)
    for (const r of db.tables.ai_crawler_access!) assert.equal(r.brand_id, B1)
  })

  test('brandurile inactive nu se citesc', async () => {
    const { f, deps } = setup([brand(B1, T1, 'exemplu.ro', 'archived')], () => ({ status: 200, body: ROBOTS }))
    assert.deepEqual(await collectRobots(deps), [])
    assert.equal(f.calls.length, 0)
  })

  test('un răspuns al bazei pentru alt client oprește rularea brandului, fără rânduri scrise ca reușite', async () => {
    const { db, deps } = setup([brand(B1, T1, 'exemplu.ro')], () => ({ status: 200, body: ROBOTS }))
    db.upsert = async () => CRAWLERS.map((c) => ({ tenant_id: T2, brand_id: B1, robot: c.robot })) as never
    const [o] = await collectRobots(deps)
    assert.equal(o!.status, 'failed')
    assert.equal(o!.errors[0]!.code, 'exception')
    assert.match(o!.errors[0]!.message, /alt tenant/)
  })
})
