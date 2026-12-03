import { describe, expect, it } from 'vitest'
import { createFixtureProviders } from '../fixtures/createFixtureProviders'
import { dataStatusSample } from '../../test/dataStatus'
import { parseDataStatus } from './parseDataStatus'

/** Răspunsul așa cum vine de la server: JSON, fără tipuri. */
const wire = (change: (d: Record<string, any>) => void = () => {}): unknown => {
  const d = JSON.parse(JSON.stringify(dataStatusSample())) as Record<string, any>
  change(d)
  return d
}

describe('parseDataStatus (contractul `brand_data_status`)', () => {
  it('un răspuns corect trece neschimbat', () => {
    expect(parseDataStatus(wire())).toEqual(dataStatusSample())
  })

  it('câmpurile în plus ale serverului nu ajung în interfață', () => {
    const parsed = parseDataStatus(wire((d) => { d.channels[0].message = 'text de la furnizor'; d.debug = true }))
    expect(JSON.stringify(parsed)).not.toMatch(/text de la furnizor|debug/)
  })

  it.each<[string, (d: Record<string, any>) => void]>([
    ['fără rezumat', (d) => { delete d.summary }],
    ['număr de canale la zi lipsă (null nu e zero)', (d) => { d.summary.current = null }],
    ['mai multe canale la zi decât urmărite', (d) => { d.summary.current = 9 }],
    ['cardul „la zi” nu se regăsește în rânduri', (d) => { d.summary.current = 4 }],
    ['cardul „urmărite” nu se regăsește în rânduri', (d) => { d.summary.tracked = 9 }],
    ['acoperire medie peste 100 %', (d) => { d.summary.coverage_mean = 1.2 }],
    ['mai multe definiții provizorii decât definiții', (d) => { d.summary.definitions_draft = 50 }],
    ['fereastră fără zile', (d) => { d.window.days = 0 }],
    ['cheie de canal necunoscută', (d) => { d.channels[0].key = 'altceva' }],
    ['stare necunoscută', (d) => { d.channels[1].state = 'ok' }],
    ['acoperire fără unitate', (d) => { d.channels[1].coverage_unit = null }],
    ['unitate fără acoperire (null în loc de număr)', (d) => { d.channels[1].coverage = null }],
    ['mai multe zile acoperite decât așteptate', (d) => { d.channels[1].covered = 30 }],
    ['canal neconectat cu acoperire', (d) => { Object.assign(d.channels[7], { coverage_unit: 'day', covered: 0, expected: 28, coverage: 0 }) }],
    ['dată invalidă', (d) => { d.channels[2].data_as_of = '18.11.2026' }],
    ['moment invalid', (d) => { d.channels[2].last_import_at = 'ieri' }],
    ['eroare fără cod', (d) => { d.channels[0].last_run_errors = [{ message: 'x' }] }],
    ['problemă cu cod necunoscut', (d) => { d.issues[0].code = 'altceva' }],
    ['problemă pe un canal necunoscut', (d) => { d.issues[1].key = 'altceva' }],
    ['platforme AI lipsă, dar lista goală', (d) => { d.issues[5].engines = [] }],
    ['canale neconectate, dar lista goală', (d) => { d.issues[6].items = [] }],
    ['rânduri lipsă', (d) => { d.channels = null }],
  ])('%s → răspuns respins, nu completat', (_name, change) => {
    expect(parseDataStatus(wire(change))).toBeNull()
  })

  it('fără niciun canal urmărit, acoperirea medie și ultima actualizare rămân null', () => {
    const parsed = parseDataStatus(wire((d) => {
      d.channels = d.channels.filter((c: { state: string }) => c.state === 'not_connected')
      d.summary = { ...d.summary, tracked: 0, current: 0, coverage_mean: null, last_import_at: null }
      d.issues = [d.issues[6]]
    }))
    expect(parsed?.summary).toMatchObject({ tracked: 0, coverage_mean: null, last_import_at: null })
  })

  it.each(['brand-urinal', 'brand-minimartieni', 'brand-proenzi'])('previzualizarea (%s) respectă același contract ca serverul', async (brand) => {
    const r = await createFixtureProviders({ getRole: () => 'strategist' }).sources.dataStatus(brand)
    expect(r.kind).toBe('ready')
    if (r.kind !== 'ready') return
    expect(parseDataStatus(JSON.parse(JSON.stringify(r.data)))).toEqual(r.data)
    expect(r.data.channels).toHaveLength(10)
  })

  it('previzualizarea refuză clientul, ca serverul', async () => {
    const r = await createFixtureProviders({ getRole: () => 'client_viewer' }).sources.dataStatus('brand-urinal')
    expect(r.kind).toBe('error')
  })
})
