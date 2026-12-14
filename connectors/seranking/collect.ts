// Conectorul zilnic SE Ranking (cuvintele urmărite, pozițiile în Google și vizibilitatea; decizia CF). Rulare: npm run collect:seranking
// Conexiunile: `seranking_account` per client (cheia API din Vault) și `seranking` per brand (proiectul).
// Contract: docs/contracts/seranking.md.

import { SupabaseRest, supabaseConfigFromEnv } from '../shared/supabase-rest.ts'
import { collectSeranking } from './collect-core.ts'

async function main(): Promise<void> {
  const db = new SupabaseRest(supabaseConfigFromEnv(process.env))
  const outcomes = await collectSeranking({ db })
  let failed = 0
  for (const o of outcomes) {
    const real = o.errors.filter((e) => !e.code.startsWith('parser_'))
    const notes = o.errors.filter((e) => e.code === 'parser_note')
    const invalid = o.errors.length - real.length - notes.length
    const detail = o.status === 'not_connected' ? `not_connected (${o.reason ?? ''})` : `${o.status}, ${o.rows_written} rânduri, ${real.length} erori, ${notes.length} note${invalid ? `, ${invalid} elemente invalide` : ''}`
    console.log(`brand ${o.brand_id ?? '—'} · ${o.source}: ${detail}`)
    for (const e of real) console.log(`  ${e.code}${e.dimension ? ` [${e.dimension}]` : ''}: ${e.message}`)
    // Notele spun ce nu s-a colectat și de ce (motoare sărite, zile rămase din arhivă, cuvinte arhivate).
    for (const e of notes) console.log(`  notă${e.dimension ? ` [${e.dimension}]` : ''}: ${e.message}`)
    if (o.status === 'failed') failed++
  }
  if (outcomes.length === 0) console.log('Nicio conexiune SE Ranking activă.')
  if (failed) process.exitCode = 1
}

main().catch((err: unknown) => {
  console.error(`Eroare: ${(err as Error).message}`)
  process.exitCode = 1
})
