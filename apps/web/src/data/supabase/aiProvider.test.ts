import { describe, expect, it } from 'vitest'
import type { QueryContext } from '../../contracts'
import { fakeDataClient } from '../../test/fakeDataClient'
import { citedSample, domainTypesSample } from '../../test/aiCited'
import { createSupabaseAi, parseCited, parseDomainTypes } from './aiProvider'

const ctx: QueryContext = { brandId: 'b1', period: { preset: '28d', from: '2026-09-10', to: '2026-10-07' }, comparison: 'previous', filters: {} }

describe('createSupabaseAi', () => {
  it('engines: rata și numărătorii vin de la server; filtrul de grup trece mai departe', async () => {
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: { connected: true, engines: [{ engine: 'chatgpt', mention_rate: 44.4, delta_pp: null, valid_answers: 9, total_answers: 10, status: 'insufficient_sample' }] } }) })
    const r = await createSupabaseAi(client).engines(ctx, { engine: null, group: 'Criterii' })
    expect(rpcs[0]).toMatchObject({ fn: 'brand_ai_engines', args: { p_group: 'Criterii' } })
    expect(r.kind === 'ready' && r.data[0]).toMatchObject({ engine: 'chatgpt', valid_answers: 9, status: 'insufficient_sample' })
  })

  it('un engine necunoscut încalcă contractul', async () => {
    const { client } = fakeDataClient({ rpc: () => ({ data: { connected: true, engines: [{ engine: 'claude', valid_answers: 1, total_answers: 1, status: 'ok' }] } }) })
    expect((await createSupabaseAi(client).engines(ctx, { engine: null, group: null })).kind).toBe('error')
  })

  it('fără urmărirea răspunsurilor AI: „Sursă neconectată” pe fiecare secțiune', async () => {
    const { client } = fakeDataClient({ rpc: () => ({ data: { connected: false } }) })
    const p = createSupabaseAi(client)
    for (const r of await Promise.all([p.trends(ctx, { engine: null, group: null }), p.topicMatrix(ctx, { engine: null, group: null }), p.citedSources(ctx, { engine: null, group: null }), p.answers(ctx, { engine: null, group: null }, { page: 1, page_size: 20 })])) {
      expect(r.kind).toBe('not_connected')
    }
  })

  it('răspunsul: refuzul rămâne refuz; un rezultat inexistent dă eroare, nu un răspuns gol', async () => {
    const detail = { id: 'a1', question: 'q', engine: 'gemini', group: 'g', collected_at: '2026-10-05T00:00:00+03:00', outcome: 'refused', pv_flag: null, collection_note: null, segments: [], citations: [], entities_present: [], entities_recommended: [] }
    const ok = fakeDataClient({ rpc: () => ({ data: detail }) })
    expect((await createSupabaseAi(ok.client).answer('b1', 'a1'))).toMatchObject({ kind: 'ready', data: { outcome: 'refused' } })
    const none = fakeDataClient({ rpc: () => ({ data: null }) })
    expect((await createSupabaseAi(none.client).answer('b1', 'x')).kind).toBe('error')
  })
})

const wire = <T,>(v: T): Record<string, any> => JSON.parse(JSON.stringify(v)) as Record<string, any>
const none = { engine: null, group: null }

