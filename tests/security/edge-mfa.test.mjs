// Autentificarea în doi pași și resetările făcute de un superadmin (decizia CK), cap la cap pe Supabase local: GoTrue,
// PostgREST și Edge Functions reale. Obiective: o sesiune doar cu parolă nu citește și nu scrie nimic, oricare ar fi calea;
// codul greșit nu trece; doar un superadmin resetează, iar resetarea închide sesiunile vechi.
// Vezi docs/security-tests.md (secțiunea CK).
import { test, describe, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { API_URL, ANON_KEY, SERVICE_ROLE_KEY, U, T1, T2, B1A, TABLES, userToken, fetchLocal, req, rest, asService } from './helpers.mjs'
import { totp } from '../../scripts/totp.ts'

const RUN = Date.now()
const EMAIL = `mfa-${RUN}@test.local`
const PASSWORD = `Parola#${RUN}`
const TEMP = `Temporara#${RUN}`
const aal1 = (id) => userToken(id, { aal: 'aal1' })
const users = (body, token) => req('/functions/v1/users', { method: 'POST', body, token })
const signIn = (password) => req('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: EMAIL, password } })
const admin = async (path, method = 'GET', body) => {
  const res = await fetchLocal(`${API_URL}/auth/v1/admin/${path}`, { method, headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  return { status: res.status, json: await res.json().catch(() => null) }
}
// Lista superadminilor se scrie doar din SQL, deci și aici, direct în baza locală.
const sql = (q) => execFileSync('psql', [process.env.DB_URL, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-c', q])
const enroll = (token) => req('/auth/v1/factors', { method: 'POST', token, body: { factor_type: 'totp', friendly_name: 'Analyzator', issuer: 'Analyzator' } })
async function verify(token, factorId, code) {
  const c = await req(`/auth/v1/factors/${factorId}/challenge`, { method: 'POST', token, body: {} })
  assert.equal(c.status, 200, JSON.stringify(c.json))
  return req(`/auth/v1/factors/${factorId}/verify`, { method: 'POST', token, body: { challenge_id: c.json.id, code } })
}
const wrong = (code) => String((Number(code) + 1) % 1_000_000).padStart(6, '0')

let id
let factor
let session

before(async () => {
  let status = 0
  for (let i = 0; i < 45; i++) {
    status = (await users({ action: 'identities' }, ANON_KEY)).status
    if (status === 401) break
    await new Promise((r) => setTimeout(r, 1000))
  }
  assert.equal(status, 401, 'Edge Function users nu e servită')
  const u = await admin('users', 'POST', { email: EMAIL, password: PASSWORD, email_confirm: true })
  assert.equal(u.status, 200)
  id = u.json.id
  assert.equal((await asService('memberships', { method: 'POST', body: { tenant_id: T1, user_id: id, role: 'strategist' } })).status, 201)
  assert.equal((await asService('brand_access', { method: 'POST', body: { tenant_id: T1, brand_id: B1A, user_id: id } })).status, 201)
})

after(async () => {
  sql(`delete from private.superadmins where user_id = '${U.admin1}'`)
  await asService(`brand_access?user_id=eq.${id}`, { method: 'DELETE' })
  await asService(`memberships?user_id=eq.${id}`, { method: 'DELETE' })
  await admin(`users/${id}`, 'DELETE')
})

describe('CK1. O sesiune fără al doilea pas nu ajunge la date', () => {
  test('REST: orice tabel, 403 mfa_required, inclusiv pentru agency_admin; cu aal2 merge (control pozitiv)', async () => {
    for (const table of TABLES) {
      const r = await rest(`${table}?select=*&limit=1`, { token: aal1(U.admin1) })
      assert.equal(r.status, 403, table)
      assert.equal(r.json.message, 'mfa_required', table)
    }
    assert.equal((await rest('brands?select=id', { token: userToken(U.admin1) })).status, 200)
    assert.equal((await rest('brands?select=id', { token: userToken(U.admin1, { aal: undefined }) })).status, 403, 'token fără aal')
  })

  test('RPC, scriere și GraphQL: refuz', async () => {
    const token = aal1(U.admin1)
    assert.equal((await rest('rpc/brand_metrics', { method: 'POST', token, body: { p_brand_id: B1A, p_metric_keys: ['gsc_clicks'], p_start: '2026-10-01', p_end: '2026-10-07' } })).status, 403)
    assert.equal((await rest(`brands?id=eq.${B1A}`, { method: 'PATCH', token, body: { name: 'Fără 2FA' } })).status, 403)
    const g = await req('/graphql/v1', { method: 'POST', token, body: { query: '{ brandsCollection { edges { node { id } } } }' } })
    assert.ok(!JSON.stringify(g.json ?? '').includes(B1A))
    assert.notEqual((await asService(`brands?select=name&id=eq.${B1A}`)).json[0].name, 'Fără 2FA')
  })

  // `oauth` (cere secrete absente local) și `airbyte` au aceeași verificare, acoperită în handler.test.ts.
  test('Edge Functions cu sesiune: 403', async () => {
    const token = aal1(U.admin1)
    const calls = { users: { action: 'identities' }, 'source-credentials': {}, 'csv-import': {}, 'adsy-ai': {}, notify: { action: 'dispatch' } }
    const got = await Promise.all(Object.entries(calls).map(async ([fn, body]) => [fn, (await req(`/functions/v1/${fn}`, { method: 'POST', token, body })).status]))
    assert.deepEqual(got, Object.keys(calls).map((fn) => [fn, 403]))
  })
})

describe('CK2. Configurarea și codul', () => {
  test('parola singură dă aal1, fără date; codul greșit e refuzat; codul bun dă aal2 și datele brandului', async () => {
    const s = await signIn(PASSWORD)
    assert.equal(s.status, 200)
    assert.equal((await rest('brands?select=id', { token: s.json.access_token })).status, 403)

    const e = await enroll(s.json.access_token)
    assert.equal(e.status, 200, JSON.stringify(e.json))
    factor = { id: e.json.id, secret: e.json.totp.secret }
    const code = totp(factor.secret, Date.now())
    const bad = await verify(s.json.access_token, factor.id, wrong(code))
    assert.equal(bad.status, 422)
    assert.equal(bad.json.error_code, 'mfa_verification_failed')

    const good = await verify(s.json.access_token, factor.id, code)
    assert.equal(good.status, 200, JSON.stringify(good.json))
    session = good.json
    const brands = await rest('brands?select=id', { token: session.access_token })
    assert.deepEqual(brands.json, [{ id: B1A }])
  })

  test('la următoarea intrare, parola nu ajunge: nici date, nici factor nou, nici ștergerea celui vechi, nici schimbarea parolei', async () => {
    const token = (await signIn(PASSWORD)).json.access_token
    assert.equal((await rest('brands?select=id', { token })).status, 403)
    assert.ok((await enroll(token)).status >= 400, 'un al doilea factor cere codul primului')
    assert.ok((await req(`/auth/v1/factors/${factor.id}`, { method: 'DELETE', token })).status >= 400)
    const pw = await req('/auth/v1/user', { method: 'PUT', token, body: { password: `Alta#${RUN}` } })
    assert.equal(pw.json.error_code, 'insufficient_aal')
  })
})

describe('CK3. Resetările', () => {
  const resetPassword = (token, over = {}) => users({ action: 'reset_password', tenant_id: T1, user_id: id, password: TEMP, ...over }, token)
  const resetMfa = (token) => users({ action: 'reset_mfa', tenant_id: T1, user_id: id }, token)

  test('agency_admin fără dreptul de superadmin, strateg, admin T2 și aal1: refuz; parola și 2FA rămân', async () => {
    for (const token of [userToken(U.admin1), userToken(U.strat1), userToken(U.admin2), aal1(U.admin1)]) {
      assert.equal((await resetPassword(token)).status, 403)
      assert.equal((await resetMfa(token)).status, 403)
    }
    assert.equal((await signIn(PASSWORD)).status, 200)
    assert.equal((await admin(`users/${id}/factors`)).json.length, 1)
    const list = (await users({ action: 'identities' }, userToken(U.admin1))).json.people
    assert.ok(list.every((p) => p.can_reset === false))
  })

  test('superadminul resetează parola: temporară, sesiunile vechi închise, 2FA neschimbat, audit fără parolă', async () => {
    sql(`insert into private.superadmins (user_id) values ('${U.admin1}')`)
    const token = userToken(U.admin1)
    const list = (await users({ action: 'identities' }, token)).json.people
    assert.equal(list.find((p) => p.user_id === id).can_reset, true)
    assert.equal(list.find((p) => p.user_id === U.admin1).can_reset, false)

    assert.equal((await resetPassword(token, { tenant_id: T2 })).status, 403, 'nu în alt client')
    assert.equal((await resetPassword(token, { user_id: U.strat2 })).status, 404, 'nu o persoană din alt client')
    assert.equal((await resetPassword(token, { user_id: U.admin1 })).status, 409, 'nu propriul cont')

    const r = await resetPassword(token)
    assert.equal(r.status, 200, JSON.stringify(r.json))
    assert.deepEqual(r.json, { status: 'password_reset' })
    assert.notEqual((await signIn(PASSWORD)).status, 200, 'parola veche nu mai merge')
    const s = await signIn(TEMP)
    assert.equal(s.json.user.app_metadata.must_change_password, true)
    const refresh = await req('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } })
    assert.notEqual(refresh.status, 200, 'sesiunea dinainte nu se mai reîmprospătează')
    assert.equal((await admin(`users/${id}/factors`)).json.length, 1, '2FA rămâne')

    const audit = await asService(`audit_events?select=*&action=eq.user_password_reset&after->>user_id=eq.${id}`)
    assert.deepEqual(audit.json.map((a) => [a.actor_user_id, a.tenant_id]), [[U.admin1, T1]])
    assert.ok(!JSON.stringify(audit.json).includes(TEMP))
  })

  test('superadminul resetează 2FA; persoana își schimbă parola temporară și configurează alt telefon', async () => {
    assert.equal((await resetMfa(userToken(U.admin1))).status, 200)
    assert.equal((await resetMfa(userToken(U.admin1))).status, 409, 'a doua oară nu mai are ce reseta')
    const token = (await signIn(TEMP)).json.access_token
    assert.equal((await rest('brands?select=id', { token })).status, 403, 'fără 2FA, tot fără date')
    assert.equal((await users({ action: 'change_temporary_password', password: `Noua#${RUN}` }, token)).status, 200)
    const e = await enroll(token)
    assert.equal(e.status, 200)
    assert.notEqual(e.json.totp.secret, factor.secret)
    const ok = await verify(token, e.json.id, totp(e.json.totp.secret, Date.now()))
    assert.equal(ok.status, 200, JSON.stringify(ok.json))
    assert.deepEqual((await rest('brands?select=id', { token: ok.json.access_token })).json, [{ id: B1A }])
  })
})
