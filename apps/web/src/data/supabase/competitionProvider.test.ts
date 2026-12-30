import { describe, expect, it } from 'vitest'
import type { QueryContext } from '../../contracts'
import { fakeDataClient } from '../../test/fakeDataClient'
import { createSupabaseCompetition } from './competitionProvider'

const ctx: QueryContext = { brandId: 'b1', period: { preset: '28d', from: '2026-09-10', to: '2026-10-07' }, comparison: 'previous', filters: {} }
const na = { value: null, unit: 'count', status: 'unavailable', coverage: null, reason: 'Pozițiile organice ale competitorilor nu sunt colectate.' }
const matrix = {
  has_set: true, set_version: 1, effective_from: '2026-10-01', data_as_of: '2026-10-07',
  entities: [{ id: 'b1', name: 'Urinal', kind: 'brand', label: 'Urinal' }, { id: 'c1', name: 'Uronova', kind: 'competitor', label: 'C1' }],
  groups: [{ dimension: 'seo', title: 'SEO', source: 'SEOmonitor', rows: [{ key: 'seomonitor_keywords_top10', label: 'Top 10', definition: 'x', direction: 'higher_is_better', cells: { b1: { value: '12', unit: 'count', status: 'ok', coverage: 1, reason: null }, c1: na } }] }],
}

