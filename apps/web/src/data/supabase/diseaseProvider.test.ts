import { describe, expect, it } from 'vitest'
import { fakeDataClient } from '../../test/fakeDataClient'
import { createSupabaseDisease } from './diseaseProvider'

const row = (over: object = {}) => ({
  id: 'r1', brand_id: 'b1', period_start: '2026-09-01', period_end: '2026-11-30', report_date: '2026-12-29', title: 'Raport', subtitle: null,
  content: { sections: { searches: [{ kind: 'bars', title: 'Căutări', max: 10, items: [{ label: 'a', value: null }, { label: 'b', value: 0 }] }] } }, ...over,
})
const provider = (rows: object[]) => createSupabaseDisease(fakeDataClient({ tables: { disease_reports: rows as Array<Record<string, unknown>> } }).client)

describe('createSupabaseDisease', () => {
  it('întoarce ultimul raport al spațiului; „fără date” rămâne null, iar zero rămâne zero', async () => {
    const r = await provider([row({ id: 'vechi', period_start: '2026-06-01', period_end: '2026-08-31' }), row(), row({ id: 'alt', brand_id: 'b2', period_end: '2027-01-31' })]).report('b1')
    expect(r.kind).toBe('ready')
    if (r.kind !== 'ready') return
    expect(r.data).toMatchObject({ id: 'r1', period: { from: '2026-09-01', to: '2026-11-30' }, report_date: '2026-12-29' })
    const block = r.data.content.sections.searches![0]!
    expect(block.kind === 'bars' && block.items.map((i) => i.value)).toEqual([null, 0])
  })

  it('fără raport: fără sursă, nu eroare; o formă greșită e eroare, nu pagină pe jumătate', async () => {
    expect((await provider([]).report('b1')).kind).toBe('not_connected')
    expect((await provider([row({ content: { sections: { searches: [{ kind: 'nou' }] } } })]).report('b1')).kind).toBe('error')
  })
})
