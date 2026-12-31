import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { handleSite } from './site.ts'
import * as entry from './worker.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PUBLIC = resolve(ROOT, 'apps/site/public')
const read = (name: string) => readFileSync(resolve(PUBLIC, name), 'utf8')
const assets = { fetch: async () => new Response('pagina', { headers: { 'Content-Type': 'text/html' } }) }
const ask = (url: string) => handleSite(new Request(url), assets)

describe('adresele site-ului de prezentare (decizia CI)', () => {
  it('adresele vechi ale aplicației duc la autentificarea din aplicație', async () => {
    for (const url of ['https://analyzator.ro/auth/login', 'https://analyzator.ro/auth/login/', 'https://www.analyzator.ro/login']) {
      const r = await ask(url)
      assert.equal(r.status, 301)
      assert.equal(r.headers.get('location'), 'https://app.analyzator.ro/login')
    }
  })

  it('vechiul dashboard, cu orice subpagină, duce la aplicație; o cale doar asemănătoare nu', async () => {
    for (const path of ['/dashboard', '/dashboard/', '/dashboard/brand/1?a=1']) {
      const r = await ask(`https://analyzator.ro${path}`)
      assert.equal(r.status, 301)
      assert.equal(r.headers.get('location'), 'https://app.analyzator.ro/')
    }
    assert.equal((await ask('https://analyzator.ro/dashboards')).status, 200)
  })

  it('www trimite la domeniul simplu, cu calea și parametrii păstrați', async () => {
    const r = await ask('https://www.analyzator.ro/pagina?a=1')
    assert.equal(r.status, 301)
    assert.equal(r.headers.get('location'), 'https://analyzator.ro/pagina?a=1')
  })

  it('http trimite la https', async () => {
    const r = await ask('http://analyzator.ro/?a=1')
    assert.equal(r.status, 301)
    assert.equal(r.headers.get('location'), 'https://analyzator.ro/?a=1')
  })

  it('doar domeniul public se indexează; adresa de probă nu', async () => {
    assert.equal((await ask('https://analyzator.ro/')).headers.get('x-robots-tag'), null)
    const probe = await ask('https://analyzator-site.example.workers.dev/')
    assert.equal(probe.headers.get('x-robots-tag'), 'noindex')
    assert.equal(await probe.text(), 'pagina')
  })

  it('modulul principal exportă doar handlerul (altfel Worker-ul nu pornește)', () => {
    assert.deepEqual(Object.keys(entry), ['default'])
  })
})

