// Colectorul „Accesul roboților AI”. Rulare: npm run collect:robots [-- --brand <uuid>]
// Citește /robots.txt de pe domeniul fiecărui brand activ și scrie regulile pentru roboții din crawlers.json.
// Nu are nevoie de niciun furnizor sau token: doar SUPABASE_URL și SUPABASE_SERVICE_ROLE_KEY.
// Contract: docs/contracts/robots.md.

import { parseArgs } from 'node:util'
import { SupabaseRest, supabaseConfigFromEnv } from '../shared/supabase-rest.ts'
import { collectRobots } from './collect-core.ts'

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { brand: { type: 'string' } }, strict: true })
  const db = new SupabaseRest(supabaseConfigFromEnv(process.env))
  const outcomes = await collectRobots({ db }, { brandId: values.brand })

  let failed = 0
  for (const o of outcomes) {
    if (o.status === 'not_configured') {
      console.log(`robots.txt brand ${o.brand_id}: nerulat (${o.reason})`)
      continue
    }
    const file = o.http_status === 200 ? 'fișier citit' : o.http_status === 404 || o.http_status === 410 ? `site fără robots.txt (HTTP ${o.http_status})` : 'fișier necitit'
    console.log(`robots.txt brand ${o.brand_id}: ${o.status}, ${file}, ${o.rows_written} roboți scriși`)
    for (const e of o.errors) console.log(`  ${e.code}${e.status ? ` (HTTP ${e.status})` : ''}`)
    if (o.status === 'failed') failed++
  }
  if (outcomes.length === 0) console.log(values.brand ? `Niciun brand activ cu ID-ul ${values.brand}.` : 'Niciun brand activ.')
  if (failed) process.exitCode = 1
}

main().catch((err: unknown) => {
  console.error(`Eroare: ${(err as Error).message}`)
  process.exitCode = 1
})
