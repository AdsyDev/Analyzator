import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseDefinitions } from '../supabase/mapMetrics'
import { FIXTURE_DEFINITIONS } from './metrics'
import profilesFile from '../../../../../tests/fixtures/ui/metric-profiles.json'

/**
 * Fixtures nu au voie să se despartă de registru. Citește migrația cu `insert into public.metric_definitions`
 * și docs/metrics/registry.md și le compară cu `definitions.json` și cu profilurile de date fictive.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const migrations = join(ROOT, 'supabase/migrations')
const sql = readdirSync(migrations)
  .filter((f) => f.endsWith('.sql'))
  .map((f) => readFileSync(join(migrations, f), 'utf8'))
  .find((t) => t.includes('insert into public.metric_definitions'))
const text = (s: string) => s.replace(/''/g, "'")
const nullable = (s: string) => (s === 'null' ? null : text(s.slice(1, -1)))

// ('key', version, 'name', 'formula', 'unit', 'source', 'aggregation', multiplier, weight|null,
//  label|null, 'direction', min_sample|null, grace, 'lifecycle', note|null, 'valid_from', 'doc_ref')
const ROW =
  /\('([a-z0-9_]+)', (\d+), '((?:[^']|'')*)', '((?:[^']|'')*)', '(\w+)', '(\w+)', '\w+', [\d.]+, (?:null|'\w+'),\s*(null|'(?:[^']|'')*'), '(\w+)', (?:null|[\d.]+), \d+, '(\w+)', (null|'(?:[^']|'')*'), '[\d-]+', '([^']*)'\)/g

// Din decizia AL (3 dec. 2026), rândurile au și eticheta tehnică și explicația, înaintea formulei:
// ('key', version, 'name', tech|null, 'help', 'formula', 'unit', 'source', 'aggregation', multiplier, weight|null,
//  label|null, 'direction', min_sample|null, grace, 'lifecycle', note|null, 'valid_from', 'doc_ref')
const ROW_AL =
  /\('([a-z0-9_]+)', (\d+), '((?:[^']|'')*)', (null|'(?:[^']|'')*'), '((?:[^']|'')*)',\s*'((?:[^']|'')*)',\s*'(\w+)', '(\w+)', '\w+', [\d.]+, (?:null|'\w+'),\s*(null|'(?:[^']|'')*'), '(\w+)', (?:null|[\d.]+), \d+, '(\w+)', (null|'(?:[^']|'')*'), '[\d-]+', '([^']*)'\)/g

/**
 * Cheile intrate în registru după nivelul A pe care fixtures le acoperă (Overview, apoi rata de implicare din Trafic,
 * decizia AN): rândul lor curent vine din migrația care le-a adăugat.
 */
const EXTRA_KEYS = ['ai_mention_rate', 'ai_sov', 'mentions_count', 'ga4_engagement_rate']

function rowsFrom(text: string) {
  return [...[...text.matchAll(ROW)].map(toRow), ...[...text.matchAll(ROW_AL)].map(toRowAl)]
}

/** Versiunea curentă a unei chei, căutată în toate migrațiile (ordinea fișierelor = ordinea aplicării). */
function currentRow(key: string) {
  const all = readdirSync(migrations)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .flatMap((f) => rowsFrom(readFileSync(join(migrations, f), 'utf8')))
    .filter((r) => r.metric_key === key && r.lifecycle !== 'retired')
  return all.sort((a, b) => b.version - a.version)[0]
}

function registryFromSql() {
  expect(sql, 'nu am găsit migrația cu definițiile registrului').toBeDefined()
  const block = sql!.slice(sql!.indexOf('insert into public.metric_definitions'))
  return rowsFrom(block)
}

function toRow(m: RegExpMatchArray) {
  return {
    metric_key: m[1]!,
    version: Number(m[2]),
    name_ro: text(m[3]!),
    formula_ro: text(m[4]!),
    unit: m[5]!,
    primary_source: m[6]!,
    aggregation_label: nullable(m[7]!),
    direction: m[8]!,
    lifecycle: m[9]!,
    lifecycle_note: nullable(m[10]!),
    doc_ref: m[11]!,
  }
}

function toRowAl(m: RegExpMatchArray) {
  return {
    metric_key: m[1]!,
    version: Number(m[2]),
    name_ro: text(m[3]!),
    tech_label: nullable(m[4]!),
    help_ro: text(m[5]!),
    formula_ro: text(m[6]!),
    unit: m[7]!,
    primary_source: m[8]!,
    aggregation_label: nullable(m[9]!),
    direction: m[10]!,
    lifecycle: m[11]!,
    lifecycle_note: nullable(m[12]!),
    doc_ref: m[13]!,
  }
}

/**
 * Rândurile pe care trebuie să le oglindească fixtures: cheile de nivel A din prima migrație, apoi cheile suplimentare,
 * fiecare la versiunea ei curentă (textele afișate sunt cele ale versiunii curente).
 */
function fixtureRegistry() {
  const rows = [...registryFromSql().map((r) => r.metric_key), ...EXTRA_KEYS].map((k) => currentRow(k))
  expect(rows.every(Boolean), 'o cheie oglindită nu mai există în migrații').toBe(true)
  return rows.map((r) => r!)
}

