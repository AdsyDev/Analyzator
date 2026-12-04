import { describe, expect, it } from 'vitest'
import { fakeDataClient } from '../../test/fakeDataClient'
import { termsSample } from '../../test/searchShare'
import { createSupabaseConfig, createSupabaseUsers, parseBrandTerms } from './adminProviders'

const T = 't-1'
const membership = (user_id: string, role = 'strategist', revoked_at: string | null = null) => ({ tenant_id: T, user_id, role, revoked_at, created_at: '2026-09-01T09:00:00Z', tenants: { name: 'AdSymphony' } })

/** Funcția server `users`: `identities` întoarce rândurile date; orice altceva, eroare. */
const identities = (rows: unknown[]) => (name: string, body: unknown) =>
  name === 'users' && (body as { action?: string }).action === 'identities' ? { data: { people: rows } } : { error: { message: 'necunoscut' } }

describe('users (supabase)', () => {
  it('construiește persoanele din membership, brand_access și identitatea din tenant_people; lipsa rămâne null', async () => {
    const fake = fakeDataClient({
      tables: {
        memberships: [membership('u-1', 'agency_admin'), membership('u-2', 'client_viewer', '2026-10-01T00:00:00Z')],
        brand_access: [
          { tenant_id: T, brand_id: 'b-1', user_id: 'u-2', revoked_at: null },
          { tenant_id: T, brand_id: 'b-2', user_id: 'u-2', revoked_at: '2026-10-02T00:00:00Z' },
        ],
      },
      invoke: identities([
        { tenant_id: T, user_id: 'u-1', email: 'ioana@adsymphony.ro', full_name: 'Ioana Popescu', last_sign_in_at: '2026-10-20T08:00:00Z' },
        // Aceeași persoană în alt tenant nu se lipește de rândul din T.
        { tenant_id: 't-2', user_id: 'u-2', email: 'alt@client.ro', full_name: 'Alt Tenant', last_sign_in_at: null },
      ]),
    })
    const r = await createSupabaseUsers(fake.client).people()
    if (r.kind !== 'ready') throw new Error('nu e ready')
    expect(fake.invocations).toEqual([{ name: 'users', body: { action: 'identities' } }])
    expect(r.data).toHaveLength(2)
    expect(r.data[0]).toMatchObject({ user_id: 'u-1', role: 'agency_admin', organization: 'AdSymphony', membership_active: true, name: 'Ioana Popescu', email: 'ioana@adsymphony.ro', last_sign_in_at: '2026-10-20T08:00:00Z', brands: [] })
    expect(r.data[1]).toMatchObject({ user_id: 'u-2', membership_active: false, name: null, email: null, last_sign_in_at: null, brands: [{ brand_id: 'b-1', active: true }, { brand_id: 'b-2', active: false }] })
  })

  it('eroarea la citirea identității e eroare, nu o listă fără nume', async () => {
    const { client } = fakeDataClient({ tables: { memberships: [membership('u-1')], brand_access: [] } })
    expect((await createSupabaseUsers(client).people()).kind).toBe('error')
  })

  it('un rol necunoscut în răspuns dă eroare, nu o presupunere', async () => {
    const { client } = fakeDataClient({ tables: { memberships: [membership('u-1', 'superuser')], brand_access: [] }, invoke: identities([]) })
    expect((await createSupabaseUsers(client).people()).kind).toBe('error')
  })

  it('parola temporară vine din identitate doar ca true explicit; lipsa câmpului înseamnă false', async () => {
    const fake = fakeDataClient({
      tables: { memberships: [membership('u-1'), membership('u-2')], brand_access: [] },
      invoke: identities([
        { tenant_id: T, user_id: 'u-1', email: 'a@b.ro', full_name: null, last_sign_in_at: null, temporary_password: true },
        { tenant_id: T, user_id: 'u-2', email: 'c@d.ro', full_name: null, last_sign_in_at: null },
      ]),
    })
    const r = await createSupabaseUsers(fake.client).people()
    if (r.kind !== 'ready') throw new Error('nu e ready')
    expect(r.data.map((p) => [p.user_id, p.temporary_password])).toEqual([['u-1', true], ['u-2', false]])
  })

  it('contul creat direct trece prin funcția users (acțiunea create), cu parola; răspunsul în afara contractului e eroare', async () => {
    const input = { tenant_id: T, email: 'dan@stada.ro', full_name: 'Dan', role: 'account' as const, brand_ids: ['b-1'], password: 'Temporar#2026' }
    const fake = fakeDataClient({ userId: 'u-1', invoke: () => ({ data: { status: 'created', user_id: 'u-10' } }) })
    expect(await createSupabaseUsers(fake.client).createAccount(input)).toEqual({ kind: 'ready', data: { status: 'created', user_id: 'u-10' } })
    expect(fake.invocations).toEqual([{ name: 'users', body: { action: 'create', ...input } }])
    expect(fake.calls).toEqual([])
    const refused = fakeDataClient({ invoke: () => ({ error: { context: { json: async () => ({ error: 'Există deja un cont cu această adresă.' }) } } }) })
    expect(await createSupabaseUsers(refused.client).createAccount(input)).toEqual({ kind: 'error', message: 'Există deja un cont cu această adresă.' })
    const odd = fakeDataClient({ invoke: () => ({ data: { status: 'invited', user_id: 'u-10' } }) })
    expect((await createSupabaseUsers(odd.client).createAccount(input)).kind).toBe('error')
  })

  it('invitația trece prin funcția users (acțiunea invite), cu exact câmpurile din formular', async () => {
    const fake = fakeDataClient({ userId: 'u-1', invoke: () => ({ data: { status: 'invited', user_id: 'u-9' } }) })
    const input = { tenant_id: T, email: 'ana@stada.ro', full_name: 'Ana', role: 'client_viewer' as const, brand_ids: ['b-1'] }
    expect(await createSupabaseUsers(fake.client).invite(input)).toEqual({ kind: 'ready', data: { status: 'invited', user_id: 'u-9' } })
    expect(fake.invocations).toEqual([{ name: 'users', body: { action: 'invite', ...input } }])
    expect(fake.calls).toEqual([])
  })

  it('invitația: mesajul funcției server ajunge în interfață; un răspuns în afara contractului e eroare', async () => {
    const refused = fakeDataClient({ invoke: () => ({ error: { context: { json: async () => ({ error: 'Persoana este deja în lista acestui client.' }) } } }) })
    expect(await createSupabaseUsers(refused.client).invite({ tenant_id: T, email: 'a@b.ro', full_name: null, role: 'account', brand_ids: [] })).toEqual({
      kind: 'error',
      message: 'Persoana este deja în lista acestui client.',
    })
    const odd = fakeDataClient({ invoke: () => ({ data: { status: 'maybe', user_id: 'u-9' } }) })
    expect((await createSupabaseUsers(odd.client).invite({ tenant_id: T, email: 'a@b.ro', full_name: null, role: 'account', brand_ids: [] })).kind).toBe('error')
  })

  it('nu își poate schimba singur rolul, nu își poate revoca singur accesul și nu face nicio scriere', async () => {
    const fake = fakeDataClient({ userId: 'u-1', tables: { memberships: [membership('u-1', 'agency_admin')] } })
    const users = createSupabaseUsers(fake.client)
    expect(await users.setRole(T, 'u-1', 'account')).toEqual({ kind: 'error', message: 'Nu îți poți modifica singur rolul sau accesul.' })
    expect((await users.setMembershipActive(T, 'u-1', false)).kind).toBe('error')
    expect((await users.setBrandAccess(T, 'u-1', 'b-1', false)).kind).toBe('error')
    expect(fake.calls.filter((c) => c.op !== 'select')).toEqual([])
  })

  it('schimbă rolul și revocă accesul, filtrând pe tenant și utilizator', async () => {
    const fake = fakeDataClient({ userId: 'u-1', tables: { memberships: [membership('u-1', 'agency_admin'), membership('u-2')] } })
    const users = createSupabaseUsers(fake.client)
    expect((await users.setRole(T, 'u-2', 'account')).kind).toBe('ready')
    const upd = fake.calls.find((c) => c.op === 'update')!
    expect(upd.payload).toEqual({ role: 'account' })
    expect(upd.filters).toEqual(expect.arrayContaining([['tenant_id', 'eq', T], ['user_id', 'eq', 'u-2']]))
    await users.setMembershipActive(T, 'u-2', false)
    const revoke = fake.calls.filter((c) => c.op === 'update')[1]!
    expect((revoke.payload as { revoked_at: string }).revoked_at).toMatch(/^2\d{3}-/)
  })

  it('acces la brand: rândul existent se restabilește; unul nou se inserează cu granted_by = utilizatorul curent', async () => {
    const fake = fakeDataClient({ userId: 'u-1', tables: { brand_access: [{ tenant_id: T, brand_id: 'b-1', user_id: 'u-2', revoked_at: '2026-10-02T00:00:00Z' }] } })
    const users = createSupabaseUsers(fake.client)
    await users.setBrandAccess(T, 'u-2', 'b-1', true)
    expect(fake.calls.find((c) => c.op === 'update')?.payload).toEqual({ revoked_at: null })
    await users.setBrandAccess(T, 'u-2', 'b-9', true)
    expect(fake.calls.find((c) => c.op === 'insert')?.payload).toEqual({ tenant_id: T, brand_id: 'b-9', user_id: 'u-2', granted_by: 'u-1' })
  })

  it('lipsa dreptului (42501) are mesaj clar, fără detalii de bază de date', async () => {
    const fake = fakeDataClient({ userId: 'u-1', errors: { 'memberships:update': { code: '42501', message: 'new row violates row-level security policy' } } })
    const r = await createSupabaseUsers(fake.client).setRole(T, 'u-2', 'account')
    expect(r).toEqual({ kind: 'error', message: 'Doar administratorii agenției pot modifica accesul.' })
  })

  it('fără sesiune: nu scrie nimic', async () => {
    const fake = fakeDataClient({ userId: null })
    expect((await createSupabaseUsers(fake.client).setRole(T, 'u-2', 'account')).kind).toBe('error')
    expect(fake.calls).toEqual([])
  })
})