describe('citedSources (decizia AZ)', () => {
  it('cere `brand_ai_cited_sources` cu filtrele ecranului și felul comparației, și întoarce răspunsul validat', async () => {
    const { client, rpcs, calls } = fakeDataClient({ rpc: () => ({ data: { connected: true, ...wire(citedSample()) } }) })
    const r = await createSupabaseAi(client).citedSources(ctx, { engine: 'gemini', group: 'Criterii' })
    expect(rpcs).toEqual([{ fn: 'brand_ai_cited_sources', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07', p_engine: 'gemini', p_group: 'Criterii', p_kind: expect.any(String) } }])
    // Tipurile, ponderile și variația vin de la server: providerul nu citește tabela de clasificare și nu calculează nimic.
    expect(calls).toEqual([])
    expect(r).toEqual({ kind: 'ready', data: citedSample() })
  })

  it('câmpurile vechi (`kind`, `brand_id`) și cele necunoscute nu ajung în interfață', () => {
    const d = wire(citedSample())
    d.sources[0].kind = 'third_party'
    d.sources[0].brand_id = null
    d.sources[0].url = 'https://emag.test/p'
    expect(parseCited(d)).toEqual(citedSample())
  })

  it.each<[string, (d: Record<string, any>) => void]>([
    ['tip necunoscut', (d) => { d.sources[0].type = 'magazin' }],
    ['tip fără origine', (d) => { d.sources[0].type_origin = null }],
    ['origine fără tip', (d) => { d.sources[5].type_origin = 'manual' }],
    ['număr de răspunsuri lipsă (null nu e zero)', (d) => { d.sources[0].count = null }],
    ['pondere peste 100 %', (d) => { d.sources[0].share = 133 }],
    ['variație care nu e număr', (d) => { d.sources[0].delta_pp = '+2' }],
    ['domeniu gol', (d) => { d.sources[0].domain = '' }],
    ['un tip lipsă din totaluri', (d) => { d.types.pop() }],
    ['același tip de două ori', (d) => { d.types[1].type = 'retailer' }],
    ['citările pe tipuri nu dau totalul', (d) => { d.citations_total = 11 }],
    ['domeniile pe tipuri nu dau totalul', (d) => { d.domains_total = 8 }],
    ['fără perioadă de comparație', (d) => { delete d.comparison }],
    ['răspunsuri valide lipsă', (d) => { d.valid_answers = null }],
    ['surse care nu sunt listă', (d) => { d.sources = null }],
  ])('%s → răspuns respins, nu completat', (_name, change) => {
    const d = wire(citedSample())
    change(d)
    expect(parseCited(d)).toBeNull()
  })

  it('un răspuns în afara contractului e eroare pe ecran, nu o listă goală', async () => {
    const { client } = fakeDataClient({ rpc: () => ({ data: { connected: true, sources: [{ domain: 'x.test', kind: 'third_party', count: 1, brand_id: null }] } }) })
    const r = await createSupabaseAi(client).citedSources(ctx, none)
    expect(r.kind).toBe('error')
  })

  it('fără nicio citare: ponderile pe tipuri sunt null, iar răspunsul e valid', () => {
    const c = citedSample()
    const empty = { ...c, domains_total: 0, citations_total: 0, sources: [], types: c.types.map((t) => ({ ...t, domains: 0, citations: 0, share: null })) }
    expect(parseCited(wire(empty))).toEqual(empty)
  })
})

describe('domainTypes și setDomainType (decizia AZ)', () => {
  const brand = { id: 'b1', tenant_id: 't1' }

  it('lista de clasificat vine din `brand_ai_domain_types`, validată', async () => {
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: { connected: true, ...wire(domainTypesSample()) } }) })
    const r = await createSupabaseAi(client).domainTypes('b1')
    expect(rpcs).toEqual([{ fn: 'brand_ai_domain_types', args: { p_brand_id: 'b1' } }])
    expect(r).toEqual({ kind: 'ready', data: domainTypesSample() })
  })

  it('refuzul serverului (client sau fără acces) e spus ca atare; sursa neconectată rămâne „neconectată”', async () => {
    const denied = fakeDataClient({ rpc: () => ({ error: { code: '42501', message: 'Clasificarea domeniilor este disponibilă doar echipei Analyzator' } }) })
    expect(await createSupabaseAi(denied.client).domainTypes('b1')).toEqual({ kind: 'error', message: 'Clasificarea domeniilor este disponibilă doar echipei Analyzator cu acces la acest brand.' })
    const off = fakeDataClient({ rpc: () => ({ data: { connected: false } }) })
    expect((await createSupabaseAi(off.client).domainTypes('b1')).kind).toBe('not_connected')
  })

  it.each<[string, (d: Record<string, any>) => void]>([
    ['drept de editare lipsă', (d) => { delete d.can_edit }],
    ['mai multe neclasificate decât domenii', (d) => { d.domains_unclassified = 9 }],
    ['tipul agenției necunoscut', (d) => { d.domains[2].manual_type = 'magazin' }],
    ['dată invalidă', (d) => { d.domains[0].last_cited_on = '1 dec' }],
    ['tip fără origine', (d) => { d.domains[3].type_origin = null }],
  ])('lista: %s → respinsă', (_name, change) => {
    const d = wire(domainTypesSample())
    change(d)
    expect(parseDomainTypes(d)).toBeNull()
  })

  it('un tip nou se inserează cu tenantul, brandul și autorul; nimic altceva nu se scrie', async () => {
    const { client, calls } = fakeDataClient({ userId: 'u1' })
    expect(await createSupabaseAi(client).setDomainType(brand, 'emag.test', 'retailer')).toEqual({ kind: 'ready', data: null })
    expect(calls).toEqual([{ table: 'domain_types', filters: [], op: 'insert', payload: { tenant_id: 't1', brand_id: 'b1', domain: 'emag.test', type: 'retailer', created_by: 'u1' } }])
  })

  it('dacă domeniul are deja un tip, se schimbă doar tipul rândului acelui brand', async () => {
    const tables = { domain_types: [{ tenant_id: 't1', brand_id: 'b1', domain: 'emag.test', type: 'other' }, { tenant_id: 't1', brand_id: 'b2', domain: 'emag.test', type: 'other' }] }
    const { client, calls } = fakeDataClient({ tables, errors: { 'domain_types:insert': { code: '23505', message: 'duplicate' } } })
    expect((await createSupabaseAi(client).setDomainType(brand, 'emag.test', 'retailer')).kind).toBe('ready')
    expect(calls[1]).toEqual({ table: 'domain_types', op: 'update', payload: { type: 'retailer' }, filters: [['tenant_id', 'eq', 't1'], ['brand_id', 'eq', 'b1'], ['domain', 'eq', 'emag.test']] })
    expect(tables.domain_types.map((r) => r.type)).toEqual(['retailer', 'other'])
  })

  it('`null` șterge clasificarea agenției doar pentru acel domeniu și acel brand', async () => {
    const tables = { domain_types: [{ tenant_id: 't1', brand_id: 'b1', domain: 'emag.test', type: 'retailer' }, { tenant_id: 't1', brand_id: 'b1', domain: 'forum.test', type: 'forum' }, { tenant_id: 't1', brand_id: 'b2', domain: 'emag.test', type: 'retailer' }] }
    const { client, calls } = fakeDataClient({ tables })
    expect((await createSupabaseAi(client).setDomainType(brand, 'emag.test', null)).kind).toBe('ready')
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ op: 'delete', filters: [['tenant_id', 'eq', 't1'], ['brand_id', 'eq', 'b1'], ['domain', 'eq', 'emag.test']] })
  })

  it('refuzul RLS e spus pe înțeles; alte erori nu arată detalii de schemă; fără sesiune nu se scrie', async () => {
    const denied = fakeDataClient({ errors: { domain_types: { code: '42501', message: 'new row violates row-level security policy for table "domain_types"' } } })
    expect(await createSupabaseAi(denied.client).setDomainType(brand, 'x.test', 'forum')).toEqual({ kind: 'error', message: 'Doar administratorul agenției și strategistul pot clasifica domeniile.' })
    expect(await createSupabaseAi(denied.client).setDomainType(brand, 'x.test', null)).toEqual({ kind: 'error', message: 'Doar administratorul agenției și strategistul pot clasifica domeniile.' })
    const broken = fakeDataClient({ errors: { domain_types: { code: '23514', message: 'violates check constraint "domain_types_domain_check"' } } })
    expect(await createSupabaseAi(broken.client).setDomainType(brand, 'WWW.x.test', 'forum')).toEqual({ kind: 'error', message: 'Clasificarea nu a putut fi salvată. Reîncearcă.' })
    const anon = fakeDataClient({ userId: null })
    expect((await createSupabaseAi(anon.client).setDomainType(brand, 'x.test', 'forum')).kind).toBe('error')
    expect(anon.calls).toEqual([])
  })
})
