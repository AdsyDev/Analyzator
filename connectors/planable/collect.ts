// Conectorul zilnic Planable (social și Listening; decizia BI). Rulare: npm run collect:planable
// Conexiunile: `planable_account` per client (tokenul din Vault) și `planable` per brand (workspace-ul).
// Contract: docs/contracts/planable.md.

import { SupabaseRest, supabaseConfigFromEnv } from '../shared/supabase-rest.ts'
import { ATTRIBUTION, collectPlanable, MENTIONS_SKIPPED, MENTIONS_WITHOUT_LINK } from './collect-core.ts'

async function main(): Promise<void> {
  const db = new SupabaseRest(supabaseConfigFromEnv(process.env))
  const outcomes = await collectPlanable({ db })
  let failed = 0
  for (const o of outcomes) {
    const detail = o.status === 'not_connected' ? `not_connected (${o.reason ?? ''})` : `${o.status}, ${o.rows_written} rânduri, ${o.errors.length} erori/note`
    console.log(`brand ${o.brand_id ?? '—'} · ${o.source}: ${detail}`)
    for (const e of o.errors.filter((x) => !x.code.startsWith('parser_'))) console.log(`  ${e.code}${e.dimension ? ` [${e.dimension}]` : ''}: ${e.message}`)
    // Mențiunile sărite sunt note, dar schimbă câte mențiuni apar în aplicație: se scriu mereu, pe rețea și motiv.
    for (const e of o.errors.filter((x) => x.dimension === MENTIONS_SKIPPED || x.dimension === MENTIONS_WITHOUT_LINK)) console.log(`  ${e.message}`)
    // Atribuirea pe competitori: ce apare în Competiție și ce nu, cu motivul.
    for (const e of o.errors.filter((x) => x.dimension === ATTRIBUTION)) console.log(`  ${e.message}`)
    if (o.status === 'failed') failed++
  }
  if (outcomes.length === 0) console.log('Nicio conexiune Planable activă.')
  if (failed) process.exitCode = 1
}

main().catch((err: unknown) => {
  console.error(`Eroare: ${(err as Error).message}`)
  process.exitCode = 1
})