describe('config (supabase)', () => {
  const NOW = () => new Date('2026-10-08T10:00:00Z')

  it('versiunile de competitori: cea efectivă e marcată, viitoarele nu; membrii etichetați C1…', async () => {
    const { client } = fakeDataClient({
      tables: {
        competitor_sets: [
          { id: 's1', brand_id: 'b1', version: 1, effective_from: '2026-08-01', note: null, created_at: '2026-07-30T00:00:00Z' },
          { id: 's2', brand_id: 'b1', version: 2, effective_from: '2026-10-01', note: 'Schimbare', created_at: '2026-09-29T00:00:00Z' },
          { id: 's3', brand_id: 'b1', version: 3, effective_from: '2026-12-01', note: null, created_at: '2026-10-05T00:00:00Z' },
        ],
        competitor_set_members: [
          { id: 'm1', brand_id: 'b1', competitor_set_id: 's2', name: 'Alfa', domain: 'alfa.example', sort_order: 0, listening_keywords: ['alfa ro'], social_handles: ['alfa.ro'], ads_advertiser_ids: ['AR11111'] },
          { id: 'm2', brand_id: 'b1', competitor_set_id: 's2', name: 'Beta', domain: null, sort_order: 1 },
        ],
      },
    })
    const r = await createSupabaseConfig(client, NOW).competitorVersions('b1')
    if (r.kind !== 'ready') throw new Error('nu e ready')
    expect(r.data.map((v) => [v.version, v.current])).toEqual([[3, false], [2, true], [1, false]])
    expect(r.data[1]?.members).toEqual([
      { id: 'm1', name: 'Alfa', domain: 'alfa.example', label: 'C1', listening_keywords: ['alfa ro'], social_handles: ['alfa.ro'], ads_advertiser_ids: ['AR11111'] },
      { id: 'm2', name: 'Beta', domain: null, label: 'C2', listening_keywords: [], social_handles: [], ads_advertiser_ids: [] },
    ])
  })

  it('createCompetitorSetVersion: apelează funcția SQL cu data, nota și membrii (nume, domeniu), fără scrieri directe', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: [{ competitor_set_id: 'x', version: 1, effective_from: '2025-11-23', member_count: 2 }] }) })
    const input = { effective_from: '2025-11-23', note: 'Validat', members: [{ name: 'Alfa', domain: 'alfa.ro', listening_keywords: ['Alfa forte'], social_handles: ['alfa.ro'], ads_advertiser_ids: ['AR12345678'] }, { name: 'Beta', domain: null, listening_keywords: [], social_handles: [], ads_advertiser_ids: [] }] }
    expect(await createSupabaseConfig(fake.client, NOW).createCompetitorSetVersion('b1', input)).toEqual({ kind: 'ready', data: { version: 1, effective_from: '2025-11-23', member_count: 2 } })
    expect(fake.rpcs).toEqual([{ fn: 'create_competitor_set_version', args: { p_brand_id: 'b1', p_effective_from: '2025-11-23', p_note: 'Validat', p_members: [{ name: 'Alfa', domain: 'alfa.ro', listening_keywords: ['Alfa forte'], social_handles: ['alfa.ro'], ads_advertiser_ids: ['AR12345678'] }, { name: 'Beta', domain: null, listening_keywords: [], social_handles: [], ads_advertiser_ids: [] }] } }])
    expect(fake.calls).toEqual([])
  })

  it('createCompetitorSetVersion: mesajul în română al funcției SQL ajunge în interfață; alte erori și forme greșite, mesaj generic', async () => {
    const past = 'Data de la care se aplică versiunea nu poate fi în trecut (azi este 2026-11-23, Europe/Bucharest); doar prima versiune a setului poate începe în trecut'
    const input = { effective_from: '2026-11-01', note: null, members: [{ name: 'Alfa', domain: null, listening_keywords: [], social_handles: [], ads_advertiser_ids: [] }] }
    const refused = fakeDataClient({ rpc: () => ({ error: { code: '22023', message: past } }) })
    expect(await createSupabaseConfig(refused.client, NOW).createCompetitorSetVersion('b1', input)).toEqual({ kind: 'error', message: past })
    const internal = fakeDataClient({ rpc: () => ({ error: { code: 'XX000', message: 'relation "x" does not exist' } }) })
    const r = await createSupabaseConfig(internal.client, NOW).createCompetitorSetVersion('b1', input)
    expect(r.kind === 'error' && r.message).not.toMatch(/relation/)
    const odd = fakeDataClient({ rpc: () => ({ data: [{ version: '1' }] }) })
    expect((await createSupabaseConfig(odd.client, NOW).createCompetitorSetVersion('b1', input)).kind).toBe('error')
  })

  it('competitorSuggestions: funcția source-credentials, acțiunea competitor_suggestions; răspuns verificat', async () => {
    const body = {
      brand_id: 'b1',
      planable: { outcome: 'ok', message: null, competitors: [{ platform: 'instagram', handle: 'alfa', name: 'Alfa', tracked_from: ['Brand'] }], pages_checked: 1, notes: [] },
      seomonitor: { outcome: 'not_connected', message: 'Clientul nu are SEOmonitor conectat.', since: '2026-07-26', domains: [] },
    }
    const fake = fakeDataClient({ invoke: () => ({ data: body }) })
    const r = await createSupabaseConfig(fake.client, NOW).competitorSuggestions('b1')
    expect(fake.invocations).toEqual([{ name: 'source-credentials', body: { action: 'competitor_suggestions', brand_id: 'b1' } }])
    expect(r).toEqual({ kind: 'ready', data: { planable: { outcome: 'ok', message: null, competitors: body.planable.competitors, notes: [] }, seomonitor: { outcome: 'not_connected', message: body.seomonitor.message, since: '2026-07-26', domains: [] } } })
    const odd = fakeDataClient({ invoke: () => ({ data: { ...body, planable: { ...body.planable, outcome: 'maybe' } } }) })
    expect((await createSupabaseConfig(odd.client, NOW).competitorSuggestions('b1')).kind).toBe('error')
    const refused = fakeDataClient({ invoke: () => ({ error: { context: { json: async () => ({ error: 'Doar agency_admin al clientului poate gestiona sursele.' }) } } }) })
    expect(await createSupabaseConfig(refused.client, NOW).competitorSuggestions('b1')).toEqual({ kind: 'error', message: 'Doar agency_admin al clientului poate gestiona sursele.' })
  })

  it('aliasurile: „Sursă neconectată" cu motiv (nu există tabel)', async () => {
    const { client } = fakeDataClient()
    expect((await createSupabaseConfig(client, NOW).aliases('b1')).kind).toBe('not_connected')
  })

  it('maparea SEOmonitor: ultima versiune în vigoare per grup, fără cele viitoare', async () => {
    const row = (o: Record<string, unknown>) => ({ campaign_id: '1', group_id: '10', version: 1, effective_from: '2026-09-01', mapping_kind: 'brand', brand_id: 'b1', brand_type: 'branded', is_primary_visibility: false, note: null, ...o })
    const { client } = fakeDataClient({ tables: { seomonitor_group_mappings: [row({}), row({ version: 2, effective_from: '2026-10-01', brand_type: 'nonbranded' }), row({ version: 3, effective_from: '2026-12-01' }), row({ group_id: '11', mapping_kind: 'excluded', brand_id: null, brand_type: null })] } })
    const r = await createSupabaseConfig(client, NOW).seomonitorMappings()
    if (r.kind !== 'ready') throw new Error('nu e ready')
    expect(r.data.map((m) => [m.group_id, m.version, m.kind])).toEqual(expect.arrayContaining([['10', 2, 'brand'], ['11', 1, 'excluded']]))
    expect(r.data).toHaveLength(2)
  })

  it('saveSeomonitorMappings: versiunea următoare per grup, în vigoare de ieri, cu autorul sesiunii; filtrat pe client și conexiune', async () => {
    const { client, calls } = fakeDataClient({
      userId: 'u-admin',
      tables: {
        seomonitor_group_mappings: [
          { tenant_id: 't1', source_id: 's1', campaign_id: '501', group_id: '12', version: 2 },
          { tenant_id: 't1', source_id: 's1', campaign_id: '501', group_id: '12', version: 1 },
          { tenant_id: 't2', source_id: 's9', campaign_id: '501', group_id: '13', version: 7 },
        ],
      },
    })
    const r = await createSupabaseConfig(client, NOW).saveSeomonitorMappings('t1', 's1', [
      { campaign_id: '501', group_id: '12', kind: 'brand', brand_id: 'b1', brand_type: 'branded', is_primary_visibility: true },
      { campaign_id: '501', group_id: '13', kind: 'excluded', brand_id: null, brand_type: null, is_primary_visibility: false },
    ])
    expect(r).toEqual({ kind: 'ready', data: { effective_from: '2026-10-07' } })
    const read = calls.find((c) => c.op === 'select' && c.table === 'seomonitor_group_mappings')!
    expect(read.filters).toEqual(expect.arrayContaining([['tenant_id', 'eq', 't1'], ['source_id', 'eq', 's1']]))
    const insert = calls.find((c) => c.op === 'insert')!.payload as Array<Record<string, unknown>>
    expect(insert.map((i) => [i.group_id, i.version, i.mapping_kind, i.effective_from, i.created_by])).toEqual([
      ['12', 3, 'brand', '2026-10-07', 'u-admin'],
      ['13', 1, 'excluded', '2026-10-07', 'u-admin'],
    ])
    expect(insert[1]).toMatchObject({ brand_id: null, brand_type: null, is_primary_visibility: false })
  })

  it('saveSeomonitorMappings: fără sesiune sau fără drept, mesaj clar', async () => {
    const row = [{ campaign_id: '1', group_id: '2', kind: 'excluded' as const, brand_id: null, brand_type: null, is_primary_visibility: false }]
    expect((await createSupabaseConfig(fakeDataClient({ userId: null }).client, NOW).saveSeomonitorMappings('t1', 's1', row)).kind).toBe('error')
    const denied = await createSupabaseConfig(fakeDataClient({ errors: { 'seomonitor_group_mappings:insert': { code: '42501', message: 'rls' } } }).client, NOW).saveSeomonitorMappings('t1', 's1', row)
    expect(denied).toEqual({ kind: 'error', message: 'Doar administratorii agenției pot mapa grupurile SEOmonitor.' })
  })
})

