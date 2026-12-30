import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { FOUND_CACHE, serveAsset } from './assets.ts'
import * as entry from './worker.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const URL_CSS = 'https://app.example/assets/index-abc.css'
const answering = (r: Response, seen: Request[] = []) => ({ fetch: async (q: Request) => (seen.push(q), r) })

describe('fișierele aplicației web (decizia CH)', () => {
  it('fișierul găsit se păstrează un an, cu tipul și conținutul lui', async () => {
    const r = await serveAsset(new Request(URL_CSS), answering(new Response('a{}', { headers: { 'Content-Type': 'text/css', 'Cache-Control': 'public, max-age=0, must-revalidate' } })))
    assert.equal(r.status, 200)
    assert.equal(r.headers.get('content-type'), 'text/css')
    assert.equal(r.headers.get('cache-control'), FOUND_CACHE)
    assert.equal(await r.text(), 'a{}')
  })

  it('fișierul lipsă dă 404 și nu se păstrează, deși fallback-ul de SPA răspunde cu index.html și 200', async () => {
    const r = await serveAsset(new Request(URL_CSS), answering(new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } })))
    assert.equal(r.status, 404)
    assert.equal(r.headers.get('cache-control'), 'no-store')
    assert.doesNotMatch(await r.text(), /doctype/)
  })

  it('o eroare a serverului rămâne eroare și nu se păstrează', async () => {
    const r = await serveAsset(new Request(URL_CSS), answering(new Response('x', { status: 503 })))
    assert.equal(r.status, 503)
    assert.equal(r.headers.get('cache-control'), 'no-store')
  })

  it('cererea nu e condiționată: un index.html păstrat greșit nu poate fi confirmat cu 304', async () => {
    const seen: Request[] = []
    await serveAsset(new Request(URL_CSS, { headers: { 'If-None-Match': '"x"', 'If-Modified-Since': 'Wed, 30 Dec 2026 09:00:00 GMT' } }), answering(new Response('a{}'), seen))
    assert.equal(seen[0]?.headers.get('if-none-match'), null)
    assert.equal(seen[0]?.headers.get('if-modified-since'), null)
  })

  it('modulul principal exportă doar handlerul (altfel Worker-ul nu pornește)', () => {
    assert.deepEqual(Object.keys(entry), ['default'])
  })

  it('configurația: Worker-ul primește /assets/, iar _headers nu mai pune „immutable” pe orice răspuns', () => {
    const config = readFileSync(resolve(ROOT, 'wrangler.jsonc'), 'utf8')
    assert.match(config, /"main": "\.\/server\/web\/worker\.ts"/)
    assert.match(config, /"run_worker_first": \["\/assets\/\*"\]/)
    assert.match(config, /"binding": "ASSETS"/)
    assert.doesNotMatch(readFileSync(resolve(ROOT, 'apps/web/public/_headers'), 'utf8'), /immutable/)
  })
})
