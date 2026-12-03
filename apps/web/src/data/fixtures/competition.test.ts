import { describe, expect, it } from 'vitest'
import type { QueryContext } from '../../contracts'
import { resolvePeriod } from '../../lib/period'
import { createFixtureProviders } from './createFixtureProviders'

const NOW = new Date('2026-10-06T07:00:00Z')
const period = resolvePeriod('28d', NOW)
const ctx = (brandId: string): QueryContext => ({ brandId, period, comparison: 'previous', filters: {} })
const make = () => createFixtureProviders({ now: () => NOW })

/** Stand-in-ul de previzualizare ține aceleași reguli ca `brand_competition_channels` (decizia AS). */
describe('fixtures Competiție: locurile și cota de voce pe canale', () => {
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

  it('căutările și conversațiile nu au date de previzualizare: fără loc și fără cotă, cu motiv', async () => {
    const r = await make().competition.channels(ctx('brand-urinal'))
    if (r.kind !== 'ready') throw new Error('nu e gata')
    for (const key of ['search', 'conversations'] as const) {
      expect(r.data.channels.find((c) => c.key === key)).toMatchObject({ status: 'unavailable', rank: null, total: null })
    }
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
