// Clienții demonstrativi (decizia CA): datele lor sunt fictive și le scrie doar `public.demo_generate`.
// Niciun colector nu citește de la un furnizor și nu scrie rulări pentru ei.

import { assertUuid, type Db } from './supabase-rest.ts'

export const DEMO_SKIP_REASON = 'client demonstrativ (date fictive, fără colectare)'

/** ID-urile clienților marcați `is_demo`. Un rând care nu respectă filtrul oprește rularea. */
export async function loadDemoTenantIds(db: Db): Promise<Set<string>> {
  const rows = await db.select<{ id: string; is_demo: boolean }>('tenants', 'select=id,is_demo&is_demo=eq.true')
  const ids = new Set<string>()
  for (const row of rows) {
    if (row.is_demo !== true) throw new Error(`Clientul ${row.id} nu corespunde filtrului; opresc rularea.`)
    assertUuid(row.id, 'tenant_id')
    ids.add(row.id)
  }
  return ids
}
