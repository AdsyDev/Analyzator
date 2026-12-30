// Încarcă un raport Disease intelligence (decizia CJ). Rulare: workflow-ul manual `disease-report`, sau local:
//   npm run disease-report -- --report lecigon-2026-09-01_2026-11-30 --client <slug client> [--apply]
// Fără --apply, doar verifică fișierul și arată ce ar scrie.

import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { SupabaseRest, supabaseConfigFromEnv } from '../shared/supabase-rest.ts'
import { loadReport, parseReportFile } from './core.ts'

const TEXT = { exists: 'există', created: 'creat', to_create: 'de creat', replaced: 'înlocuit', to_replace: 'de înlocuit' } as const

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { report: { type: 'string' }, client: { type: 'string' }, apply: { type: 'boolean', default: false } }, strict: true })
  if (!values.report || !/^[a-z0-9_-]+$/.test(values.report)) throw new Error('--report e numele fișierului din connectors/disease-reports/reports, fără .json')
  if (!values.client) throw new Error('--client e obligatoriu (slug-ul clientului)')
  const file = parseReportFile(JSON.parse(readFileSync(new URL(`./reports/${values.report}.json`, import.meta.url), 'utf8')))
  const out = await loadReport(new SupabaseRest(supabaseConfigFromEnv(process.env)), file, { client: values.client, apply: values.apply })
  console.log(`Client ${out.client} · brand ${out.brand}: ${TEXT[out.brand_state]} · raport ${file.period_start} – ${file.period_end}: ${TEXT[out.report_state]}`)
  if (!values.apply) console.log('Rulare de probă: nimic scris. Repornește cu apply = true ca să scrii.')
}

main().catch((err: unknown) => {
  console.error(`Eroare: ${(err as Error).message}`)
  process.exitCode = 1
})
