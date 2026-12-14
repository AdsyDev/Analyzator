// Statusul surselor, actualitatea, istoricul și alertele de refresh prin API-ul real (PostgREST). Supabase local.
// Obiective: clientul nu vede nimic despre sincronizare (nici actualitatea datelor, AH); agenția vede doar brandurile ei;
// alte tenanți nu văd nimic; alertele și contactele sunt ale agency_admin. Date sintetice, doar aici.
// Vezi docs/security-tests.md (secțiunea G).
import { test, describe, before } from 'node:test'
import assert from 'node:assert/strict'
import { U, T1, B1A, B1B, B2A, userToken, rest, asService } from './helpers.mjs'

const get = (path, user) => rest(path, { token: userToken(user) })
const denied = (res) => [401, 403].includes(res.status)
const RUN = 'a0000000-0000-0000-0000-0000000000f1'

before(async () => {
  const r = await asService('sync_runs', {
    method: 'POST',
    body: {
      id: RUN, tenant_id: T1, brand_id: B1A, source: 'gsc', period_start: '2026-09-01', period_end: '2026-09-30', status: 'failed',
      errors: [{ code: 'access_denied', message: 'detaliu intern' }], started_at: '2026-10-01T10:00:00Z', finished_at: '2026-10-01T10:00:05Z',
    },
  })
  assert.equal(r.status, 201, JSON.stringify(r.json))
})

describe('G1. source_status și sync_history (agenția)', () => {
  // 10 surse de la decizia CF: pozițiile (seranking) și răspunsurile AI (sevisible) sunt două surse, în locul uneia.
  test('strategist (acces 1A): doar brandul lui, 10 surse; vede eșecul și codurile', async () => {
    const rows = (await get('source_status?select=brand_id,source,state,last_run_status,last_run_error_count', U.strat1)).json
    assert.deepEqual([...new Set(rows.map((r) => r.brand_id))], [B1A])
    assert.equal(rows.length, 10)
    assert.deepEqual(rows.map((r) => r.source).filter((x) => /seo|seranking|sevisible/.test(x)).sort(), ['seranking', 'sevisible'])
    const gsc = rows.find((r) => r.source === 'gsc')
    assert.equal(gsc.last_run_status, 'failed')
    const hist = (await get(`sync_history?select=id,status,error_codes,duration_seconds&id=eq.${RUN}`, U.strat1)).json
    assert.deepEqual(hist.map((h) => [h.status, h.error_codes, Number(h.duration_seconds)]), [['failed', ['access_denied'], 5]])
  })

  test('account (acces 1B) nu vede nimic din 1A; admin T1 vede ambele branduri; admin T2 nimic din T1', async () => {
    assert.deepEqual([...new Set((await get('source_status?select=brand_id', U.account1)).json.map((r) => r.brand_id))], [B1B])
    assert.deepEqual((await get(`sync_history?select=id&id=eq.${RUN}`, U.account1)).json, [])
    assert.deepEqual([...new Set((await get('source_status?select=brand_id', U.admin1)).json.map((r) => r.brand_id))].sort(), [B1A, B1B])
    assert.deepEqual((await get(`source_status?select=brand_id&tenant_id=eq.${T1}`, U.admin2)).json, [])
    assert.deepEqual((await get(`sync_history?select=id&id=eq.${RUN}`, U.admin2)).json, [])
  })

  test('clientul (cu și fără acces) nu vede statusul, istoricul, actualitatea sau zilele cu date', async () => {
    for (const user of [U.client1, U.clientNone]) {
      for (const view of ['source_status', 'sync_history', 'source_freshness', 'source_dataset_days']) {
        assert.deepEqual((await get(`${view}?select=*`, user)).json, [], `${user} ${view}`)
      }
    }
  })

  test('view-urile nu se pot scrie și nu expun coloane de conexiune clientului', async () => {
    for (const view of ['source_status', 'source_freshness', 'sync_history', 'source_dataset_days']) {
      const post = await rest(view, { method: 'POST', token: userToken(U.admin1), body: {}, headers: { Prefer: 'return=representation' } })
      assert.ok(denied(post) || post.status >= 400, `${view}: ${post.status}`)
    }
    const fresh = (await get('source_freshness?select=*', U.strat1)).json
    assert.ok(fresh.length > 0)
    // `archive_only` (decizia CF): doar un semn că sursa are numai istoric păstrat; nicio coloană de conexiune sau credențial.
    assert.deepEqual(Object.keys(fresh[0]).sort(), ['archive_only', 'brand_id', 'data_as_of', 'freshness', 'grace_days', 'source', 'tenant_id'])
    assert.ok(fresh.every((f) => typeof f.archive_only === 'boolean'))
  })
})

describe('G2. source_freshness (doar agenția, AH)', () => {
  test('agenția vede doar brandul ei; clientul cu acces, clientul fără acces și alt tenant: nimic', async () => {
    const rows = (await get('source_freshness?select=brand_id,source,freshness', U.strat1)).json
    assert.deepEqual([...new Set(rows.map((r) => r.brand_id))], [B1A])
    assert.ok(rows.every((r) => ['no_data', 'current', 'delayed'].includes(r.freshness)))
    assert.deepEqual((await get(`source_freshness?select=*&brand_id=eq.${B1A}`, U.client1)).json, [])
    assert.deepEqual((await get(`source_dataset_days?select=*&brand_id=eq.${B1A}`, U.client1)).json, [])
    assert.deepEqual((await get('source_freshness?select=*', U.clientNone)).json, [])
    assert.deepEqual((await get(`source_freshness?select=*&brand_id=eq.${B1A}`, U.admin2)).json, [])
    assert.ok((await get(`source_freshness?select=brand_id&brand_id=eq.${B2A}`, U.admin2)).json.length > 0)
  })
})

