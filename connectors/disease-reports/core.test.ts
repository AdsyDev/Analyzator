import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, test } from 'node:test'
import type { Db, Row } from '../shared/supabase-rest.ts'
import { loadReport, parseReportFile } from './core.ts'

const DIR = new URL('./reports/', import.meta.url)
const raw = () => JSON.parse(readFileSync(new URL('lecigon-2026-09-01_2026-11-30.json', DIR), 'utf8'))
const T1 = '10000000-0000-0000-0000-000000000001'
const T2 = '10000000-0000-0000-0000-000000000002'
const T9 = '10000000-0000-0000-0000-000000000009'

function fakeDb(brands: Row[] = []) {
  const reports: Row[] = []
  const writes: string[] = []
  const filter = (rows: Row[], query: string) =>
    rows.filter((r) => query.split('&').every((p) => { const m = /^(\w+)=eq\.(.+)$/.exec(p); return !m || String(r[m[1]!]) === m[2] }))
  const tables: Record<string, Row[]> = {
    tenants: [{ id: T1, slug: 'stada', is_demo: false, status: 'active' }, { id: T2, slug: 'altul', is_demo: false, status: 'active' }, { id: T9, slug: 'demo', is_demo: true, status: 'active' }],
    brands,
    disease_reports: reports,
  }
  const db: Db = {
    select: async <T extends Row>(t: string, q: string) => filter(tables[t] ?? [], q) as T[],
    insert: async <T extends Row>(t: string, row: Row) => { writes.push(t); const r = { id: '20000000-0000-0000-0000-0000000000aa', status: 'active', ...row }; tables[t]!.push(r); return [r] as unknown as T[] },
    update: async () => { throw new Error('neașteptat') },
    rpc: async () => { throw new Error('neașteptat') },
    upsert: async <T extends Row>(t: string, rows: Row[], keys: string[]) => {
      writes.push(t)
      for (const r of rows) { const i = tables[t]!.findIndex((x) => keys.every((k) => x[k] === r[k])); if (i >= 0) tables[t]![i] = { ...tables[t]![i], ...r }; else tables[t]!.push({ id: 'r', ...r }) }
      return rows as T[]
    },
  }
  return { db, tables, writes }
}

describe('rapoartele Disease intelligence', () => {
  test('fiecare fișier din reports/ respectă contractul', () => {
    const files = readdirSync(DIR)
    assert.ok(files.length > 0)
    for (const f of files) assert.doesNotThrow(() => parseReportFile(JSON.parse(readFileSync(new URL(f, DIR), 'utf8'))), f)
  })

  test('raportul Lecigon: toate secțiunile, fără pagina „Surse”; cifrele se leagă între ele', () => {
    const r = parseReportFile(raw())
    assert.deepEqual(Object.keys(r.content.sections).sort(), ['ai-answers', 'conversations', 'journey', 'language', 'overview', 'press', 'proposal', 'searches'])
    const blocks = Object.values(r.content.sections).flat()
    assert.ok(blocks.every((b) => 'title' in b && b.title !== 'Surse'))
    assert.ok(!/brand intelligence/i.test(JSON.stringify(r)))
    const trend = blocks.find((b) => b.kind === 'trend')
    assert.ok(trend?.kind === 'trend')
    const mean = (v: Array<number | null>) => Math.round((v.reduce<number>((a, x) => a + (x ?? 0), 0) / v.length) * 10) / 10
    assert.deepEqual(trend.series.map((s) => mean(s.values)), [55.7, 55.5])
    const split = blocks.find((b) => b.kind === 'split')
    assert.ok(split?.kind === 'split')
    assert.equal(split.items.reduce((a, i) => a + i.value, 0), 29)
  })

  test('abaterile de la contract sunt refuzate, cu locul lor', () => {
    const bad = (change: (f: ReturnType<typeof raw>) => void) => { const f = raw(); change(f); return () => parseReportFile(f) }
    assert.throws(bad((f) => { f.period_end = '2026-11-31' }), /date reale/)
    assert.throws(bad((f) => { f.content.sections.surse = [] }), /secțiune necunoscută/)
    assert.throws(bad((f) => { f.content.sections.searches[0].kind = 'altceva' }), /tip de bloc necunoscut/)
    assert.throws(bad((f) => { delete f.content.sections.searches[0].items[0].value }), /items\[0\]\.value: număr lipsă/)
    assert.throws(bad((f) => { f.content.sections.overview[0].text = ['[x](javascript:alert(1))'] }), /nu e https/)
    assert.throws(bad((f) => { f.content.sections.searches[3].series[0].values.pop() }), /alt număr de puncte/)
  })

  test('proba nu scrie nimic; scrierea creează spațiul la clientul cerut, iar a doua rulare înlocuiește raportul', async () => {
    const f = fakeDb()
    const file = parseReportFile(raw())
    assert.deepEqual(await loadReport(f.db, file, { client: 'stada', apply: false }), { client: 'stada', brand: 'lecigon', brand_state: 'to_create', report_state: 'to_create' })
    assert.deepEqual(f.writes, [])
    assert.deepEqual(await loadReport(f.db, file, { client: 'stada', apply: true }), { client: 'stada', brand: 'lecigon', brand_state: 'created', report_state: 'created' })
    assert.equal(f.tables.brands![0]!.tenant_id, T1)
    assert.equal(f.tables.brands![0]!.intelligence_type, 'disease')
    assert.equal(f.tables.disease_reports![0]!.tenant_id, T1)
    assert.equal((await loadReport(f.db, file, { client: 'stada', apply: true })).report_state, 'replaced')
    assert.equal(f.tables.disease_reports!.length, 1)
    assert.equal(f.tables.brands!.length, 1)
  })

  test('un brand cu același slug la alt client nu e atins', async () => {
    const f = fakeDb([{ id: '20000000-0000-0000-0000-0000000000bb', tenant_id: T2, slug: 'lecigon', status: 'active', intelligence_type: 'disease' }])
    assert.equal((await loadReport(f.db, parseReportFile(raw()), { client: 'stada', apply: true })).brand_state, 'created')
    assert.ok(f.tables.disease_reports!.every((r) => r.tenant_id === T1 && r.brand_id !== '20000000-0000-0000-0000-0000000000bb'))
  })

  test('client inexistent, client demonstrativ, brand arhivat sau de alt tip: refuz, fără scriere', async () => {
    const file = parseReportFile(raw())
    const brand = { id: '20000000-0000-0000-0000-0000000000cc', tenant_id: T1, slug: 'lecigon', status: 'active', intelligence_type: 'disease' }
    for (const [client, brands, error] of [
      ['lipsa', [], /Clienți activi: stada, altul\./],
      ['demo', [], /demonstrativ/],
      ['stada', [{ ...brand, status: 'archived' }], /arhivat/],
      ['stada', [{ ...brand, intelligence_type: 'brand' }], /Brand intelligence/],
    ] as const) {
      const f = fakeDb([...brands])
      await assert.rejects(loadReport(f.db, file, { client, apply: true }), error)
      assert.deepEqual(f.writes, [])
    }
  })
})
