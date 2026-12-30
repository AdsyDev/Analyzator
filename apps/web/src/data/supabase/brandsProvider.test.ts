import { describe, expect, it } from 'vitest'
import { fakeDataClient } from '../../test/fakeDataClient'
import { createSupabaseBrands } from './brandsProvider'

const NOW = () => new Date('2026-10-08T10:00:00Z')

describe('brands (supabase)', () => {
  it('listează doar brandurile active, fără categorie inventată', async () => {
    const { client, calls } = fakeDataClient({ tables: { brands: [{ id: 'b1', tenant_id: 't1', name: 'Urinal', domain: 'urinal.example', status: 'active' }, { id: 'b2', tenant_id: 't1', name: 'Vechi', domain: null, status: 'archived' }] } })
    const r = await createSupabaseBrands(client, NOW).list()
    expect(r).toEqual({ kind: 'ready', data: [{ id: 'b1', tenant_id: 't1', tenant_name: null, is_demo: false, intelligence_type: 'brand', name: 'Urinal', category: null, domain: 'urinal.example' }] })
    expect(calls[0]?.filters).toContainEqual(['status', 'eq', 'active'])
  })

  it('numele clientului vine din `tenants`, citit doar pentru clienții brandurilor permise; o eroare nu blochează brandurile', async () => {
    const tables = { brands: [{ id: 'b1', tenant_id: 't1', name: 'Urinal', domain: null, status: 'active' }], tenants: [{ id: 't1', name: 'STADA România' }, { id: 't2', name: 'Alt client' }] }
    const ok = fakeDataClient({ tables })
    const r = await createSupabaseBrands(ok.client, NOW).list()
    expect(r.kind === 'ready' && r.data[0]?.tenant_name).toBe('STADA România')
    expect(ok.calls.find((c) => c.table === 'tenants')?.filters).toContainEqual(['id', 'in', ['t1']])
    const broken = fakeDataClient({ tables, errors: { tenants: { message: 'boom' } } })
    const r2 = await createSupabaseBrands(broken.client, NOW).list()
    expect(r2).toEqual({ kind: 'ready', data: [{ id: 'b1', tenant_id: 't1', tenant_name: null, is_demo: false, intelligence_type: 'brand', name: 'Urinal', category: null, domain: null }] })
  })

  it('brandul unui client demonstrativ vine marcat (decizia CA); fără marcaj explicit în bază rămâne nemarcat', async () => {
    const tables = {
      brands: [
        { id: 'b1', tenant_id: 't1', name: 'Urinal', domain: null, status: 'active' },
        { id: 'b9', tenant_id: 't9', name: 'Cont Demo', domain: 'cont-demo.example', status: 'active' },
      ],
      tenants: [{ id: 't1', name: 'STADA România', is_demo: false }, { id: 't9', name: 'Demo', is_demo: true }],
    }
    const ok = fakeDataClient({ tables })
    const r = await createSupabaseBrands(ok.client, NOW).list()
    expect(r.kind === 'ready' && r.data.map((b) => [b.name, b.is_demo])).toEqual([['Cont Demo', true], ['Urinal', false]])
    // O valoare care nu e exact `true` (lipsă, text) nu marchează brandul: marcajul nu se deduce.
    const odd = fakeDataClient({ tables: { ...tables, tenants: [{ id: 't1', name: 'STADA România' }, { id: 't9', name: 'Demo', is_demo: 'true' }] } })
    const r2 = await createSupabaseBrands(odd.client, NOW).list()
    expect(r2.kind === 'ready' && r2.data.map((b) => b.is_demo)).toEqual([false, false])
  })

  it('tipul spațiului (decizia CJ) vine din bază; cât timp coloana nu există, toate spațiile sunt Brand intelligence', async () => {
    const rows = [{ id: 'b1', tenant_id: 't1', name: 'Lecigon', domain: null, status: 'active', intelligence_type: 'disease' }, { id: 'b2', tenant_id: 't1', name: 'Urinal', domain: null, status: 'active', intelligence_type: 'brand' }]
    const ok = await createSupabaseBrands(fakeDataClient({ tables: { brands: rows } }).client, NOW).list()
    expect(ok.kind === 'ready' && ok.data.map((b) => [b.name, b.intelligence_type])).toEqual([['Lecigon', 'disease'], ['Urinal', 'brand']])
    const { client } = fakeDataClient({ tables: { brands: [{ id: 'b2', tenant_id: 't1', name: 'Urinal', domain: null, status: 'active' }] } })
    const asked: string[] = []
    const old = { ...client, from: (table: string) => {
      const q = client.from(table) as unknown as { select: (c: string) => unknown }
      const select = q.select
      q.select = (columns: string) => {
        if (table === 'brands') asked.push(columns)
        if (!columns.includes('intelligence_type')) return select(columns)
        const missing = { eq: () => missing, order: async () => ({ data: null, error: { code: '42703', message: 'column does not exist' } }) }
        return missing
      }
      return q
    } } as unknown as typeof client
    const r = await createSupabaseBrands(old, NOW).list()
    expect(r.kind === 'ready' && r.data.map((b) => b.intelligence_type)).toEqual(['brand'])
    expect(asked).toEqual(['id, tenant_id, name, domain, intelligence_type', 'id, tenant_id, name, domain'])
  })

  it('setul de competitori efectiv: ultima versiune cu effective_from <= azi, membrii etichetați C1…', async () => {
    const { client } = fakeDataClient({
      tables: {
        competitor_sets: [
          { id: 's1', brand_id: 'b1', version: 1, effective_from: '2026-09-01' },
          { id: 's2', brand_id: 'b1', version: 2, effective_from: '2026-10-01' },
          { id: 's3', brand_id: 'b1', version: 3, effective_from: '2026-11-01' },
        ],
        competitor_set_members: [
          { id: 'm1', competitor_set_id: 's2', name: 'Alfa', sort_order: 0 },
          { id: 'm2', competitor_set_id: 's2', name: 'Beta', sort_order: 1 },
          { id: 'm0', competitor_set_id: 's1', name: 'Vechi', sort_order: 0 },
        ],
      },
    })
    const r = await createSupabaseBrands(client, NOW).competitorSet('b1')
    expect(r).toEqual({ kind: 'ready', data: { brand_id: 'b1', version: 2, effective_from: '2026-10-01', competitors: [{ id: 'm1', name: 'Alfa', label: 'C1' }, { id: 'm2', name: 'Beta', label: 'C2' }] } })
  })

  it('fără set în vigoare: „Sursă neconectată" cu motivul, nu un set gol și nu o eroare', async () => {
    const { client } = fakeDataClient({ tables: { competitor_sets: [] } })
    expect(await createSupabaseBrands(client, NOW).competitorSet('b1')).toEqual({ kind: 'not_connected', reason: expect.stringMatching(/set de competitori/) })
  })

  it('eroare la citirea setului → eroare, nu „neconectat"', async () => {
    const { client } = fakeDataClient({ errors: { competitor_sets: { code: '42501', message: 'permission denied' } } })
    expect((await createSupabaseBrands(client, NOW).competitorSet('b1')).kind).toBe('error')
  })

  it('eroare de bază de date → mesaj prietenos', async () => {
    const { client } = fakeDataClient({ errors: { brands: { code: '42501', message: 'permission denied for table brands' } } })
    const r = await createSupabaseBrands(client, NOW).list()
    expect(r).toEqual({ kind: 'error', message: expect.not.stringMatching(/permission|brands/) })
  })
})
