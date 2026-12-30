import { describe, expect, it } from 'vitest'
import type { QueryContext } from '../../contracts'
import { fakeDataClient } from '../../test/fakeDataClient'
import { createSupabaseInsights, createSupabaseMentions, parseReviewSummary, parseSourceTypes } from './listeningProvider'

const ctx: QueryContext = { brandId: 'b1', period: { preset: '28d', from: '2026-09-10', to: '2026-10-07' }, comparison: 'previous', filters: {} }
const mention = { id: 'h:1', brand_id: 'b1', source_name: 'instagram', author: null, published_at: '2026-10-05T12:00:00Z', text: 'bun', url: 'https://x.test/1', sentiment: null, reviewed_by: null, pv_flag: null }

const overviewRow = {
  connected: true,
  days: ['2026-10-06', '2026-10-07'],
  total: 3,
  series: [null, 3],
  platforms: [{ platform: 'instagram', mentions: 3, share: 100, values: [null, 3] }],
  engagement: { value: null, mentions_with_value: 0, mentions: 3, comparison: { start: '2026-10-04', end: '2026-10-05', value: null }, change: { relative_change: null, absolute_change: null, base_zero: false } },
  auto_sentiment: { total: 2, positive: 1, neutral: 1, negative: 0, unknown: 1, owned_excluded: 0, shares: { positive: 50, neutral: 50, negative: 0 }, net: 50 },
  top_voices: [],
  voices_basis: { external: 3, with_author: 0 },
  topics: [],
  topics_tracked: false,
  competition: null,
}

describe('createSupabaseMentions.overview (deciziile AI)', () => {
  it('citește brand_listening_overview cu perioada; `connected` nu ajunge în UI; lipsa (null) rămâne null', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: overviewRow }) })
    const r = await createSupabaseMentions(fake.client).overview(ctx)
    expect(fake.rpcs[0]).toEqual({ fn: 'brand_listening_overview', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07' } })
    expect(r.kind).toBe('ready')
    if (r.kind !== 'ready') return
    expect(r.data).not.toHaveProperty('connected')
    expect([r.data.series, r.data.engagement.value]).toEqual([[null, 3], null])
  })

  it('fără Listening conectat: not_connected, nu zero', async () => {
    const r = await createSupabaseMentions(fakeDataClient({ rpc: () => ({ data: { ...overviewRow, connected: false } }) }).client).overview(ctx)
    expect(r.kind).toBe('not_connected')
  })

  it.each([
    ['seria are altă lungime decât zilele', { series: [3] }],
    ['un număr vine ca text', { total: '3' }],
    ['o rețea fără serie', { platforms: [{ platform: 'x', mentions: 1, share: 100 }] }],
    ['sentimentul automat lipsește', { auto_sentiment: null }],
    ['competiția nu are entități', { competition: { set_version: 1 } }],
  ])('contract încălcat (%s): eroare, nu date parțiale', async (_name, patch) => {
    const r = await createSupabaseMentions(fakeDataClient({ rpc: () => ({ data: { ...overviewRow, ...patch } }) }).client).overview(ctx)
    expect(r.kind).toBe('error')
  })

  it('acces refuzat de server: mesajul de acces', async () => {
    const r = await createSupabaseMentions(fakeDataClient({ rpc: () => ({ data: null, error: { code: '42501', message: 'x' } }) }).client).overview(ctx)
    expect(r.kind === 'error' && r.message).toBe('Nu ai acces la acest spațiu de brand.')
  })
})