describe('paginile site-ului', () => {
  const pages = ['index.html', '404.html']

  it('nu cer nimic din afara site-ului, iar fișierele cerute există', () => {
    for (const page of pages) {
      const html = read(page)
      const loaded = [...html.matchAll(/<(?:script|img|iframe)\b[^>]*\bsrc="([^"]+)"/g), ...html.matchAll(/<link rel="(?!canonical)[^"]*" href="([^"]+)"/g)].map((m) => m[1]!)
      assert.ok(loaded.length > 0)
      for (const path of loaded) assert.ok(path.startsWith('/') && existsSync(resolve(PUBLIC, path.slice(1))), `${page}: ${path}`)
    }
    for (const [, path] of read('styles.css').matchAll(/url\(([^)]+)\)/g)) assert.ok(existsSync(resolve(PUBLIC, path!.slice(1))), path)
  })

  it('nu au stiluri sau scripturi în pagină: politica de securitate le-ar bloca', () => {
    for (const page of pages) assert.doesNotMatch(read(page), /<style|\sstyle=|<script(?![^>]*(?:\bsrc=|type="application\/ld\+json"))|\son\w+=/)
    const headers = read('_headers')
    assert.match(headers, /default-src 'none'/)
    assert.doesNotMatch(headers, /unsafe-/)
    // Singurele resurse din afară: statisticile Cloudflare (CI-2) și Google Analytics, după acord (CI-9).
    assert.deepEqual([...new Set([...headers.matchAll(/https?:\/\/[^\s;]+/g)].map((m) => m[0]))].sort(), [
      'https://*.analytics.google.com', 'https://*.google-analytics.com', 'https://cloudflareinsights.com',
      'https://static.cloudflareinsights.com', 'https://www.googletagmanager.com',
    ])
  })

  it('titlul aprobat, iar linkurile din pagină au unde să ducă', () => {
    const html = read('index.html')
    assert.match(html, /<title>Brand Intelligence pentru brandul tău \| Analyzator<\/title>/)
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(id), `#${id}`)
  })

  it('exemplele cu cifre spun că sunt din contul demo (decizia CI-3)', () => {
    const html = read('index.html')
    assert.match(html, /Exemplu din contul demo\. Brandul și competitorii sunt fictivi\./)
    assert.match(html, /Contul demo\. Brandul și cifrele sunt fictive\./)
  })

  it('datele structurate și llms.txt spun exact ce scrie pe pagină (decizia CI-8)', () => {
    const html = read('index.html')
    const text = (x: string) => x.replace(/<[^>]+>/g, '').trim()
    const faq = [...html.matchAll(/<summary>(.*?)<\/summary><p>(.*?)<\/p>/g)].map((m) => [text(m[1]!), text(m[2]!)])
    assert.equal(faq.length, 8)

    type Node = { '@type': string | string[]; '@id': string; mainEntity?: { name: string; acceptedAnswer: { text: string } }[]; description?: string }
    const graph = (JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1]!) as { '@graph': Node[] })['@graph']
    const page = graph.find((n) => n['@type'].includes('FAQPage'))!
    assert.deepEqual(page.mainEntity!.map((q) => [q.name, q.acceptedAnswer.text]), faq)
    const description = /name="description" content="([^"]+)"/.exec(html)![1]!
    assert.equal(graph.find((n) => n['@type'] === 'Service')!.description, description)

    const llms = read('llms.txt')
    assert.ok(llms.includes(description))
    for (const [q, a] of faq) assert.ok(llms.includes(`### ${q}\n\n${a}\n`), q)
    const visible = text(html.slice(html.indexOf('<main'))).replace(/\s+/g, ' ')
    const points = [...llms.matchAll(/^- \*\*.+?\*\*(?: \([^)]*\):)? (.+)$/gm)].map((m) => m[1]!)
    assert.equal(points.length, 13)
    for (const point of points) assert.ok(visible.includes(point), point)
  })

  it('motoarele de căutare și asistenții AI pot citi site-ul: robots.txt, sitemap, adresa canonică', () => {
    const robots = read('robots.txt')
    assert.match(robots, /^User-agent: \*\nAllow: \/$/m)
    assert.doesNotMatch(robots, /Disallow/)
    assert.match(robots, /^Sitemap: https:\/\/analyzator\.ro\/sitemap\.xml$/m)
    assert.match(read('sitemap.xml'), /<loc>https:\/\/analyzator\.ro\/<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/)
    const html = read('index.html')
    assert.match(html, /<link rel="canonical" href="https:\/\/analyzator\.ro\/">/)
    assert.doesNotMatch(html, /noindex/)
    assert.equal([...html.matchAll(/<h1\b/g)].length, 1)
  })

  it('Worker-ul leagă doar analyzator.ro și www, nu adresa aplicației (decizia CI-5)', () => {
    const active = readFileSync(resolve(ROOT, 'apps/site/wrangler.jsonc'), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')
    const config = JSON.parse(active) as { name: string; routes: { pattern: string; custom_domain: boolean }[] }
    assert.equal(config.name, 'analyzator-site')
    assert.deepEqual(config.routes, [
      { pattern: 'analyzator.ro', custom_domain: true },
      { pattern: 'www.analyzator.ro', custom_domain: true },
    ])
    assert.ok(readdirSync(PUBLIC).includes('404.html'))
  })
})