describe('G3. Contacte și alerte', () => {
  test('doar agency_admin gestionează contactele; coada e vizibilă doar lui', async () => {
    const body = { tenant_id: T1, email: `ops-${Date.now()}@agentie.ro` }
    for (const user of [U.strat1, U.client1, U.admin2]) {
      assert.ok(denied(await rest('alert_contacts', { method: 'POST', token: userToken(user), body })), `contact ${user}`)
    }
    const ok = await rest('alert_contacts', { method: 'POST', token: userToken(U.admin1), body, headers: { Prefer: 'return=representation' } })
    assert.equal(ok.status, 201, JSON.stringify(ok.json))
    const q = await asService('ops_notifications', {
      method: 'POST', headers: { Prefer: 'return=representation' },
      body: { tenant_id: T1, brand_id: B1A, sync_run_id: RUN, kind: 'refresh_failed', source: 'gsc', subject: 's', body: 'b' },
    })
    assert.equal(q.status, 201, JSON.stringify(q.json))
    assert.equal((await get('ops_notifications?select=status', U.admin1)).json[0].status, 'pending')
    for (const user of [U.strat1, U.client1, U.admin2]) {
      assert.deepEqual((await get('ops_notifications?select=id', user)).json, [], `coadă ${user}`)
      assert.deepEqual((await get('alert_contacts?select=id', user)).json, [], `contacte ${user}`)
    }
    const patch = await rest('ops_notifications?status=eq.pending', { method: 'PATCH', token: userToken(U.admin1), body: { status: 'sent' }, headers: { Prefer: 'return=representation' } })
    assert.ok(denied(patch) || patch.json.length === 0, `coada nu se modifică de utilizatori: ${patch.status}`)
  })
})

// Decizia BZ: alerta la scăderi bruște și defalcarea schimbării, prin API-ul real.
describe('G4. Scăderi bruște și defalcarea schimbării (BZ)', () => {
  const driver = (user, brand) =>
    rest('rpc/brand_metric_change_driver', {
      method: 'POST', token: user ? userToken(user) : undefined,
      body: { p_brand_id: brand, p_metric_key: 'ga4_sessions', p_start: '2026-11-01', p_end: '2026-11-07', p_cmp_start: '2026-10-25', p_cmp_end: '2026-10-31' },
    })

  test('candidații alertelor: doar service_role, nici măcar agency_admin', async () => {
    for (const user of [U.admin1, U.strat1, U.client1, U.admin2]) {
      assert.ok(denied(await rest('rpc/metric_drop_candidates', { method: 'POST', token: userToken(user), body: {} })), `utilizator ${user}`)
    }
    assert.ok(denied(await rest('rpc/metric_drop_candidates', { method: 'POST', body: {} })), 'anon')
    const ok = await asService('rpc/metric_drop_candidates', { method: 'POST', body: {} })
    assert.equal(ok.status, 200, JSON.stringify(ok.json))
    assert.equal(ok.json.threshold_percent, 30)
    assert.ok(Array.isArray(ok.json.candidates))
  })

  test('defalcarea schimbării: doar pentru brandurile la care cititorul are acces', async () => {
    for (const user of [U.strat1, U.client1]) {
      const mine = await driver(user, B1A)
      assert.equal(mine.status, 200, JSON.stringify(mine.json))
      assert.equal(mine.json.metric_key, 'ga4_sessions')
      assert.ok('driver' in mine.json)
    }
    for (const [user, brand] of [[U.strat1, B1B], [U.strat1, B2A], [U.client1, B2A], [U.admin2, B1A]]) {
      assert.ok(denied(await driver(user, brand)), `${user} → ${brand}`)
    }
    assert.ok(denied(await driver(null, B1A)), 'anon')
  })

  test('alerta de scădere în coadă: scrie doar service_role, o singură dată; vede doar agency_admin', async () => {
    const body = { tenant_id: T1, brand_id: B1A, kind: 'metric_drop', source: 'ga4', metric_key: 'ga4_sessions', period_start: '2026-11-30', subject: 's', body: 'b' }
    for (const user of [U.admin1, U.strat1, U.client1]) {
      assert.ok(denied(await rest('ops_notifications', { method: 'POST', token: userToken(user), body })), `scriere ${user}`)
    }
    const first = await asService('ops_notifications', { method: 'POST', headers: { Prefer: 'return=representation' }, body })
    assert.equal(first.status, 201, JSON.stringify(first.json))
    const again = await asService('ops_notifications', { method: 'POST', body })
    assert.equal(again.status, 409, `a doua alertă pentru aceeași săptămână: ${again.status}`)
    const foreign = await asService('ops_notifications', { method: 'POST', body: { ...body, brand_id: B2A, period_start: '2026-11-23' } })
    assert.equal(foreign.status, 409, `brandul altui client: ${foreign.status}`)
    assert.equal((await get('ops_notifications?select=id&kind=eq.metric_drop', U.admin1)).json.length, 1)
    for (const user of [U.strat1, U.client1, U.admin2]) {
      assert.deepEqual((await get('ops_notifications?select=id&kind=eq.metric_drop', user)).json, [], `coadă ${user}`)
    }
  })
})