describe('createSupabaseMentions', () => {
  it('lista vine din brand_mentions cu filtrele și paginarea din UI', async () => {
    const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: { items: [mention], total: 1, page: 1, page_size: 20 } }) })
    const r = await createSupabaseMentions(client).list(ctx, { sentiment: 'unreviewed', source: 'instagram', author: null, page: 1, page_size: 20 })
    expect(r.kind === 'ready' && r.data.items[0]!.sentiment).toBeNull()
    expect(rpcs[0]).toMatchObject({ fn: 'brand_mentions', args: { p_sentiment: 'unreviewed', p_source: 'instagram', p_page: 1 } })
  })

  it('platformele perioadei vin numărate de server (decizia CC); un server mai vechi nu le trimite, iar intrările stricate se sar', async () => {
    const page = { items: [mention], total: 5, page: 1, page_size: 10 }
    const withPlatforms = fakeDataClient({ rpc: () => ({ data: { ...page, platforms: [{ platform: 'instagram', total: 3 }, { platform: 'necunoscută', total: 2 }, { platform: '', total: 1 }, { platform: 'web' }, null] } }) })
    const r = await createSupabaseMentions(withPlatforms.client).list(ctx, { sentiment: null, source: 'instagram', author: null, page: 1, page_size: 10 })
    expect(r.kind === 'ready' && r.data.platforms).toEqual([{ platform: 'instagram', total: 3 }, { platform: 'necunoscută', total: 2 }])
    const older = fakeDataClient({ rpc: () => ({ data: page }) })
    const o = await createSupabaseMentions(older.client).list(ctx, { sentiment: null, source: null, author: null, page: 1, page_size: 10 })
    expect(o.kind === 'ready' && o.data.platforms).toEqual([])
  })

  it('lista platformelor brandului vine de la server, nu dintr-o citire a tabelului tăiată la 1000 de rânduri', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: ['facebook', 'instagram', 'necunoscută', '', 7] }) })
    const r = await createSupabaseMentions(fake.client).sources('b1')
    expect(fake.rpcs).toEqual([{ fn: 'brand_mention_platforms', args: { p_brand_id: 'b1' } }])
    expect(fake.calls.filter((c) => c.table === 'mentions')).toEqual([])
    expect(r).toEqual({ kind: 'ready', data: ['facebook', 'instagram', 'necunoscută'] })
    const denied = await createSupabaseMentions(fakeDataClient({ rpc: () => ({ data: null, error: { code: '42501' } }) }).client).sources('b1')
    expect(denied).toMatchObject({ kind: 'error', message: 'Nu ai acces la acest spațiu de brand.' })
    const broken = await createSupabaseMentions(fakeDataClient({ rpc: () => ({ data: { nu: 'listă' } }) }).client).sources('b1')
    expect(broken.kind).toBe('error')
  })

  it('mențiunile fără conținut vin numărate separat; un server mai vechi, care nu trimite câmpul, înseamnă zero', async () => {
    const withCount = fakeDataClient({ rpc: () => ({ data: { items: [mention], total: 1, page: 1, page_size: 20, without_content: 1068 } }) })
    const r = await createSupabaseMentions(withCount.client).list(ctx, { sentiment: null, source: null, author: null, page: 1, page_size: 20 })
    expect(r.kind === 'ready' && [r.data.total, r.data.without_content, r.data.items.length]).toEqual([1, 1068, 1])
    const older = fakeDataClient({ rpc: () => ({ data: { items: [mention], total: 1, page: 1, page_size: 20 } }) })
    const o = await createSupabaseMentions(older.client).list(ctx, { sentiment: null, source: null, author: null, page: 1, page_size: 20 })
    expect(o.kind === 'ready' && o.data.without_content).toBe(0)
    const dist = { connected: true, total: 2, positive: 1, neutral: 1, negative: 0, unreviewed: 3, owned_excluded: 0, shares: { positive: 50, neutral: 50, negative: 0 } }
    const s1 = await createSupabaseMentions(fakeDataClient({ rpc: () => ({ data: { ...dist, without_content: 7 } }) }).client).sentiment(ctx)
    expect(s1.kind === 'ready' && [s1.data.unreviewed, s1.data.without_content]).toEqual([3, 7])
    const s2 = await createSupabaseMentions(fakeDataClient({ rpc: () => ({ data: dist }) }).client).sentiment(ctx)
    expect(s2.kind === 'ready' && s2.data.without_content).toBe(0)
  })

  it('mențiunile în altă limbă (deciziile AC) vin numărate separat; un server mai vechi, fără câmp, înseamnă zero', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: { items: [mention], total: 1, page: 1, page_size: 20, without_content: 0, other_language: 42 } }) })
    const r = await createSupabaseMentions(fake.client).list(ctx, { sentiment: null, source: null, author: null, page: 1, page_size: 20 })
    expect(r.kind === 'ready' && r.data.other_language).toBe(42)
    // Implicit, limba nu se trimite: serverul aplică „doar română”.
    expect(fake.rpcs[0]!.args).not.toHaveProperty('p_language')
    const all = fakeDataClient({ rpc: () => ({ data: { items: [mention], total: 1, page: 1, page_size: 20, without_content: 0, other_language: 0 } }) })
    await createSupabaseMentions(all.client).list(ctx, { sentiment: null, source: null, author: null, language: 'all', page: 1, page_size: 20 })
    expect(all.rpcs[0]).toEqual({ fn: 'brand_mentions', args: expect.objectContaining({ p_language: 'all' }) })
    const older = fakeDataClient({ rpc: () => ({ data: { items: [mention], total: 1, page: 1, page_size: 20 } }) })
    const o = await createSupabaseMentions(older.client).list(ctx, { sentiment: null, source: null, author: null, page: 1, page_size: 20 })
    expect(o.kind === 'ready' && o.data.other_language).toBe(0)
    const dist = { connected: true, total: 2, positive: 1, neutral: 1, negative: 0, unreviewed: 3, owned_excluded: 0, without_content: 0, shares: { positive: 50, neutral: 50, negative: 0 } }
    const s1 = await createSupabaseMentions(fakeDataClient({ rpc: () => ({ data: { ...dist, other_language: 9 } }) }).client).sentiment(ctx)
    expect(s1.kind === 'ready' && s1.data.other_language).toBe(9)
    const s2 = await createSupabaseMentions(fakeDataClient({ rpc: () => ({ data: dist }) }).client).sentiment(ctx)
    expect(s2.kind === 'ready' && s2.data.other_language).toBe(0)
  })

  it('fără Listening conectat: sentimentul e „Sursă neconectată”, nu zero', async () => {
    const { client } = fakeDataClient({ rpc: () => ({ data: { connected: false, total: 0, positive: 0, neutral: 0, negative: 0, unreviewed: 0, owned_excluded: 0, shares: { positive: null, neutral: null, negative: null } } }) })
    expect((await createSupabaseMentions(client).sentiment(ctx)).kind).toBe('not_connected')
  })

  it('cont propriu (D-22): filtrul de autor ajunge la server; fără owned_excluded, răspunsul încalcă contractul', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: { items: [], total: 1, page: 1, page_size: 20 } }) })
    await createSupabaseMentions(fake.client).list(ctx, { sentiment: null, source: null, author: 'owned', page: 1, page_size: 20 })
    expect(fake.rpcs[0]).toEqual({ fn: 'brand_mentions', args: expect.objectContaining({ p_author: 'owned' }) })
    const old = fakeDataClient({ rpc: () => ({ data: { connected: true, total: 0, positive: 0, neutral: 0, negative: 0, unreviewed: 0, shares: { positive: null, neutral: null, negative: null } } }) })
    expect((await createSupabaseMentions(old.client).sentiment(ctx)).kind).toBe('error')
  })

  it('marcarea PV trimite doar referința; textul îl completează serverul', async () => {
    const { client, calls } = fakeDataClient({ userId: 'u-12345678' })
    await createSupabaseMentions(client).pvFlag('b1', { kind: 'mention', id: 'h:1' })
    expect(calls.find((c) => c.op === 'insert')).toMatchObject({ table: 'pv_flags', payload: { brand_id: 'b1', entity_type: 'mention', entity_ref: 'h:1' } })
  })
})

