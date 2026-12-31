import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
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
    for (const page of pages) assert.doesNotMatch(read(page), /<style|\sstyle=|<script(?![^>]*\bsrc=)|\son\w+=/)
    const headers = read('_headers')
    assert.match(headers, /default-src 'none'/)
    assert.doesNotMatch(headers, /unsafe-inline|https?:/)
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
