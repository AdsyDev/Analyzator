// Conectorul zilnic SE Visible (întrebările urmărite și răspunsurile asistenților AI; decizia CF). Rulare: npm run collect:sevisible
// Conexiunile: `seranking_account` per client (cheia API din Vault) și `sevisible` per brand (proiectul).
// Contract: docs/contracts/sevisible.md.

import { SupabaseRest, supabaseConfigFromEnv } from '../shared/supabase-rest.ts'
import { collectSevisible } from './collect-core.ts'

async function main(): Promise<void> {
  const db = new SupabaseRest(supabaseConfigFromEnv(process.env))
  // Doar rularea manuală o poate cere (fluxul nu o transmite la rulările programate): ziua de azi, cu verificarea în curs.
  const includeTodayInProgress = process.env.SEVISIBLE_INCLUDE_TODAY_IN_PROGRESS === 'true'
  if (includeTodayInProgress) console.log('Rulare la cerere: ziua de azi se ia și dacă verificarea ei e în curs în SE Visible.')
  const outcomes = await collectSevisible({ db, includeTodayInProgress })
  let failed = 0
  for (const o of outcomes) {
    const real = o.errors.filter((e) => !e.code.startsWith('parser_'))
    const notes = o.errors.filter((e) => e.code === 'parser_note')
    const invalid = o.errors.length - real.length - notes.length
    const detail = o.status === 'not_connected' ? `not_connected (${o.reason ?? ''})` : `${o.status}, ${o.rows_written} rânduri, ${real.length} erori, ${notes.length} note${invalid ? `, ${invalid} elemente invalide` : ''}`
    console.log(`brand ${o.brand_id ?? '—'} · ${o.source}: ${detail}`)
    for (const e of real) console.log(`  ${e.code}${e.dimension ? ` [${e.dimension}]` : ''}: ${e.message}`)
    // Notele spun ce nu s-a colectat și de ce (platforme sărite, zile rămase din arhivă, răspunsuri în plus).
    for (const e of notes) console.log(`  notă${e.dimension ? ` [${e.dimension}]` : ''}: ${e.message}`)
    if (o.status === 'failed') failed++
  }
  if (outcomes.length === 0) console.log('Nicio conexiune SE Visible activă.')
  if (failed) process.exitCode = 1
}

main().catch((err: unknown) => {
  console.error(`Eroare: ${(err as Error).message}`)
  process.exitCode = 1
})
