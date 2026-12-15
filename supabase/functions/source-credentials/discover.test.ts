import { test, describe, before } from 'node:test'
import assert from 'node:assert/strict'
import { discover, GA4_ACCOUNTS_URL, GOOGLE_TOKEN_URL, GSC_SITES_URL, SERANKING_SITES_URL, SEVISIBLE_PROJECTS_URL } from './discover.ts'

// Răspunsurile de test sunt construite după documentația fiecărui API („derivat din documentație, neconfirmat”).
const NOW = new Date('2026-10-12T10:00:00Z')
let serviceAccount = ''
let publicKey: import('node:crypto').webcrypto.CryptoKey

before(async () => {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
  publicKey = pair.publicKey
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))
  let bin = ''
  for (const b of der) bin += String.fromCharCode(b)
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(bin).replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----\n`
  serviceAccount = JSON.stringify({ type: 'service_account', client_email: 'analyzator@proiect.iam.gserviceaccount.com', private_key: pem, token_uri: 'https://evil.example/token' })
})

type Call = { url: string; init?: RequestInit }
function fakeFetch(routes: Record<string, (call: Call) => Response | Promise<Response>>) {
  const calls: Call[] = []
  const fetch = async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    const key = Object.keys(routes).find((k) => url.startsWith(k))
    if (!key) throw new Error(`neașteptat: ${url}`)
    return routes[key]!({ url, init })
  }
  return { fetch, calls }
}
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status })

/** Endpointul de token Google: verifică semnătura JWT cu cheia publică și scope-ul cerut. */
async function googleToken(call: Call, scope: string): Promise<Response> {
  const assertion = new URLSearchParams(String(call.init?.body)).get('assertion') ?? ''
  const [h, p, s] = assertion.split('.')
  const dec = (x: string) => Uint8Array.from(atob(x.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((x.length + 3) % 4)), (c) => c.charCodeAt(0))
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', publicKey, dec(s!), new TextEncoder().encode(`${h}.${p}`))
  const claims = JSON.parse(new TextDecoder().decode(dec(p!))) as { iss: string; scope: string; aud: string; exp: number; iat: number }
  assert.ok(ok, 'semnătura JWT e validă')
  assert.equal(claims.iss, 'analyzator@proiect.iam.gserviceaccount.com')
  assert.equal(claims.aud, GOOGLE_TOKEN_URL, 'audiența e adresa fixă Google, nu token_uri din cheie')
  assert.equal(claims.scope, scope)
  assert.equal(claims.exp - claims.iat, 3600)
  return json({ access_token: 'ya29.acces', expires_in: 3600 })
}

describe('Google: proprietăți GA4 și site-uri Search Console', () => {
  test('GA4: proprietățile din toate conturile, cu paginare; tokenul de acces doar la Google', async () => {
    const { fetch, calls } = fakeFetch({
      [GOOGLE_TOKEN_URL]: (c) => googleToken(c, 'https://www.googleapis.com/auth/analytics.readonly'),
      [GA4_ACCOUNTS_URL]: (c) =>
        c.url.includes('pageToken=p2')
          ? json({ accountSummaries: [{ displayName: 'STADA', propertySummaries: [{ property: 'properties/222', displayName: 'Proenzi' }] }] })
          : json({ accountSummaries: [{ displayName: 'STADA', propertySummaries: [{ property: 'properties/111', displayName: 'Minimartieni' }, { property: 'gresit' }] }], nextPageToken: 'p2' }),
    })
    const r = await discover('ga4', serviceAccount, fetch, NOW)
    assert.deepEqual(r, { ok: true, truncated: false, accounts: [{ id: '111', name: 'Minimartieni', detail: 'STADA' }, { id: '222', name: 'Proenzi', detail: 'STADA' }] })
    assert.ok(calls.every((c) => !c.url.includes('evil.example')))
    assert.equal((calls[1]!.init?.headers as Record<string, string>).Authorization, 'Bearer ya29.acces')
  })

  test('GA4: Admin API neactivat → mesaj care spune ce API trebuie activat', async () => {
    const { fetch } = fakeFetch({
      [GOOGLE_TOKEN_URL]: (c) => googleToken(c, 'https://www.googleapis.com/auth/analytics.readonly'),
      [GA4_ACCOUNTS_URL]: () => json({ error: { code: 403, message: 'Google Analytics Admin API has not been used in project 123456789012 before or it is disabled.', status: 'PERMISSION_DENIED', details: [{ reason: 'SERVICE_DISABLED', metadata: { consumer: 'projects/123456789012' } }] } }, 403),
    })
    const r = await discover('ga4', serviceAccount, fetch, NOW)
    assert.equal(r.ok, false)
    assert.ok(!r.ok && r.reason === 'api_disabled' && r.message.includes('Google Analytics Admin API'))
    assert.ok(!r.ok && r.message.includes('proiectul nr. 123456789012'))
  })

  test('Search Console: site-urile verificate, fără cele neverificate', async () => {
    const { fetch } = fakeFetch({
      [GOOGLE_TOKEN_URL]: (c) => googleToken(c, 'https://www.googleapis.com/auth/webmasters.readonly'),
      [GSC_SITES_URL]: () => json({ siteEntry: [{ siteUrl: 'sc-domain:minimartieni.ro', permissionLevel: 'siteRestrictedUser' }, { siteUrl: 'https://x.ro/', permissionLevel: 'siteUnverifiedUser' }] }),
    })
    const r = await discover('gsc', serviceAccount, fetch, NOW)
    assert.deepEqual(r, { ok: true, truncated: false, accounts: [{ id: 'sc-domain:minimartieni.ro', name: 'sc-domain:minimartieni.ro', detail: 'Domain property' }] })
  })

  test('cheia refuzată la schimbul de token → invalid, fără alte cereri', async () => {
    const { fetch, calls } = fakeFetch({ [GOOGLE_TOKEN_URL]: () => json({ error: 'invalid_grant' }, 400) })
    const r = await discover('gsc', serviceAccount, fetch, NOW)
    assert.ok(!r.ok && r.reason === 'invalid')
    assert.equal(calls.length, 1)
  })

  test('o cheie care nu e service account → invalid, fără nicio cerere', async () => {
    const { fetch, calls } = fakeFetch({})
    const r = await discover('ga4', '{"web":{}}', fetch, NOW)
    assert.ok(!r.ok && r.reason === 'invalid')
    assert.equal(calls.length, 0)
  })
})

describe('Planable, Meta', () => {
  test('Planable: workspace-urile tokenului', async () => {
    const { fetch } = fakeFetch({ 'https://api.planable.io/api/v1/workspaces': () => json({ data: [{ id: 'ws1', name: 'Minimartieni', timezone: 'Europe/Bucharest' }, { name: 'fără id' }] }) })
    assert.deepEqual(await discover('planable', 'pln_x', fetch, NOW), { ok: true, truncated: false, accounts: [{ id: 'ws1', name: 'Minimartieni', detail: 'Europe/Bucharest' }] })
  })

  test('Planable 401 → token refuzat', async () => {
    const { fetch } = fakeFetch({ 'https://api.planable.io/': () => json({ error: { code: 'UNAUTHORIZED' } }, 401) })
    const r = await discover('planable', 'pln_x', fetch, NOW)
    assert.ok(!r.ok && r.reason === 'invalid')
  })

  test('Meta: conturile de ads, cu paginare doar pe Graph API', async () => {
    const { fetch, calls } = fakeFetch({
      'https://graph.facebook.com/v26.0/me/adaccounts': () => json({ data: [{ id: 'act_1', name: 'Minimartieni RO', currency: 'RON' }], paging: { next: 'https://graph.facebook.com/v26.0/me/adaccounts?after=x' } }),
    })
    const r = await discover('meta_ads', 'EAAG', fetch, NOW)
    assert.ok(r.ok)
    assert.deepEqual(r.ok && r.accounts[0], { id: 'act_1', name: 'Minimartieni RO', detail: 'RON' })
    assert.equal(calls.length, 5, 'plafonul de pagini')
    assert.ok(r.ok && r.truncated)
  })

  test('Meta: o pagină „next” spre altă adresă nu se urmează (tokenul nu pleacă)', async () => {
    const { fetch, calls } = fakeFetch({
      'https://graph.facebook.com/': () => json({ data: [{ id: 'act_2', name: 'X' }], paging: { next: 'https://evil.example/next' } }),
    })
    await discover('meta_ads', 'EAAG', fetch, NOW)
    assert.equal(calls.length, 1)
  })

  test('eroare de rețea → provider_error, nu invalid', async () => {
    const r = await discover('planable', 'jwt', async () => { throw new Error('ECONNRESET') }, NOW)
    assert.ok(!r.ok && r.reason === 'provider_error')
  })
})

describe('SE Ranking și SE Visible: proiectele văzute de cheia clientului', () => {
  const header = (calls: Call[]) => (calls[0]!.init?.headers as Record<string, string>).Authorization

  test('SE Ranking: proiectele de poziții, cu ID numeric, domeniu și titlu; cheia doar în antet', async () => {
    const { fetch, calls } = fakeFetch({
      [SERANKING_SITES_URL]: () => json([
        { id: 1201, title: 'Proenzi RO', name: 'https://proenzi.ro/' },
        { id: '1202', title: 'minimartieni.ro', name: 'minimartieni.ro' },
        { id: 'abc', name: 'gresit.ro' },
        { id: 1203 },
      ]),
    })
    const r = await discover('seranking', 'cheie-sr', fetch, NOW)
    assert.deepEqual(r, {
      ok: true,
      truncated: false,
      accounts: [
        { id: '1201', name: 'proenzi.ro', detail: 'Proenzi RO' },
        { id: '1202', name: 'minimartieni.ro', detail: null },
        { id: '1203', name: '1203', detail: null },
      ],
    })
    assert.equal(calls.length, 1)
    assert.equal(calls[0]!.url, SERANKING_SITES_URL, 'cheia nu ajunge în adresă')
    assert.equal(header(calls), 'Token cheie-sr')
  })

  test('SE Ranking: 403 (cheie lipsă sau greșită, documentat) și 401 → cheie refuzată; 429 și un răspuns care nu e listă nu o invalidează', async () => {
    for (const status of [401, 403]) {
      const r = await discover('seranking', 'x', fakeFetch({ [SERANKING_SITES_URL]: () => json({ message: 'Incorrect token' }, status) }).fetch, NOW)
      assert.ok(!r.ok && r.reason === 'invalid' && r.status === status && /a refuzat cheia/.test(r.message) && /API → Dashboard/.test(r.message))
    }
    const limited = await discover('seranking', 'x', fakeFetch({ [SERANKING_SITES_URL]: () => json({}, 429) }).fetch, NOW)
    assert.ok(!limited.ok && limited.reason === 'rate_limited')
    const odd = await discover('seranking', 'x', fakeFetch({ [SERANKING_SITES_URL]: () => json({ sites: [] }) }).fetch, NOW)
    assert.ok(!odd.ok && odd.reason === 'provider_error')
  })

  test('SE Visible: proiectele AI, cu UUID (în litere mici), domeniu și brand; un id care nu e UUID e sărit', async () => {
    const { fetch, calls } = fakeFetch({
      [SEVISIBLE_PROJECTS_URL]: () => json([
        { id: '550E8400-E29B-41D4-A716-446655440000', domain: 'https://lavazza.com', brand_names: ['Lavazza', 'Lavazza Blue'], status: 'success' },
        { id: '660e8400-e29b-41d4-a716-446655440001', brand_names: ['Fără domeniu'] },
        { id: '../subscription', domain: 'gresit.ro' },
      ]),
    })
    const r = await discover('sevisible', 'cheie-sr', fetch, NOW)
    assert.deepEqual(r, {
      ok: true,
      truncated: false,
      accounts: [
        { id: '550e8400-e29b-41d4-a716-446655440000', name: 'lavazza.com', detail: 'Lavazza, Lavazza Blue' },
        { id: '660e8400-e29b-41d4-a716-446655440001', name: 'Fără domeniu', detail: null },
      ],
    })
    assert.equal(calls[0]!.url, SEVISIBLE_PROJECTS_URL)
    assert.equal(header(calls), 'Token cheie-sr')
  })

  test('SE Visible: 401 → cheie refuzată; 403 → contul nu are SE Visible prin API, cheia nu e invalidă', async () => {
    const refused = await discover('sevisible', 'x', fakeFetch({ [SEVISIBLE_PROJECTS_URL]: () => json({ code: 'unauthenticated' }, 401) }).fetch, NOW)
    assert.ok(!refused.ok && refused.reason === 'invalid')
    const noAccess = await discover('sevisible', 'x', fakeFetch({ [SEVISIBLE_PROJECTS_URL]: () => json({}, 403) }).fetch, NOW)
    assert.ok(!noAccess.ok && noAccess.reason === 'api_disabled' && /rămâne valabilă pentru SE Ranking/.test(noAccess.message))
  })

  test('SE Visible: și o listă paginată (`items`) e acceptată', async () => {
    const r = await discover('sevisible', 'x', fakeFetch({ [SEVISIBLE_PROJECTS_URL]: () => json({ items: [{ id: '550e8400-e29b-41d4-a716-446655440000', domain: 'exemplu.ro' }], total: 1 }) }).fetch, NOW)
    assert.deepEqual(r.ok && r.accounts, [{ id: '550e8400-e29b-41d4-a716-446655440000', name: 'exemplu.ro', detail: null }])
    for (const key of ['data', 'projects']) {
      const w = await discover('sevisible', 'x', fakeFetch({ [SEVISIBLE_PROJECTS_URL]: () => json({ [key]: [{ id: '550e8400-e29b-41d4-a716-446655440000', domain: 'exemplu.ro' }] }) }).fetch, NOW)
      assert.deepEqual(w.ok && w.accounts.map((a) => a.id), ['550e8400-e29b-41d4-a716-446655440000'], key)
    }
  })

  test('SE Visible: răspuns 200 cu altă formă → mesajul numește câmpurile primite, fără valori, și cheia nu e atinsă', async () => {
    const r = await discover('sevisible', 'x', fakeFetch({ [SEVISIBLE_PROJECTS_URL]: () => json({ result: { secret: 'valoare-de-nearatat' }, total: 1, 'nume ciudat?': 2 }) }).fetch, NOW)
    assert.ok(!r.ok && r.reason === 'provider_error' && r.status === 200)
    assert.equal(!r.ok && r.message, 'SE Visible a răspuns într-o formă neașteptată: un obiect cu câmpurile result, total. Trimite acest mesaj echipei Analyzator.')
    const text = await discover('sevisible', 'x', fakeFetch({ [SEVISIBLE_PROJECTS_URL]: () => json('valoare-de-nearatat') }).fetch, NOW)
    assert.equal(!text.ok && text.message, 'SE Visible a răspuns într-o formă neașteptată: un răspuns de tip string. Trimite acest mesaj echipei Analyzator.')
  })
})