describe('revizuirea sentimentului (decizia BE)', () => {
  const summary = { connected: true, can_review: true, reviewed: 5, measured: 4, unmeasured: 1, median_seconds: 8100 }

  it('rezumatul vine din brand_mention_review_summary, cu perioada; `connected` nu ajunge în UI', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: summary }) })
    const r = await createSupabaseMentions(fake.client).reviewSummary(ctx)
    expect(fake.rpcs).toEqual([{ fn: 'brand_mention_review_summary', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07' } }])
    expect(r).toEqual({ kind: 'ready', data: { can_review: true, reviewed: 5, measured: 4, unmeasured: 1, median_seconds: 8100 } })
  })

  it('fără revizuiri: zero revizuite și mediana lipsă (null), nu zero', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: { connected: true, can_review: false, reviewed: 0, measured: 0, unmeasured: 0, median_seconds: null } }) })
    const r = await createSupabaseMentions(fake.client).reviewSummary(ctx)
    expect(r.kind === 'ready' && r.data.median_seconds).toBeNull()
    expect(r.kind === 'ready' && r.data.reviewed).toBe(0)
  })

  it('fără Listening conectat: not_connected; acces refuzat: mesajul de acces', async () => {
    const off = fakeDataClient({ rpc: () => ({ data: { ...summary, connected: false } }) })
    expect((await createSupabaseMentions(off.client).reviewSummary(ctx)).kind).toBe('not_connected')
    const denied = fakeDataClient({ rpc: () => ({ data: null, error: { code: '42501', message: 'x' } }) })
    expect(await createSupabaseMentions(denied.client).reviewSummary(ctx)).toEqual({ kind: 'error', message: 'Nu ai acces la acest spațiu de brand.' })
  })

  it('un răspuns care nu respectă forma e eroare de contract, nu un card cu valori parțiale', async () => {
    const bad: unknown[] = [
      null,
      [],
      'x',
      { ...summary, connected: undefined },
      { ...summary, can_review: 'true' },
      { ...summary, reviewed: '5' },
      { ...summary, reviewed: 5.5, measured: 4.5 },
      { ...summary, reviewed: -1, measured: -2 },
      { ...summary, reviewed: 6 }, // părțile nu se adună la total
      { ...summary, unmeasured: null },
      { ...summary, median_seconds: null }, // e ce măsura, dar mediana lipsește
      { ...summary, median_seconds: '8100' },
      { ...summary, median_seconds: -5 },
      { ...summary, median_seconds: Number.NaN },
      { ...summary, measured: 0, unmeasured: 5 }, // nimic de măsurat, dar a venit o mediană
      { ...summary, reviewed: 0, measured: 0, unmeasured: 0, median_seconds: 0 }, // zero în loc de lipsă
    ]
    for (const d of bad) expect(parseReviewSummary(d), JSON.stringify(d)).toBeNull()
    expect(parseReviewSummary({ ...summary, measured: 0, unmeasured: 5, median_seconds: null })).not.toBeNull()
    expect(parseReviewSummary({ ...summary, median_seconds: 0 })).toMatchObject({ median_seconds: 0 })
    const fake = fakeDataClient({ rpc: () => ({ data: bad[8] }) })
    expect((await createSupabaseMentions(fake.client).reviewSummary(ctx)).kind).toBe('error')
  })

  it('eticheta pleacă în jurnal doar cu brandul, mențiunea și sentimentul; restul îl pune serverul', async () => {
    const { client, calls } = fakeDataClient({ userId: 'me' })
    const r = await createSupabaseMentions(client).review('b1', 'h:1', 'negative')
    expect(r).toEqual({ kind: 'ready', data: null })
    expect(calls.map((c) => [c.table, c.op, c.payload])).toEqual([['mention_reviews', 'insert', { brand_id: 'b1', mention_native_id: 'h:1', sentiment: 'negative' }]])
  })

  it('refuzul serverului ajunge la utilizator cu mesajul lui; o eroare tehnică primește un text general', async () => {
    const err = (e: { code?: string; message: string }) => fakeDataClient({ errors: { mention_reviews: e } }).client
    expect(await createSupabaseMentions(err({ code: '42501', message: 'Doar strategistul sau administratorul agenției poate revizui sentimentul' })).review('b1', 'h:1', 'positive'))
      .toEqual({ kind: 'error', message: 'Doar strategistul sau administratorul agenției poate revizui sentimentul.' })
    expect(await createSupabaseMentions(err({ code: '23514', message: 'Mențiunea are deja această etichetă' })).review('b1', 'h:1', 'positive'))
      .toEqual({ kind: 'error', message: 'Mențiunea are deja această etichetă.' })
    expect(await createSupabaseMentions(err({ code: 'P0002', message: 'Mențiune inexistentă' })).review('b1', 'h:1', 'positive'))
      .toEqual({ kind: 'error', message: 'Mențiunea nu mai există. Reîncarcă lista.' })
    expect(await createSupabaseMentions(err({ code: '23514', message: 'new row for relation "mention_reviews" violates check constraint "mention_reviews_sentiment_check"' })).review('b1', 'h:1', 'positive'))
      .toEqual({ kind: 'error', message: 'Eticheta nu a putut fi salvată. Reîncearcă.' })
    expect(await createSupabaseMentions(err({ code: '42501', message: 'permission denied for table mention_reviews' })).review('b1', 'h:1', 'positive'))
      .toEqual({ kind: 'error', message: 'Nu ai dreptul să faci această modificare.' })
  })
})