describe('Google Tag Manager și acordul pentru cookie-uri (decizia CI-9)', () => {
  type El = { tag: string; textContent: string; className: string; src?: string; children: El[]; click: () => void }

  /** Pagina, redusă la ce folosește consent.js. */
  function open(stored?: { choice: string; at: number }, cookie = '') {
    const store = new Map(stored ? [['analyzator-cookies', JSON.stringify(stored)]] : [])
    const written: string[] = []
    let reloads = 0
    const make = (tag: string): El => {
      const on: (() => void)[] = []
      const e = {
        tag, textContent: '', className: '', children: [] as El[],
        append: (...x: El[]) => { e.children.push(...x) }, setAttribute: () => {}, focus: () => {},
        addEventListener: (_: string, f: () => void) => { on.push(f) }, click: () => on.forEach((f) => f()),
        remove: () => { body.children = body.children.filter((c) => c !== e) },
      }
      return e
    }
    const body = make('body'), head = make('head'), settings = make('button')
    const window: { dataLayer?: ArrayLike<unknown>[] } = {}
    const context = {
      window, Date, JSON,
      location: { hostname: 'analyzator.ro', reload: () => { reloads++ } },
      localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } },
      document: {
        head, body, createElement: make, querySelectorAll: () => [settings],
        get cookie() { return cookie }, set cookie(v: string) { written.push(v) },
      },
      get dataLayer() { return window.dataLayer },
    }
    runInNewContext(read('consent.js'), context)
    const all = (e: El): El[] => [e, ...e.children.flatMap(all)]
    return {
      gtm: () => head.children.map((c) => c.src), banner: () => body.children.length === 1,
      press: (label: string) => all(body).find((e) => e.tag === 'button' && e.textContent === label)!.click(),
      settings, written, reloads: () => reloads,
      choice: () => (JSON.parse(store.get('analyzator-cookies') ?? 'null') as { choice: string } | null)?.choice,
      layer: () => Array.from(window.dataLayer!, (x) => JSON.parse(JSON.stringify(Array.from(x).length ? Array.from(x) : x)) as unknown),
    }
  }
  const URL_GTM = 'https://www.googletagmanager.com/gtm.js?id=GTM-TMJBTJGW'
  const DAY = 86_400_000

  it('codul e în <head>, pe toate paginile, cu butonul de schimbare a alegerii', () => {
    for (const page of readdirSync(PUBLIC).filter((f) => f.endsWith('.html'))) {
      const html = read(page)
      assert.match(html.slice(0, html.indexOf('</head>')), /<script src="\/consent\.js" defer><\/script>/, page)
      assert.match(html, /data-cookies/, page)
    }
  })

  it('la prima vizită: banner, totul refuzat, nicio cerere spre Google', () => {
    const p = open()
    assert.equal(p.banner(), true)
    assert.deepEqual(p.gtm(), [])
    assert.deepEqual(p.layer(), [['consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' }]])
  })

  it('„Refuz” ține minte alegerea și nu încarcă nimic', () => {
    const p = open()
    p.press('Refuz')
    assert.deepEqual([p.banner(), p.gtm(), p.choice(), p.reloads()], [false, [], 'no', 0])
    assert.equal(open({ choice: 'no', at: Date.now() }).banner(), false)
  })

  it('„Accept” permite doar statisticile, apoi încarcă GTM o singură dată', () => {
    const p = open()
    p.press('Accept')
    assert.deepEqual([p.banner(), p.gtm(), p.choice()], [false, [URL_GTM], 'yes'])
    assert.deepEqual(p.layer()[1], ['consent', 'update', { analytics_storage: 'granted' }])
    p.settings.click()
    p.press('Accept')
    assert.deepEqual(p.gtm(), [URL_GTM])
  })

  it('alegerea se cere din nou după 6 luni', () => {
    assert.deepEqual(open({ choice: 'yes', at: Date.now() - 179 * DAY }).gtm(), [URL_GTM])
    const old = open({ choice: 'yes', at: Date.now() - 181 * DAY })
    assert.deepEqual([old.banner(), old.gtm()], [true, []])
  })

  it('retragerea acordului șterge cookie-urile Google Analytics și oprește containerul', () => {
    const p = open({ choice: 'yes', at: Date.now() }, '_ga=1; _ga_ZP7LMTXQGR=2; alt=3')
    p.settings.click()
    p.press('Refuz')
    assert.equal(p.reloads(), 1)
    assert.equal(p.choice(), 'no')
    assert.ok(p.written.includes('_ga=; path=/; max-age=0; domain=.analyzator.ro'))
    assert.ok(p.written.some((c) => c.startsWith('_ga_ZP7LMTXQGR=')))
    assert.ok(!p.written.some((c) => c.startsWith('alt=')))
  })
})
