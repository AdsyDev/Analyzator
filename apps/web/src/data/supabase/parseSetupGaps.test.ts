import { describe, expect, it } from 'vitest'
import { createFixtureProviders } from '../fixtures/createFixtureProviders'
import { setupGapsSample } from '../../test/dataStatus'
import { parseSetupGaps } from './parseSetupGaps'

/** Răspunsul așa cum vine de la server: JSON, fără tipuri. */
const wire = (change: (d: Record<string, any>) => void = () => {}): unknown => {
  const d = JSON.parse(JSON.stringify(setupGapsSample())) as Record<string, any>
  change(d)
  return d
}
const noSet = (d: Record<string, any>) => {
  d.competitor_set = null
  d.items = [{ code: 'no_competitor_set', tracked_keywords: 3, tracked_profiles: 0 }]
}

describe('parseSetupGaps (contractul `brand_setup_gaps`)', () => {
  it('un răspuns corect trece neschimbat', () => {
    expect(parseSetupGaps(wire())).toEqual(setupGapsSample())
  })

  it('brand fără set: un singur element, cu setul null', () => {
    const parsed = parseSetupGaps(wire(noSet))
    expect(parsed?.competitor_set).toBeNull()
    expect(parsed?.items).toEqual([{ code: 'no_competitor_set', tracked_keywords: 3, tracked_profiles: 0 }])
  })

  it('competitor fără domeniu (BW): trece cu eticheta și numele; fără nume e respins', () => {
    const ok = parseSetupGaps(wire((d) => { d.items.splice(5, 0, { code: 'competitor_no_domain', member: { label: 'C2', name: 'Competitor 2', id: 'x' } }) }))
    expect(ok?.items[5]).toEqual({ code: 'competitor_no_domain', member: { label: 'C2', name: 'Competitor 2' } })
    expect(parseSetupGaps(wire((d) => { d.items.push({ code: 'competitor_no_domain', member: { label: 'C2', name: ' ' } }) }))).toBeNull()
    expect(parseSetupGaps(wire((d) => { d.competitor_set = null; d.items = [{ code: 'no_competitor_set', tracked_keywords: 0, tracked_profiles: 0 }, { code: 'competitor_no_domain', member: { label: 'C1', name: 'X' } }] }))).toBeNull()
  })

  it('lista goală e un răspuns valid (nimic de configurat)', () => {
    expect(parseSetupGaps(wire((d) => { d.items = [] }))?.items).toEqual([])
  })

  it('câmpurile în plus ale serverului nu ajung în interfață', () => {
    const parsed = parseSetupGaps(wire((d) => { d.items[1].external_id = 'k9'; d.debug = true }))
    expect(JSON.stringify(parsed)).not.toMatch(/external_id|k9|debug/)
  })

  it.each<[string, (d: Record<string, any>) => void]>([
    ['fără fereastră', (d) => { delete d.window }],
    ['fereastră întoarsă', (d) => { d.window.from = '2026-12-05' }],
    ['dată care nu e ISO', (d) => { d.as_of = '03.12.2026' }],
    ['cod necunoscut', (d) => { d.items[0].code = 'altceva' }],
    ['dimensiune necunoscută', (d) => { d.items[0].dimension = 'ads' }],
    ['cuvânt nelegat fără niciun nume', (d) => { d.items[1].label = '  ' }],
    ['competitor fără nume', (d) => { d.items[3].member.name = '' }],
    ['„căutat” care nu e listă de texte', (d) => { d.items[3].looked_for = [1] }],
    ['zile cu sesiuni lipsă (null nu e zero)', (d) => { d.items[5].sessions_days = null }],
    ['fără evenimente cheie cu zero zile de sesiuni', (d) => { d.items[5].sessions_days = 0 }],
    ['set null, dar fără elementul „fără set”', (d) => { d.competitor_set = null }],
    ['„fără set” lângă un set', (d) => { d.items.push({ code: 'no_competitor_set', tracked_keywords: 0, tracked_profiles: 0 }) }],
    ['„fără set” lângă elemente pe competitori', (d) => { d.competitor_set = null; d.items.push({ code: 'no_competitor_set', tracked_keywords: 0, tracked_profiles: 0 }) }],
    ['numărătoare negativă', (d) => { noSet(d); d.items[0].tracked_keywords = -1 }],
    ['versiune de set zero', (d) => { d.competitor_set.version = 0 }],
    ['elemente care nu sunt listă', (d) => { d.items = {} }],
  ])('respinge: %s', (_name, change) => {
    expect(parseSetupGaps(wire(change))).toBeNull()
  })

  it('previzualizarea (fixtures) respectă același contract și refuză clientul', async () => {
    const agency = await createFixtureProviders({ getRole: () => 'strategist' }).sources.setupGaps('brand-urinal')
    expect(agency.kind).toBe('ready')
    if (agency.kind === 'ready') expect(parseSetupGaps(JSON.parse(JSON.stringify(agency.data)))).toEqual(agency.data)
    const client = await createFixtureProviders({ getRole: () => 'client_viewer' }).sources.setupGaps('brand-urinal')
    expect(client.kind).toBe('error')
  })
})