describe('„De unde vin mențiunile” (decizia BF)', () => {
  const row = {
    connected: true,
    total: 10,
    without_content: 3,
    types: [
      { type: 'social', mentions: 6, share_pct: 60, without_content: 0 },
      { type: 'web', mentions: 3, share_pct: 30, without_content: 3 },
      { type: 'forum', mentions: 1, share_pct: 10, without_content: 0 },
    ],
  }

  it('vine din brand_mention_source_types, cu perioada; ordinea e a serverului; `connected` nu ajunge în UI', async () => {
    const fake = fakeDataClient({ rpc: () => ({ data: row }) })
    const r = await createSupabaseMentions(fake.client).sourceTypes(ctx)
    expect(fake.rpcs).toEqual([{ fn: 'brand_mention_source_types', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07' } }])
    expect(r).toEqual({ kind: 'ready', data: { total: 10, without_content: 3, types: row.types } })
  })

  it('fără mențiuni în perioadă: zero și lista goală; fără Listening conectat: not_connected; acces refuzat: mesajul de acces', async () => {
    const empty = fakeDataClient({ rpc: () => ({ data: { connected: true, total: 0, without_content: 0, types: [] } }) })
    expect(await createSupabaseMentions(empty.client).sourceTypes(ctx)).toEqual({ kind: 'ready', data: { total: 0, without_content: 0, types: [] } })
    const off = fakeDataClient({ rpc: () => ({ data: { connected: false } }) })
    expect((await createSupabaseMentions(off.client).sourceTypes(ctx)).kind).toBe('not_connected')
    const denied = fakeDataClient({ rpc: () => ({ data: null, error: { code: '42501', message: 'x' } }) })
    expect(await createSupabaseMentions(denied.client).sourceTypes(ctx)).toEqual({ kind: 'error', message: 'Nu ai acces la acest spațiu de brand.' })
  })

  it('un răspuns care nu respectă forma e eroare de contract', async () => {
    const t = row.types
    const bad: unknown[] = [
      null,
      [],
      {},
      { ...row, connected: 'true' },
      { ...row, total: '10' },
      { ...row, total: 11 }, // tipurile nu se adună la total
      { ...row, without_content: 2 }, // cele fără conținut nu se adună
      { ...row, without_content: 11 },
      { ...row, types: null },
      { ...row, types: [...t, null] },
      { ...row, types: [{ ...t[0], type: 'press' }, t[1], t[2]] }, // tip necunoscut
      { ...row, types: [t[0], t[1], { ...t[2], type: 'social' }] }, // același tip de două ori
      { ...row, total: 9, types: [t[0], t[1], { ...t[2], mentions: 0 }] }, // tip fără mențiuni
      { ...row, types: [{ ...t[0], mentions: 6.5 }, t[1], t[2]] },
      { ...row, types: [{ ...t[0], share_pct: null }, t[1], t[2]] },
      { ...row, types: [{ ...t[0], share_pct: 160 }, t[1], t[2]] },
      { ...row, types: [{ ...t[0], share_pct: '60' }, t[1], t[2]] },
      { ...row, without_content: 7, types: [{ ...t[0], without_content: 7 }, { ...t[1], without_content: 0 }, t[2]] }, // mai multe fără conținut decât mențiuni
    ]
    for (const d of bad) expect(parseSourceTypes(d), JSON.stringify(d)).toBeNull()
    expect(parseSourceTypes(row)).not.toBeNull()
    const fake = fakeDataClient({ rpc: () => ({ data: bad[5] }) })
    expect((await createSupabaseMentions(fake.client).sourceTypes(ctx)).kind).toBe('error')
  })
})

describe('createSupabaseInsights', () => {
  it('analizele vin din brand_insights; un status necunoscut încalcă contractul', async () => {
    const person = { name: 'Ana Pop', role: 'Echipa agenției' }
    const ok = fakeDataClient({ rpc: () => ({ data: [{ id: 'i1', status: 'published', author: person, evidence: [], actions: [{ id: 'a1', owner: person }] }] }) })
    const r = await createSupabaseInsights(ok.client).list(ctx)
    expect(r.kind).toBe('ready')
    // Rolul trimis de server poartă în aplicație numele aprobat (decizia CG).
    if (r.kind === 'ready') expect([r.data[0]?.author.role, r.data[0]?.actions[0]?.owner.role]).toEqual(['Echipa Analyzator', 'Echipa Analyzator'])
    const bad = fakeDataClient({ rpc: () => ({ data: [{ id: 'i1', status: 'inventat', evidence: [], actions: [] }] }) })
    expect((await createSupabaseInsights(bad.client).list(ctx)).kind).toBe('error')
  })
})

describe('analize: scrieri (Supabase)', () => {
  const brand = { id: 'b1', tenant_id: 't1', tenant_name: 'Client', is_demo: false, name: 'Brand', category: null, domain: null }
  const draft = { title: '  Trafic în scădere ', period: { from: '2026-10-01', to: '2026-10-07' }, summary: 'Constatare', interpretation: 'Interpretare', limits: 'Limite', evidence_keys: ['ga4_sessions', 'seomonitor_visibility_latest'] }

  it('ciornă nouă: tenantul și brandul vin din brand, autorul din sesiune; statusul nu se trimite niciodată', async () => {
    const { client, calls } = fakeDataClient({ userId: 'me' })
    const r = await createSupabaseInsights(client).saveDraft(brand, null, draft)
    expect(r).toEqual({ kind: 'ready', data: { id: 'new-id' } })
    const insert = calls.find((c) => c.table === 'insights' && c.op === 'insert')?.payload as Record<string, unknown>
    expect(insert).toEqual({ tenant_id: 't1', brand_id: 'b1', author_id: 'me', title: 'Trafic în scădere', period_start: '2026-10-01', period_end: '2026-10-07', period_kind: 'custom', summary: 'Constatare', interpretation: 'Interpretare', limits: 'Limite' })
    expect(insert).not.toHaveProperty('status')
    // Dovezile: câte un rând pe metrică; SEOmonitor primește device-ul cerut la îngheț.
    expect(calls.find((c) => c.table === 'evidence_links' && c.op === 'insert')?.payload).toEqual([
      { tenant_id: 't1', brand_id: 'b1', insight_id: 'new-id', kind: 'metric', metric_key: 'ga4_sessions', options: {} },
      { tenant_id: 't1', brand_id: 'b1', insight_id: 'new-id', kind: 'metric', metric_key: 'seomonitor_visibility_latest', options: { device: 'desktop' } },
    ])
  })

  it('editare: actualizează doar ciorna brandului și potrivește dovezile (scoate ce nu mai e bifat, adaugă ce lipsește)', async () => {
    const tables = { evidence_links: [{ id: 'e1', insight_id: 'i1', kind: 'metric', metric_key: 'ga4_sessions' }, { id: 'e2', insight_id: 'i1', kind: 'metric', metric_key: 'gsc_clicks' }, { id: 'e9', insight_id: 'alta', kind: 'metric', metric_key: 'gsc_clicks' }] }
    const { client, calls } = fakeDataClient({ tables })
    const r = await createSupabaseInsights(client).saveDraft(brand, 'i1', { ...draft, evidence_keys: ['ga4_sessions', 'mentions_count'] })
    expect(r).toEqual({ kind: 'ready', data: { id: 'i1' } })
    expect(calls.find((c) => c.table === 'insights' && c.op === 'update')?.filters).toEqual([['id', 'eq', 'i1'], ['brand_id', 'eq', 'b1']])
    expect(calls.find((c) => c.table === 'evidence_links' && c.op === 'delete')?.filters).toEqual([['id', 'in', ['e2']]])
    expect(calls.find((c) => c.table === 'evidence_links' && c.op === 'insert')?.payload).toEqual([{ tenant_id: 't1', brand_id: 'b1', insight_id: 'i1', kind: 'metric', metric_key: 'mentions_count', options: {} }])
    // Dovada altei analize rămâne neatinsă.
    expect(tables.evidence_links.map((e) => e.id).sort()).toEqual(['e1', 'e9'])
  })

  it('fără sesiune nu se scrie nimic', async () => {
    const { client, calls } = fakeDataClient({ userId: null })
    expect((await createSupabaseInsights(client).saveDraft(brand, null, draft)).kind).toBe('error')
    expect((await createSupabaseInsights(client).addAction(brand, 'i1', { title: 'x', due: null, effort: null, tracked_metric_key: null })).kind).toBe('error')
    expect(calls).toHaveLength(0)
  })

  it('statusul se schimbă doar prin jurnalele de tranziții', async () => {
    const { client, calls } = fakeDataClient()
    const p = createSupabaseInsights(client)
    await p.transition('i1', 'draft', '  Lipsește comparația  ')
    await p.transition('i1', 'published')
    await p.transitionAction('a1', { to: 'measured', result_note: ' +3 p.p. ' })
    await p.transitionAction('a1', { to: 'cancelled', reason: 'Nu mai e nevoie' })
    expect(calls.map((c) => [c.table, c.op, c.payload])).toEqual([
      ['insight_transitions', 'insert', { insight_id: 'i1', to_status: 'draft', reason: 'Lipsește comparația' }],
      ['insight_transitions', 'insert', { insight_id: 'i1', to_status: 'published', reason: null }],
      ['action_transitions', 'insert', { action_id: 'a1', to_status: 'measured', reason: null, result_note: '+3 p.p.' }],
      ['action_transitions', 'insert', { action_id: 'a1', to_status: 'cancelled', reason: 'Nu mai e nevoie', result_note: null }],
    ])
  })

  it('acțiune nouă: responsabilul e utilizatorul curent; efortul și indicatorul goale rămân NULL', async () => {
    const { client, calls } = fakeDataClient({ userId: 'me' })
    await createSupabaseInsights(client).addAction(brand, 'i1', { title: ' Rescrie pagina ', due: '2026-11-20', effort: '  ', tracked_metric_key: null })
    expect(calls[0]?.payload).toEqual({ tenant_id: 't1', brand_id: 'b1', insight_id: 'i1', title: 'Rescrie pagina', responsible_user_id: 'me', due_date: '2026-11-20', effort: null, tracked_metric_key: null })
  })

  it('acțiune nouă: prioritatea pleacă doar când a fost aleasă (decizia BB); nestabilită nu se trimite ca 0 sau ca null', async () => {
    const chosen = fakeDataClient({ userId: 'me' })
    await createSupabaseInsights(chosen.client).addAction(brand, 'i1', { title: 'Audit', due: null, effort: null, tracked_metric_key: null, priority: 1 })
    expect(chosen.calls[0]).toMatchObject({ table: 'actions', op: 'insert' })
    expect(chosen.calls[0]?.payload).toMatchObject({ priority: 1 })
    const unset = fakeDataClient({ userId: 'me' })
    await createSupabaseInsights(unset.client).addAction(brand, 'i1', { title: 'Audit', due: null, effort: null, tracked_metric_key: null, priority: null })
    expect(unset.calls[0]?.payload).not.toHaveProperty('priority')
  })

  it('adnotare nouă (decizia BB): pleacă brandul cu tenantul lui, ziua, eticheta, modulele și autorul; nimic altceva', async () => {
    const { client, calls } = fakeDataClient({ userId: 'me' })
    expect(await createSupabaseInsights(client).addAnnotation(brand, { date: '2026-11-14', label: 'Start campanie', modules: ['seo', 'traffic'] })).toEqual({ kind: 'ready', data: null })
    expect(calls.map((c) => [c.table, c.op, c.payload])).toEqual([['annotations', 'insert', { tenant_id: 't1', brand_id: 'b1', occurred_on: '2026-11-14', label: 'Start campanie', modules: ['seo', 'traffic'], created_by: 'me' }]])
  })

  it('adnotare nouă: fiecare refuz al bazei de date are mesajul lui; fără sesiune nu pleacă nimic', async () => {
    const ask = async (code: string) => createSupabaseInsights(fakeDataClient({ userId: 'me', errors: { 'annotations:insert': { code, message: 'x' } } }).client).addAnnotation(brand, { date: '2026-11-14', label: 'Start', modules: [] })
    expect(await ask('23505')).toEqual({ kind: 'error', message: 'Există deja o adnotare cu această etichetă în aceeași zi.' })
    expect(await ask('23514')).toEqual({ kind: 'error', message: 'Adnotarea are nevoie de o dată și de o etichetă de cel mult 30 de caractere.' })
    expect(await ask('42501')).toEqual({ kind: 'error', message: 'Doar echipa Analyzator poate nota evenimente pe grafice.' })
    expect(await ask('XX000')).toEqual({ kind: 'error', message: 'Adnotarea nu a putut fi salvată. Reîncearcă.' })
    const anon = fakeDataClient({ userId: null })
    expect(await createSupabaseInsights(anon.client).addAnnotation(brand, { date: '2026-11-14', label: 'Start', modules: [] })).toEqual({ kind: 'error', message: 'Sesiunea a expirat. Autentifică-te din nou.' })
    expect(anon.calls).toEqual([])
  })

  it('ștergerea unei adnotări e legată de tenant și de brand, nu doar de id', async () => {
    const { client, calls } = fakeDataClient({ userId: 'me' })
    expect(await createSupabaseInsights(client).removeAnnotation(brand, 'n1')).toEqual({ kind: 'ready', data: null })
    expect(calls[0]).toMatchObject({ table: 'annotations', op: 'delete' })
    expect(calls[0]?.filters).toEqual([['tenant_id', 'eq', 't1'], ['brand_id', 'eq', 'b1'], ['id', 'eq', 'n1']])
    const refused = fakeDataClient({ userId: 'me', errors: { 'annotations:delete': { code: '42501', message: 'x' } } })
    expect(await createSupabaseInsights(refused.client).removeAnnotation(brand, 'n1')).toEqual({ kind: 'error', message: 'Doar echipa Analyzator poate șterge adnotări.' })
  })

  it('mesajele triggerelor noastre ajung la utilizator; erorile de schemă rămân generice', async () => {
    const ask = async (error: { code?: string; message: string }) => createSupabaseInsights(fakeDataClient({ errors: { 'insight_transitions:insert': error } }).client).transition('i1', 'in_review')
    expect(await ask({ code: '23514', message: 'Analiza nu poate fi trimisă la review; lipsesc: limite, dovezi' })).toEqual({ kind: 'error', message: 'Analiza nu poate fi trimisă la review; lipsesc: limite, dovezi.' })
    expect(await ask({ code: '42501', message: 'Doar strategist sau agency_admin poate publica' })).toEqual({ kind: 'error', message: 'Doar strategist sau agency_admin poate publica.' })
    expect(await ask({ code: '42501', message: 'new row violates row-level security policy for table "insight_transitions"' })).toEqual({ kind: 'error', message: 'Nu ai dreptul să faci această modificare.' })
    expect(await ask({ code: '23514', message: 'new row for relation "insights" violates check constraint "insights_title_check"' })).toEqual({ kind: 'error', message: 'Statusul analizei nu a putut fi schimbat. Reîncearcă.' })
    expect(await ask({ code: 'XX000', message: 'Tranziție nepermisă' })).toEqual({ kind: 'error', message: 'Statusul analizei nu a putut fi schimbat. Reîncearcă.' })
  })

  it('versiune nouă: pleacă textele și `supersedes_id`; versiunea, dovezile și recomandările le pune serverul', async () => {
    const { client, calls } = fakeDataClient({ userId: 'me' })
    const insight = { id: 'i1', brand_id: 'b1', title: 'Analiză', summary: 'C', interpretation: 'I', author: { id: 'a', name: 'A', role: '' }, period: { from: '2026-10-01', to: '2026-10-07' }, status: 'published' as const, evidence: [], limits: 'L', actions: [], updated_at: '', published_at: '' }
    expect(await createSupabaseInsights(client).supersede(brand, insight)).toEqual({ kind: 'ready', data: { id: 'new-id' } })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.payload).toEqual({ tenant_id: 't1', brand_id: 'b1', author_id: 'me', supersedes_id: 'i1', title: 'Analiză', period_start: '2026-10-01', period_end: '2026-10-07', period_kind: 'custom', summary: 'C', interpretation: 'I', limits: 'L' })
  })

  it('recomandările: inserare cu brandul și analiza; ștergere doar pe ID', async () => {
    const tables = { recommendations: [{ id: 'r1' }, { id: 'r2' }] }
    const { client, calls } = fakeDataClient({ tables })
    const p = createSupabaseInsights(client)
    await p.addRecommendation(brand, 'i1', { problem: ' P ', action: ' A ', expected_benefit: ' B ', priority: 1 })
    expect(calls[0]?.payload).toEqual({ tenant_id: 't1', brand_id: 'b1', insight_id: 'i1', problem: 'P', action: 'A', expected_benefit: 'B', priority: 1 })
    await p.deleteRecommendation('r1')
    expect(tables.recommendations).toEqual([{ id: 'r2' }])
  })

  it('răspunsul clientului: pleacă doar recomandarea, răspunsul și motivul; brandul, autorul și data le pune serverul', async () => {
    const { client, calls } = fakeDataClient()
    const p = createSupabaseInsights(client)
    expect(await p.respondToRecommendation('r1', 'accepted')).toEqual({ kind: 'ready', data: null })
    expect(await p.respondToRecommendation('r1', 'adjustment_requested', '  Vrem alt termen.  ')).toEqual({ kind: 'ready', data: null })
    expect(calls.map((c) => [c.table, c.op, c.payload])).toEqual([
      ['recommendation_responses', 'insert', { recommendation_id: 'r1', response: 'accepted', comment: null }],
      ['recommendation_responses', 'insert', { recommendation_id: 'r1', response: 'adjustment_requested', comment: 'Vrem alt termen.' }],
    ])
    for (const k of ['tenant_id', 'brand_id', 'user_id', 'insight_id', 'created_at']) expect(calls[0]!.payload).not.toHaveProperty(k)
  })

  it('răspunsul clientului: refuzurile serverului ajung cu mesajul lor; erorile de schemă rămân generice', async () => {
    const ask = async (error: { code?: string; message: string }) => createSupabaseInsights(fakeDataClient({ errors: { 'recommendation_responses:insert': error } }).client).respondToRecommendation('r1', 'accepted')
    expect(await ask({ code: '42501', message: 'Doar clientul răspunde la o recomandare' })).toEqual({ kind: 'error', message: 'Doar clientul răspunde la o recomandare.' })
    expect(await ask({ code: '42501', message: 'Recomandare inexistentă sau fără acces' })).toEqual({ kind: 'error', message: 'Recomandare inexistentă sau fără acces.' })
    expect(await ask({ code: '23514', message: 'Scrie ce ajustare ceri' })).toEqual({ kind: 'error', message: 'Scrie ce ajustare ceri.' })
    expect(await ask({ code: '42501', message: 'new row violates row-level security policy for table "recommendation_responses"' })).toEqual({ kind: 'error', message: 'Nu ai dreptul să faci această modificare.' })
    expect(await ask({ code: '42P01', message: 'relation "recommendation_responses" does not exist' })).toEqual({ kind: 'error', message: 'Răspunsul nu a putut fi salvat. Reîncearcă.' })
  })

  it('comentariul: pleacă doar analiza și textul; autorul și rolul lui le pune serverul', async () => {
    const { client, calls } = fakeDataClient()
    expect(await createSupabaseInsights(client).addComment('i1', '  Putem muta termenul?  ')).toEqual({ kind: 'ready', data: null })
    expect(calls[0]).toMatchObject({ table: 'insight_comments', op: 'insert', payload: { insight_id: 'i1', body: 'Putem muta termenul?' } })
    for (const k of ['author_id', 'author_role', 'tenant_id', 'brand_id']) expect(calls[0]!.payload).not.toHaveProperty(k)
    const refused = fakeDataClient({ errors: { 'insight_comments:insert': { code: '42501', message: 'Analiză inexistentă sau fără acces' } } })
    expect(await createSupabaseInsights(refused.client).addComment('i1', 'x')).toEqual({ kind: 'error', message: 'Analiză inexistentă sau fără acces.' })
  })

  it('responsabilul ales pleacă spre server, care îl verifică; fără alegere rămâne utilizatorul curent', async () => {
    const { client, calls } = fakeDataClient({ userId: 'me' })
    await createSupabaseInsights(client).addAction(brand, 'i1', { title: 'x', owner_id: 'coleg', due: null, effort: null, tracked_metric_key: null })
    await createSupabaseInsights(client).addAction(brand, 'i1', { title: 'y', owner_id: null, due: null, effort: null, tracked_metric_key: null })
    expect(calls.map((c) => (c.payload as { responsible_user_id: string }).responsible_user_id)).toEqual(['coleg', 'me'])
  })

  it('ștergerea țintește doar analiza cerută', async () => {
    const tables = { insights: [{ id: 'i1' }, { id: 'i2' }] }
    const { client } = fakeDataClient({ tables })
    expect(await createSupabaseInsights(client).deleteDraft('i1')).toEqual({ kind: 'ready', data: null })
    expect(tables.insights).toEqual([{ id: 'i2' }])
  })
})
