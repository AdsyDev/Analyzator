import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { loadActiveConnections } from '../shared/connections.ts'
import { DEMO_SKIP_REASON, loadDemoTenantIds } from '../shared/demo.ts'
import { DbError } from '../shared/supabase-rest.ts'
import { FakeDb } from '../shared/test-helpers.ts'
import { parseDemoSetup, refreshDemo } from './refresh.ts'

const TENANT = '11111111-1111-4111-8111-111111111111'
const BRAND = '22222222-2222-4222-8222-222222222222'
const REAL_TENANT = '33333333-3333-4333-8333-333333333333'
// 10 dec. 2026, 09:00 la București: „ieri” = 9 dec.
const NOW = () => new Date('2026-12-10T07:00:00Z')

type Call = { p_from: string; p_to: string }

function demoDb(setup: Record<string, unknown>, generate?: (args: Call) => unknown) {
  const db = new FakeDb()
  const calls: Call[] = []
  db.rpcs.demo_setup = () => setup
  db.rpcs.demo_generate = (args) => {
    const call = args as Call
    calls.push(call)
    return generate ? generate(call) : { status: 'ok', tenant_id: TENANT, brand_id: BRAND, from: call.p_from, to: call.p_to, has_author: true, rows: { ga4: 10, gsc: 5 } }
  }
  return { db, calls }
}

const okSetup = (extra: Record<string, unknown> = {}) => ({ status: 'ok', created: false, tenant_id: TENANT, brand_id: BRAND, admins: 1, data_from: null, data_through: null, ...extra })

describe('contul demonstrativ: mersul actualizării (decizia CA)', () => {
  test('prima rulare scrie tot istoricul, în ferestre care se continuă fără goluri, până ieri', async () => {
    const { db, calls } = demoDb(okSetup({ created: true }))
    const report = await refreshDemo({ db, now: NOW, historyDays: 12, chunkDays: 5 })
    assert.deepEqual(calls, [
      { p_from: '2026-11-28', p_to: '2026-12-02' },
      { p_from: '2026-12-03', p_to: '2026-12-07' },
      { p_from: '2026-12-08', p_to: '2026-12-09' },
    ])
    assert.deepEqual(report, { status: 'ok', created: true, has_author: true, admins: 1, from: '2026-11-28', to: '2026-12-09', calls: 3, rows: { ga4: 30, gsc: 15 } })
  })

  test('rularea zilnică rescrie ultimele zile și adaugă ziua nouă', async () => {
    const { db, calls } = demoDb(okSetup({ data_from: '2025-09-01', data_through: '2026-12-08' }))
    await refreshDemo({ db, now: NOW })
    assert.deepEqual(calls, [{ p_from: '2026-12-05', p_to: '2026-12-09' }])
  })

  test('rulată de două ori în aceeași zi, rescrie aceleași zile (upsert), nimic în viitor', async () => {
    const { db, calls } = demoDb(okSetup({ data_from: '2025-09-01', data_through: '2026-12-09' }))
    await refreshDemo({ db, now: NOW })
    assert.deepEqual(calls, [{ p_from: '2026-12-06', p_to: '2026-12-09' }])
  })

  test('o umplere întreruptă se reia de la ultima zi scrisă', async () => {
    const { db, calls } = demoDb(okSetup({ data_from: '2025-09-06', data_through: '2026-11-20' }))
    await refreshDemo({ db, now: NOW, chunkDays: 10 })
    assert.deepEqual(calls.map((c) => c.p_from), ['2026-11-17', '2026-11-27', '2026-12-07'])
    assert.equal(calls.at(-1)!.p_to, '2026-12-09')
  })

  test('clientul demo arhivat: nu se scrie nimic', async () => {
    const { db, calls } = demoDb({ status: 'archived', tenant_id: TENANT })
    const report = await refreshDemo({ db, now: NOW })
    assert.equal(report.status, 'archived')
    assert.equal(calls.length, 0)
  })

  test('limita de timp a bazei: fereastra se înjumătățește și aceeași zi de început se reia', async () => {
    let failures = 0
    const { db, calls } = demoDb(okSetup({ data_from: '2025-09-01', data_through: '2026-12-01' }), (call) => {
      const days = (Date.parse(call.p_to) - Date.parse(call.p_from)) / 86_400_000 + 1
      if (days > 2) {
        failures += 1
        throw new DbError('POST rpc/demo_generate: HTTP 500 57014 canceling statement due to statement timeout', 500)
      }
      return { status: 'ok', tenant_id: TENANT, brand_id: BRAND, from: call.p_from, to: call.p_to, has_author: false, rows: { ga4: 1 } }
    })
    const report = await refreshDemo({ db, now: NOW, chunkDays: 8 })
    assert.equal(failures, 2) // 8 zile, apoi 4, apoi 2 reușește
    assert.deepEqual(calls.slice(0, 3).map((c) => c.p_from), ['2026-11-28', '2026-11-28', '2026-11-28'])
    assert.equal(calls.at(-1)!.p_to, '2026-12-09')
    assert.equal(report.calls, 6)
    assert.equal(report.has_author, false)
  })

  test('altă eroare a bazei oprește rularea, fără reluări', async () => {
    const { db, calls } = demoDb(okSetup(), () => { throw new DbError('POST rpc/demo_generate: HTTP 403 42501 permission denied', 403) })
    await assert.rejects(refreshDemo({ db, now: NOW, historyDays: 3 }), /42501/)
    assert.equal(calls.length, 1)
  })

  test('un răspuns despre alt client, alt brand sau alt interval oprește rularea', async () => {
    for (const patch of [{ tenant_id: REAL_TENANT }, { brand_id: TENANT }, { to: '2026-12-10' }]) {
      const { db } = demoDb(okSetup(), (call) => ({ status: 'ok', tenant_id: TENANT, brand_id: BRAND, from: call.p_from, to: call.p_to, has_author: true, rows: {}, ...patch }))
      await assert.rejects(refreshDemo({ db, now: NOW, historyDays: 2 }), /demo_generate/)
    }
  })

  test('răspunsul lui demo_setup e validat strict', () => {
    assert.deepEqual(parseDemoSetup({ status: 'archived', tenant_id: TENANT }), { status: 'archived' })
    for (const bad of [null, [], {}, okSetup({ tenant_id: 'x' }), okSetup({ data_through: '9 dec' }), okSetup({ admins: -1 }), okSetup({ status: 'not_set_up' })]) {
      assert.throws(() => parseDemoSetup(bad), /demo_setup/)
    }
  })

  test('parametrii în afara limitelor sunt refuzați înainte de orice apel', async () => {
    const { db, calls } = demoDb(okSetup())
    await assert.rejects(refreshDemo({ db, now: NOW, chunkDays: 63 }), /chunkDays/)
    await assert.rejects(refreshDemo({ db, now: NOW, historyDays: 0 }), /historyDays/)
    assert.equal(calls.length, 0)
    assert.equal(db.log.length, 0)
  })
})

