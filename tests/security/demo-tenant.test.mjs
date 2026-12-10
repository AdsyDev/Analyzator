// Clientul demonstrativ (decizia CA) prin API-ul real (PostgREST). Supabase local.
// Obiective: nimeni din aplicație nu poate pregăti clientul demonstrativ, nu poate genera date fictive și nu poate marca
// un client (nou sau existent) drept demonstrativ; marcajul se pune doar din `demo_setup`, chemată de jobul zilnic.
// Testul NU pregătește clientul demonstrativ: baza de test e comună celorlalte fișiere. Comportamentul generatorului
// e verificat în supabase/tests/database/63_demo_tenant.test.sql. Vezi docs/security-tests.md (secțiunea CA).
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { U, T1, userToken, rest, asService } from './helpers.mjs'

const denied = (res) => [401, 403].includes(res.status)
const USERS = [U.admin1, U.strat1, U.account1, U.client1, U.clientNone, U.admin2]

describe('CA. Clientul demonstrativ', () => {
  test('pregătirea și generarea: doar service_role, nici măcar agency_admin', async () => {
    for (const fn of ['demo_setup', 'demo_generate']) {
      for (const user of USERS) {
        assert.ok(denied(await rest(`rpc/${fn}`, { method: 'POST', token: userToken(user), body: {} })), `${fn}: utilizator ${user}`)
      }
      assert.ok(denied(await rest(`rpc/${fn}`, { method: 'POST', body: {} })), `${fn}: anon`)
    }
  })

  test('fără client demonstrativ pregătit, generarea nu scrie nimic', async () => {
    const r = await asService('rpc/demo_generate', { method: 'POST', body: {} })
    assert.equal(r.status, 200, JSON.stringify(r.json))
    assert.deepEqual(r.json, { status: 'not_set_up' })
  })

  test('marcajul is_demo nu se pune prin API: nici la creare, nici pe un client existent, nici cu service_role', async () => {
    const create = await rest('tenants', { method: 'POST', token: userToken(U.admin1), body: { slug: 'fals-demo', name: 'Fals demo', is_demo: true } })
    assert.ok(denied(create), JSON.stringify(create.json))
    for (const user of USERS) {
      const patch = await rest(`tenants?id=eq.${T1}`, { method: 'PATCH', token: userToken(user), body: { is_demo: true }, headers: { Prefer: 'return=representation' } })
      // Refuz explicit sau niciun rând atins (cititorul nu vede clientul): în ambele cazuri marcajul rămâne neschimbat.
      assert.ok(denied(patch) || (patch.status === 200 && Array.isArray(patch.json) && patch.json.length === 0), `utilizator ${user}: ${JSON.stringify(patch.json)}`)
    }
    const service = await asService(`tenants?id=eq.${T1}`, { method: 'PATCH', body: { is_demo: true } })
    assert.ok(denied(service), JSON.stringify(service.json))

    const marked = await asService('tenants?select=id&is_demo=eq.true')
    assert.equal(marked.status, 200, JSON.stringify(marked.json))
    assert.deepEqual(marked.json, [])
    const fake = await asService('tenants?select=id&slug=eq.fals-demo')
    assert.deepEqual(fake.json, [])
  })
})