describe('termenii de brand (decizia BA)', () => {
  const brand = { id: 'b1', tenant_id: 't1' }
  const wire = () => JSON.parse(JSON.stringify(termsSample())) as Record<string, any>

  it('lista vine întreagă din `brand_terms_status`, validată', async () => {
    const { client, rpcs, calls } = fakeDataClient({ rpc: () => ({ data: wire() }) })
    expect(await createSupabaseConfig(client).brandTerms('b1')).toEqual({ kind: 'ready', data: termsSample() })
    expect(rpcs).toEqual([{ fn: 'brand_terms_status', args: { p_brand_id: 'b1' } }])
    expect(calls).toEqual([])
  })

  it('refuzul serverului e spus pe înțeles; un răspuns în afara contractului e eroare', async () => {
    const denied = fakeDataClient({ rpc: () => ({ error: { code: '42501', message: 'Termenii de brand sunt disponibili doar echipei agenției' } }) })
    expect(await createSupabaseConfig(denied.client).brandTerms('b1')).toEqual({ kind: 'error', message: 'Termenii de brand sunt disponibili doar echipei agenției cu acces la acest brand.' })
    const bad = fakeDataClient({ rpc: () => ({ data: { entities: [] } }) })
    expect((await createSupabaseConfig(bad.client).brandTerms('b1')).kind).toBe('error')
  })

  it.each<[string, (d: Record<string, any>) => void]>([
    ['fără dreptul de editare', (d) => { delete d.can_edit }],
    ['brandul nu e primul', (d) => { d.entities.reverse() }],
    ['brandul cu cheie', (d) => { d.entities[0].key = 'brand 1a' }],
    ['competitor fără cheie', (d) => { d.entities[1].key = null }],
    ['termen neurmărit, dar cu volum', (d) => { d.entities[0].terms[0].volume = 10 }],
    ['volum negativ', (d) => { d.entities[0].terms[1].volume = -1 }],
    ['termen gol', (d) => { d.entities[0].terms[1].term = '' }],
    ['fără `in_set`', (d) => { delete d.entities[3].in_set }],
  ])('lista: %s → respinsă', (_name, change) => {
    const d = wire()
    change(d)
    expect(parseBrandTerms(d)).toBeNull()
  })

  it('un termen nou se inserează cu tenantul, brandul, entitatea și autorul; textul pleacă așa cum a fost scris', async () => {
    const { client, calls } = fakeDataClient({ userId: 'u1' })
    expect(await createSupabaseConfig(client).addBrandTerm(brand, 'competitor 1', 'Competitor Unu')).toEqual({ kind: 'ready', data: null })
    expect(await createSupabaseConfig(client).addBrandTerm(brand, null, 'Urinal')).toEqual({ kind: 'ready', data: null })
    expect(calls).toEqual([
      { table: 'brand_terms', filters: [], op: 'insert', payload: { tenant_id: 't1', brand_id: 'b1', competitor: 'competitor 1', term: 'Competitor Unu', created_by: 'u1' } },
      { table: 'brand_terms', filters: [], op: 'insert', payload: { tenant_id: 't1', brand_id: 'b1', competitor: null, term: 'Urinal', created_by: 'u1' } },
    ])
  })

  it('erorile de scriere au mesaje pe înțeles, fără detalii de schemă; fără sesiune nu se scrie', async () => {
    const of = async (code: string) => createSupabaseConfig(fakeDataClient({ userId: 'u1', errors: { 'brand_terms:insert': { code, message: 'violates "brand_terms_term_check"' } } }).client).addBrandTerm(brand, null, 'x')
    expect(await of('23505')).toEqual({ kind: 'error', message: 'Termenul există deja în această listă.' })
    expect(await of('23514')).toEqual({ kind: 'error', message: 'Termenul trebuie să aibă între 2 și 80 de caractere și cel puțin o literă sau o cifră.' })
    expect(await of('23502')).toEqual({ kind: 'error', message: 'Termenul trebuie să aibă între 2 și 80 de caractere și cel puțin o literă sau o cifră.' })
    expect(await of('42501')).toEqual({ kind: 'error', message: 'Doar administratorul agenției și strategistul pot schimba termenii de brand.' })
    expect(await of('XX000')).toEqual({ kind: 'error', message: 'Termenul nu a putut fi salvat. Reîncearcă.' })
    const anon = fakeDataClient({ userId: null })
    expect((await createSupabaseConfig(anon.client).addBrandTerm(brand, null, 'urinal')).kind).toBe('error')
    expect(anon.calls).toEqual([])
  })

  it('ștergerea e filtrată pe tenant, brand și termen', async () => {
    const tables = { brand_terms: [{ id: 't1', tenant_id: 't1', brand_id: 'b1', term: 'a' }, { id: 't2', tenant_id: 't1', brand_id: 'b1', term: 'b' }, { id: 't1', tenant_id: 't1', brand_id: 'b2', term: 'a' }] }
    const { client, calls } = fakeDataClient({ tables })
    expect((await createSupabaseConfig(client).removeBrandTerm(brand, 't1')).kind).toBe('ready')
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ table: 'brand_terms', op: 'delete', filters: [['tenant_id', 'eq', 't1'], ['brand_id', 'eq', 'b1'], ['id', 'eq', 't1']] })
    const denied = fakeDataClient({ errors: { 'brand_terms:delete': { code: '42501', message: 'x' } } })
    expect(await createSupabaseConfig(denied.client).removeBrandTerm(brand, 't1')).toEqual({ kind: 'error', message: 'Doar administratorul agenției și strategistul pot schimba termenii de brand.' })
  })
})
