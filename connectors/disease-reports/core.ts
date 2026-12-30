// Rapoartele Disease intelligence (decizia CJ), încărcate din fișierele din `reports/` prin workflow-ul manual `disease-report`.
// Creează spațiul (brandul) dacă lipsește și scrie raportul idempotent, pe (client, brand, perioadă). Service role ocolește RLS,
// deci clientul se verifică explicit la fiecare pas (regula 3). Contract: docs/contracts/disease-report.md.

import { parseDiseaseContent, type DiseaseContent } from '../../apps/web/src/contracts/disease.ts'
import { assertSlug, assertUuid, type Db } from '../shared/supabase-rest.ts'

export interface ReportFile {
  brand: { slug: string; name: string }
  period_start: string
  period_end: string
  report_date: string
  title: string
  subtitle: string | null
  content: DiseaseContent
}

export interface LoadOutcome {
  client: string
  brand: string
  brand_state: 'exists' | 'created' | 'to_create'
  report_state: 'created' | 'replaced' | 'to_create' | 'to_replace'
}

const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v

export function parseReportFile(raw: unknown): ReportFile {
  if (raw === null || typeof raw !== 'object') throw new Error('Fișierul raportului nu e un obiect JSON.')
  const f = raw as Record<string, unknown>
  const brand = f.brand as { slug?: unknown; name?: unknown } | undefined
  if (typeof brand?.slug !== 'string' || typeof brand.name !== 'string' || brand.name.trim() === '') throw new Error('brand: slug și name sunt obligatorii.')
  assertSlug(brand.slug, 'brand.slug')
  if (!isDate(f.period_start) || !isDate(f.period_end) || !isDate(f.report_date)) throw new Error('period_start, period_end și report_date sunt date reale, YYYY-MM-DD.')
  if (f.period_start > f.period_end) throw new Error('Perioada se termină înainte să înceapă.')
  if (typeof f.title !== 'string' || f.title.trim() === '') throw new Error('title lipsește.')
  if (f.subtitle !== null && (typeof f.subtitle !== 'string' || f.subtitle.trim() === '')) throw new Error('subtitle e un text sau null.')
  return {
    brand: { slug: brand.slug, name: brand.name },
    period_start: f.period_start,
    period_end: f.period_end,
    report_date: f.report_date,
    title: f.title,
    subtitle: f.subtitle,
    content: parseDiseaseContent(f.content),
  }
}

type Tenant = { id: string; slug: string; is_demo: boolean }
type Brand = { id: string; tenant_id: string; status: string; intelligence_type: string }

export async function loadReport(db: Db, file: ReportFile, o: { client: string; apply: boolean }): Promise<LoadOutcome> {
  assertSlug(o.client, 'client')
  const tenants = await db.select<Tenant>('tenants', 'select=id,slug,is_demo&status=eq.active&order=slug')
  const tenant = tenants.find((t) => t.slug === o.client)
  if (!tenant) throw new Error(`Clientul activ „${o.client}” nu există. Clienți activi: ${tenants.filter((t) => !t.is_demo).map((t) => t.slug).join(', ') || 'niciunul'}.`)
  // Decizia CA: în clientul demonstrativ scrie doar generatorul lui de date fictive.
  if (tenant.is_demo) throw new Error('Un raport real nu se scrie în clientul demonstrativ.')
  assertUuid(tenant.id, 'tenant_id')

  const found = (await db.select<Brand>('brands', `select=id,tenant_id,status,intelligence_type&tenant_id=eq.${tenant.id}&slug=eq.${file.brand.slug}`))[0]
  if (found && found.tenant_id !== tenant.id) throw new Error('Brandul găsit e al altui client; opresc rularea.')
  if (found && found.status !== 'active') throw new Error(`Brandul „${file.brand.slug}” e arhivat; reactivează-l din Clienți și site-uri.`)
  if (found && found.intelligence_type !== 'disease') throw new Error(`Brandul „${file.brand.slug}” există deja ca Brand intelligence; tipul lui nu se schimbă de aici.`)

  const key = `period_start=eq.${file.period_start}&period_end=eq.${file.period_end}`
  const existing = found ? await db.select<{ id: string }>('disease_reports', `select=id&tenant_id=eq.${tenant.id}&brand_id=eq.${found.id}&${key}`) : []
  const base = { client: tenant.slug, brand: file.brand.slug }
  if (!o.apply) return { ...base, brand_state: found ? 'exists' : 'to_create', report_state: existing.length ? 'to_replace' : 'to_create' }

  const brand = found ?? (await db.insert<Brand>('brands', { tenant_id: tenant.id, slug: file.brand.slug, name: file.brand.name, domain: null, intelligence_type: 'disease' }))[0]
  if (!brand) throw new Error('Brandul nu a putut fi creat.')
  assertUuid(brand.id, 'brand_id')
  const { brand: _brand, ...report } = file
  await db.upsert('disease_reports', [{ tenant_id: tenant.id, brand_id: brand.id, ...report }], ['tenant_id', 'brand_id', 'period_start', 'period_end'])
  return { ...base, brand_state: found ? 'exists' : 'created', report_state: existing.length ? 'replaced' : 'created' }
}