describe('createSupabaseCompetition', () => {
  it('matricea vine din SQL; Fără date al competitorului rămâne null cu motivul', async () => {
    const { client } = fakeDataClient({ rpc: () => ({ data: matrix }) })
    const r = await createSupabaseCompetition(client).matrix(ctx)
    expect(r.kind).toBe('ready')
    if (r.kind !== 'ready') return
    const cells = r.data.groups[0]!.rows[0]!.cells
    expect(cells.b1!.value).toBe(12)
    expect(cells.c1).toMatchObject({ value: null, reason: 'Pozițiile organice ale competitorilor nu sunt colectate.' })
  })

  it('fără set de competitori: „Sursă neconectată” cu motivul, pe ambele secțiuni', async () => {
    const { client } = fakeDataClient({ rpc: () => ({ data: { has_set: false } }) })
    const p = createSupabaseCompetition(client)
    expect((await p.matrix(ctx)).kind).toBe('not_connected')
    expect((await p.gaps(ctx)).kind).toBe('not_connected')
  })

  it('o dimensiune necunoscută încalcă contractul', async () => {
    const { client } = fakeDataClient({ rpc: () => ({ data: { ...matrix, groups: [{ ...matrix.groups[0], dimension: 'presa' }] } }) })
    expect((await createSupabaseCompetition(client).matrix(ctx)).kind).toBe('error')
  })

  describe('reclamele competitorilor', () => {
    const ad = {
      id: 'AR11111:CR1:RO', competitor_id: 'c1', competitor_name: 'Uronova', competitor_label: 'C1', advertiser_id: 'AR11111', advertiser_name: 'Uronova SRL',
      ad_id: 'CR1', format: 'image', region: 'RO', first_shown: '2026-09-20', last_shown: '2026-10-05', new_in_period: true, times_shown_lower: 1000, times_shown_upper: 2000,
      source_url: 'https://adstransparency.google.com/advertiser/AR11111/creative/CR1?region=RO', last_seen: '2026-10-08T05:00:00Z',
    }

    it('paginare pe server: limit și offset din pagina cerută; răspunsul trece neschimbat', async () => {
      const { client, rpcs } = fakeDataClient({ rpc: () => ({ data: { has_set: true, connected: true, total: 41, data_as_of: '2026-10-07', items: [ad] } }) })
      const r = await createSupabaseCompetition(client).ads(ctx, { page: 3, page_size: 20 })
      expect(rpcs.at(-1)).toMatchObject({ fn: 'brand_competitor_ads', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07', p_limit: 20, p_offset: 40 } })
      expect(r).toMatchObject({ kind: 'ready', data: { total: 41, page: 3, page_size: 20, data_as_of: '2026-10-07', items: [{ ad_id: 'CR1', times_shown_lower: 1000 }] } })
    })

    it('fără colectare: „Sursă neconectată” cu motivul, nu o listă goală', async () => {
      const { client } = fakeDataClient({ rpc: () => ({ data: { has_set: true, connected: false } }) })
      const r = await createSupabaseCompetition(client).ads(ctx, { page: 1, page_size: 20 })
      expect(r.kind).toBe('not_connected')
      if (r.kind === 'not_connected') expect(r.reason).toMatch(/biblioteca publică de reclame Google/)
    })

    it('un link în afara Ads Transparency Center nu se afișează; un format necunoscut încalcă contractul', async () => {
      const outside = fakeDataClient({ rpc: () => ({ data: { has_set: true, connected: true, total: 1, data_as_of: null, items: [{ ...ad, source_url: 'https://evil.test/x' }] } }) })
      const r = await createSupabaseCompetition(outside.client).ads(ctx, { page: 1, page_size: 20 })
      expect(r.kind === 'ready' && r.data.items[0]!.source_url).toBeNull()
      const bad = fakeDataClient({ rpc: () => ({ data: { has_set: true, connected: true, total: 1, data_as_of: null, items: [{ ...ad, format: 'audio' }] } }) })
      expect((await createSupabaseCompetition(bad.client).ads(ctx, { page: 1, page_size: 20 })).kind).toBe('error')
    })
  })

  describe('locurile și share of voice pe canale (decizia AS)', () => {
    const none = { value: null, share_pct: null, included: false, reason: null }
    const channels = {
      has_set: true, set_version: 2, effective_from: '2026-09-01', set_changed_in_period: false,
      entities: [
        { id: 'b1', name: 'Urinal', kind: 'brand', label: 'Urinal', since: '2026-03-01' },
        { id: 'c1', name: 'Uronova', kind: 'competitor', label: 'C1', since: '2026-09-01' },
      ],
      channels: [
        { key: 'ai', data_as_of: '2026-10-06', total: 80, min_sample: 50, status: 'ok', reason: null, rank: { position: 1, of: 2 },
          cells: { b1: { value: 50, share_pct: '62.5', included: true, reason: null }, c1: { value: 30, share_pct: 37.5, included: true, reason: null } } },
        { key: 'search', data_as_of: null, total: null, min_sample: null, status: 'unavailable', reason: 'Lista de cuvinte nu este configurată.', rank: null, cells: { b1: none, c1: none } },
        { key: 'conversations', data_as_of: null, total: null, min_sample: null, status: 'unavailable', reason: null, rank: null, cells: { b1: none, c1: none } },
        { key: 'social', data_as_of: null, total: null, min_sample: null, status: 'unavailable', reason: 'Niciun competitor nu are profilurile colectate pe toată perioada.', rank: null, cells: { b1: none, c1: { ...none, reason: 'Profiluri necolectate.' } } },
      ],
      ai_trend: { collections: ['2026-09-29', '2026-10-06'], series: [{ entity_id: 'b1', values: ['60', 62.5] }, { entity_id: 'c1', values: [40, null] }] },
    }
    const call = (data: unknown) => {
      const fake = fakeDataClient({ rpc: () => ({ data }) })
      return { fake, result: createSupabaseCompetition(fake.client).channels(ctx) }
    }

    it('cere funcția cu brandul și perioada și normalizează numerele; lipsa rămâne null, nu zero', async () => {
      const { fake, result } = call(channels)
      const r = await result
      expect(fake.rpcs).toEqual([{ fn: 'brand_competition_channels', args: { p_brand_id: 'b1', p_start: '2026-09-10', p_end: '2026-10-07' } }])
      expect(r.kind).toBe('ready')
      if (r.kind !== 'ready') return
      expect(r.data.channels.map((c) => c.key)).toEqual(['ai', 'search', 'conversations', 'social'])
      expect(r.data.channels[0]).toMatchObject({ status: 'ok', total: 80, rank: { position: 1, of: 2 }, cells: { b1: { value: 50, share_pct: 62.5, included: true } } })
      expect(r.data.channels[1]).toMatchObject({ status: 'unavailable', rank: null, total: null, cells: { b1: { value: null, share_pct: null, included: false } } })
      expect(r.data.channels[3]!.cells.c1!.reason).toBe('Profiluri necolectate.')
      expect(r.data.ai_trend).toEqual({ collections: ['2026-09-29', '2026-10-06'], series: [{ entity_id: 'b1', values: [60, 62.5] }, { entity_id: 'c1', values: [40, null] }] })
      expect(r.data.entities[1]).toEqual({ id: 'c1', name: 'Uronova', kind: 'competitor', label: 'C1', since: '2026-09-01' })
      // Câmpurile pe care contractul UI nu le are nu trec mai departe.
      expect(r.data.channels[0]).not.toHaveProperty('min_sample')
      expect(r.data).not.toHaveProperty('has_set')
    })

    it('fără set de competitori: lipsă cu motiv, nu eroare', async () => {
      const r = await call({ has_set: false }).result
      expect(r).toMatchObject({ kind: 'not_connected', reason: expect.stringContaining('set de competitori') })
    })

    it('accesul refuzat de server e eroare, cu mesajul de acces', async () => {
      const { client } = fakeDataClient({ rpc: () => ({ data: null, error: { code: '42501', message: 'x' } }) })
      expect(await createSupabaseCompetition(client).channels(ctx)).toEqual({ kind: 'error', message: 'Nu ai acces la acest spațiu de brand.' })
    })

    it.each([
      ['răspuns gol', null],
      ['fără has_set', { ...channels, has_set: undefined }],
      ['canal necunoscut', { ...channels, channels: [{ ...channels.channels[0], key: 'presa' }] }],
      ['stare necunoscută', { ...channels, channels: [{ ...channels.channels[0], status: 'bun' }] }],
      ['același canal de două ori', { ...channels, channels: [channels.channels[0], channels.channels[0]] }],
      ['celulă pentru o entitate din afara setului', { ...channels, channels: [{ ...channels.channels[0], cells: { x9: none } }] }],
      ['cotă care nu e număr', { ...channels, channels: [{ ...channels.channels[0], cells: { b1: { value: 1, share_pct: 'mult', included: true, reason: null } } }] }],
      ['cotă lipsă din celulă', { ...channels, channels: [{ ...channels.channels[0], cells: { b1: { value: 1, included: true, reason: null } } }] }],
      ['loc mai mare decât numărul de entități', { ...channels, channels: [{ ...channels.channels[0], rank: { position: 3, of: 2 } }] }],
      ['loc zero', { ...channels, channels: [{ ...channels.channels[0], rank: { position: 0, of: 2 } }] }],
      ['serie cu alt număr de valori decât colectările', { ...channels, ai_trend: { ...channels.ai_trend, series: [{ entity_id: 'b1', values: [60] }] } }],
      ['serie pentru o entitate din afara setului', { ...channels, ai_trend: { ...channels.ai_trend, series: [{ entity_id: 'x9', values: [1, 2] }] } }],
      ['colectare care nu e dată', { ...channels, ai_trend: { collections: ['ieri', '2026-10-06'], series: [] } }],
      ['două branduri în set', { ...channels, entities: [channels.entities[0], { ...channels.entities[0], id: 'b2' }] }],
      ['dată de intrare invalidă', { ...channels, entities: [{ ...channels.entities[0], since: '01.03.2026' }, channels.entities[1]] }],
      ['versiune de set invalidă', { ...channels, set_version: 0 }],
      ['fără semnalul de schimbare a setului', { ...channels, set_changed_in_period: undefined }],
    ])('răspuns în afara contractului (%s): eroare, nu date și nu lipsă', async (_name, data) => {
      const r = await call(data).result
      expect(r.kind).toBe('error')
    })
  })
})