describe('colectorii sar peste clienții demonstrativi (decizia CA)', () => {
  const connection = (id: string, tenant: string, credential: string) => ({
    id, tenant_id: tenant, brand_id: BRAND, provider: 'ga4', external_account_id: `p-${id}`, status: 'active', credential_status: credential,
  })

  test('loadDemoTenantIds întoarce doar clienții marcați', async () => {
    const db = new FakeDb({ tenants: [{ id: TENANT, is_demo: true }, { id: REAL_TENANT, is_demo: false }] })
    assert.deepEqual([...(await loadDemoTenantIds(db))], [TENANT])
  })

  test('o conexiune a clientului demo nu se colectează nici cu token valid', async () => {
    const db = new FakeDb({
      tenants: [{ id: TENANT, is_demo: true }, { id: REAL_TENANT, is_demo: false }],
      source_connections: [connection('00000000-0000-4000-8000-00000000000a', TENANT, 'valid'), connection('00000000-0000-4000-8000-00000000000b', REAL_TENANT, 'valid')],
    })
    const { connections, skipped } = await loadActiveConnections(db, 'ga4')
    assert.deepEqual(connections.map((c) => c.tenant_id), [REAL_TENANT])
    assert.deepEqual(skipped, [{ id: '00000000-0000-4000-8000-00000000000a', reason: DEMO_SKIP_REASON }])
  })

  test('un rând de client care nu respectă filtrul oprește rularea', async () => {
    const db = new FakeDb()
    db.select = async () => [{ id: REAL_TENANT, is_demo: false }] as never
    await assert.rejects(loadDemoTenantIds(db), /nu corespunde filtrului/)
  })
})
