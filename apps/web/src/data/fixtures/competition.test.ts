import { describe, expect, it } from 'vitest'
import type { QueryContext } from '../../contracts'
import { resolvePeriod } from '../../lib/period'
import { createFixtureProviders } from './createFixtureProviders'

const NOW = new Date('2026-10-06T07:00:00Z')
const period = resolvePeriod('28d', NOW)
const ctx = (brandId: string): QueryContext => ({ brandId, period, comparison: 'previous', filters: {} })
const make = () => createFixtureProviders({ now: () => NOW })

/** Stand-in-ul de previzualizare ține aceleași reguli ca `brand_competition_channels` (decizia AS). */
describe('fixtures Competiție: locurile și share of voice pe canale', () => {
  it.each(['brand-urinal', 'brand-minimartieni', 'brand-proenzi'])('%s: cotele se adună la 100 % doar între entitățile cu date, iar locul iese din aceleași numere', async (brandId) => {
    const r = await make().competition.channels(ctx(brandId))
    expect(r.kind).toBe('ready')
    if (r.kind !== 'ready') return
    expect(r.data.channels.map((c) => c.key)).toEqual(['ai', 'search', 'conversations', 'social'])
    expect(r.data.entities[0]).toMatchObject({ id: brandId, kind: 'brand' })
    for (const c of r.data.channels) {
      const included = Object.values(c.cells).filter((x) => x.included)
      if (c.status === 'unavailable') {
        expect(included).toEqual([])
        expect(c.reason).not.toBeNull()
        continue
      }
      expect(Math.abs(included.reduce((a, x) => a + (x.share_pct ?? 0), 0) - 100)).toBeLessThan(0.3)
      // Entitatea fără date nu are cotă zero: nu intră în total.
      for (const x of Object.values(c.cells)) if (!x.included) expect(x).toMatchObject({ value: null, share_pct: null })
    }
    const ai = r.data.channels[0]!
    if (ai.rank) {
      const own = ai.cells[brandId]!.value!
      expect(ai.rank.position).toBe(1 + Object.values(ai.cells).filter((x) => (x.value ?? 0) > own).length)
      expect(ai.rank.of).toBe(r.data.entities.length)
    }
    // Seriile au câte o valoare pe colectare, iar ultima colectare e sfârșitul perioadei.
    for (const s of r.data.ai_trend.series) expect(s.values).toHaveLength(r.data.ai_trend.collections.length)
    if (r.data.ai_trend.collections.length) expect(r.data.ai_trend.collections.at(-1)).toBe(period.to)
  })

  it('conversațiile nu au date de previzualizare: fără loc și fără cotă, cu motiv', async () => {
    const r = await make().competition.channels(ctx('brand-urinal'))
    if (r.kind !== 'ready') throw new Error('nu e gata')
    expect(r.data.channels.find((c) => c.key === 'conversations')).toMatchObject({ status: 'unavailable', rank: null, total: null })
  })

  it('căutările: cota vine din termenii de brand; un competitor fără volum rămâne pe dinafară, iar fără termeni canalul lipsește (decizia BA)', async () => {
    const r = await make().competition.channels(ctx('brand-urinal'))
    if (r.kind !== 'ready') throw new Error('nu e gata')
    const search = r.data.channels.find((c) => c.key === 'search')!
    expect(search).toMatchObject({ status: 'partial', rank: { position: 1, of: 3 }, total: 13800 })
    expect(search.reason).toBe('Fără volum de căutare pentru Vitamerin. Cota e calculată între brandurile cu volum.')
    const cells = Object.values(search.cells)
    expect(cells.filter((c) => c.included)).toHaveLength(3)
    expect(cells.filter((c) => !c.included)).toEqual([{ value: null, share_pct: null, included: false, reason: 'Competitorul nu are termeni de brand configurați.' }])
    expect(Math.abs(cells.reduce((a, c) => a + (c.share_pct ?? 0), 0) - 100)).toBeLessThan(0.05)

    const none = await make().competition.channels(ctx('brand-proenzi'))
    if (none.kind !== 'ready') throw new Error('nu e gata')
    expect(none.data.channels.find((c) => c.key === 'search')).toMatchObject({ status: 'unavailable', rank: null, total: null, reason: 'Brandul nu are încă termeni de brand configurați.' })
  })

  it('cererea pentru Competiție nu mută pagina de AI pe o altă colectare', async () => {
    const p = make()
    const before = await p.ai.answers(ctx('brand-urinal'), { engine: null, group: null }, { page: 1, page_size: 5 })
    await p.competition.channels(ctx('brand-urinal'))
    const after = await p.ai.answers(ctx('brand-urinal'), { engine: null, group: null }, { page: 1, page_size: 5 })
    expect(after).toEqual(before)
  })

  it('un brand din afara accesului utilizatorului este refuzat', async () => {
    const r = await createFixtureProviders({ now: () => NOW, getRole: () => 'client_viewer' }).competition.channels(ctx('brand-inexistent'))
    expect(r.kind).toBe('error')
  })
})