describe('fixtures ↔ registrul de metrici', () => {
  it('migrația are cel puțin cele 16 definiții de nivel A (parserul de test funcționează)', () => {
    expect(registryFromSql().length).toBeGreaterThanOrEqual(16)
  })

  it('definitions.json = rândurile din migrații: nivelul A și cheile suplimentare ale Overview (chei, versiuni, nume, formule, unități, surse, direcții, stare)', () => {
    expect(FIXTURE_DEFINITIONS).toEqual(parseDefinitions(fixtureRegistry()))
  })

  it('parserul citește și rândurile cu etichetă tehnică și explicație (decizia AL): cele 41 de versiuni noi, plus rata de implicare (decizia AN) și numele „Share of voice în AI” (decizia BQ) și „AI Mention Rate” (decizia BR), „AI Recommendation Rate” (decizia BS), și sursele noi ale pozițiilor și răspunsurilor AI (decizia CF)', () => {
    const al = readdirSync(migrations).filter((f) => f.endsWith('.sql')).flatMap((f) => [...readFileSync(join(migrations, f), 'utf8').matchAll(ROW_AL)].map(toRowAl))
    expect(al).toHaveLength(56)
    expect(al.filter((r) => r.version === 1).map((r) => r.metric_key)).toEqual(['ga4_engagement_rate'])
    expect(currentRow('ga4_engagement_rate')).toMatchObject({ version: 1, name_ro: 'Rata de implicare', tech_label: 'Engagement rate', unit: 'percent', lifecycle: 'active' })
    expect(currentRow('gsc_clicks')).toMatchObject({ version: 3, name_ro: 'Clickuri', tech_label: 'Clicks' })
    expect(currentRow('ai_mention_rate')).toMatchObject({ version: 5, name_ro: 'AI Mention Rate', tech_label: null, unit: 'percent', lifecycle: 'draft', primary_source: 'sevisible' })
    expect(currentRow('ai_overviews_mention_rate')).toMatchObject({ version: 4, name_ro: 'AI Overviews: Mention Rate', tech_label: null })
    expect(currentRow('ai_recommendation_rate')).toMatchObject({ version: 4, name_ro: 'AI Recommendation Rate', tech_label: null, unit: 'percent', lifecycle: 'draft' })
    // Decizia CF (14 dec. 2026): pozițiile și răspunsurile AI au versiuni noi, cu sursele care au înlocuit SEOmonitor.
    expect(currentRow('seomonitor_visibility_latest')).toMatchObject({ version: 3, name_ro: 'Vizibilitate în căutări', primary_source: 'seranking' })
    expect(currentRow('ai_sov')).toMatchObject({ version: 5, name_ro: 'Share of voice în AI', tech_label: 'AI SoV în setul urmărit', unit: 'percent', lifecycle: 'draft' })
  })

  it('niciun text al definițiilor din fixtures nu numește un instrument de colectare (decizia AJ-2)', () => {
    const tool = /seomonitor|se ranking|se visible|search console|gsc|ga4|google analytics|clarity|planable|airbyte/i
    for (const d of FIXTURE_DEFINITIONS) {
      expect([d.label, d.tech_label, d.help, d.formula, d.aggregation_label, d.lifecycle_note].filter(Boolean).join(' '), d.metric_key).not.toMatch(tool)
    }
  })

  it('cheile din registru.md = cheile de nivel A din toate migrațiile (nivelul B e în registry-b.md)', () => {
    const md = readFileSync(join(ROOT, 'docs/metrics/registry.md'), 'utf8')
    // O cheie cu două versiuni (de ex. metricile AI, H-2) apare pe două rânduri în document; aici contează cheile.
    const keys = [...new Set([...md.matchAll(/^\| `([a-z0-9_]+)` \| \d+ \|/gm)].map((m) => m[1]))]
    const levelB = new Set([...readFileSync(join(ROOT, 'docs/metrics/registry-b.md'), 'utf8').matchAll(/^\| `([a-z0-9_]+)` \| \d+ \|/gm)].map((m) => m[1]))
    const all = readdirSync(migrations)
      .filter((f) => f.endsWith('.sql'))
      .sort()
      .flatMap((f) => [...readFileSync(join(migrations, f), 'utf8').matchAll(/^\s*\('([a-z][a-z0-9_]*)', \d+, '/gm)].map((m) => m[1]!))
    const levelA = [...new Set(all)].filter((k) => !levelB.has(k))
    expect(keys).toEqual(levelA)
    // Prima migrație rămâne baza nivelului A; cele adăugate ulterior (de ex. AI, D-15) vin după.
    expect(levelA.slice(0, registryFromSql().length)).toEqual(registryFromSql().map((r) => r.metric_key))
  })

  it('profilurile de date fictive acoperă exact cheile oglindite din registru, nimic în plus', () => {
    expect(Object.keys(profilesFile.profiles)).toEqual(fixtureRegistry().map((r) => r.metric_key))
  })

  it('unitatea din profil e cea din registru', () => {
    const units = Object.fromEntries(fixtureRegistry().map((r) => [r.metric_key, r.unit]))
    for (const [key, p] of Object.entries(profilesFile.profiles)) expect(p.unit, key).toBe(units[key])
  })
})
