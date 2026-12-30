import { failed, notConnected, ready, type BrandsProvider, type Competitor, type CompetitorSet } from '../../contracts'
import { serverPeriodKind, todayBucharest } from '../../lib/period'
import type { DataClient } from './dataClient'
import { QUERY_FAILED } from './dataClient'
import { parsePortfolioStatus } from './parsePortfolio'

const CONTRACT = 'Răspunsul serverului nu respectă contractul așteptat. Reîncearcă sau anunță echipa tehnică.'

/** Spațiile de brand și setul de competitori efectiv, citite prin sesiunea utilizatorului (RLS). */
export function createSupabaseBrands(client: DataClient, now: () => Date = () => new Date()): BrandsProvider {
  return {
    async list() {
      const read = (columns: string) => client.from('brands').select(columns).eq('status', 'active').order('name')
      let { data, error } = await read('id, tenant_id, name, domain, intelligence_type')
      // Aplicația și migrațiile se publică separat: până apare coloana (42703), toate spațiile sunt Brand intelligence.
      if (error?.code === '42703') ({ data, error } = await read('id, tenant_id, name, domain'))
      if (error) return failed(QUERY_FAILED)
      const rows = (data ?? []) as unknown as Array<{ id: string; tenant_id: string; name: string; domain: string | null; intelligence_type?: string }>
      // Numele clientului e doar o etichetă în bara de context: dacă nu se poate citi, brandurile rămân utilizabile.
      const tenants = rows.length === 0 ? { data: [], error: null } : await client.from('tenants').select('id, name, is_demo').in('id', [...new Set(rows.map((r) => r.tenant_id))])
      const tenantRows = tenants.error ? [] : ((tenants.data ?? []) as unknown as Array<{ id: string; name: string; is_demo: boolean }>)
      const tenantName = new Map(tenantRows.map((t) => [t.id, t.name]))
      // Marcajul de client demonstrativ (decizia CA) e adevărat doar când baza îl dă explicit `true`.
      const demoTenants = new Set(tenantRows.filter((t) => t.is_demo === true).map((t) => t.id))
      // Nu există încă o categorie în schemă: `null`, nu un text presupus.
      return ready(rows.map((r) => ({ id: r.id, tenant_id: r.tenant_id, tenant_name: tenantName.get(r.tenant_id) ?? null, is_demo: demoTenants.has(r.tenant_id), intelligence_type: r.intelligence_type === 'disease' ? 'disease' as const : 'brand' as const, name: r.name, category: null, domain: r.domain })))
    },

    async competitorSet(brandId) {
      const today = todayBucharest(now())
      const set = await client
        .from('competitor_sets')
        .select('id, version, effective_from')
        .eq('brand_id', brandId)
        .lte('effective_from', today)
        .order('effective_from', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (set.error) return failed(QUERY_FAILED)
      const s = set.data as { id: string; version: number; effective_from: string } | null
      // Lipsa setului e o stare de configurare, nu o eroare: fără „Reîncearcă", cu motivul afișat.
      if (!s) return notConnected('Brandul nu are încă un set de competitori în vigoare; comparația apare după configurarea lui.')
      const members = await client.from('competitor_set_members').select('id, name, sort_order').eq('competitor_set_id', s.id).order('sort_order')
      if (members.error) return failed(QUERY_FAILED)
      const competitors = ((members.data ?? []) as unknown as Array<{ id: string; name: string }>).map<Competitor>((m, i) => ({ id: m.id, name: m.name, label: `C${i + 1}` }))
      return ready<CompetitorSet>({ brand_id: brandId, version: s.version, effective_from: s.effective_from, competitors })
    },

    async portfolioStatus(ctx, keys) {
      const { data, error } = await client.rpc('brand_portfolio_status', {
        p_brand_id: ctx.brandId,
        p_start: ctx.period.from,
        p_end: ctx.period.to,
        p_kind: serverPeriodKind(ctx.period.preset, ctx.comparison),
        p_metric_keys: [...keys],
      })
      if (error) return failed(error.code === '42501' ? 'Nu ai acces la acest spațiu de brand.' : QUERY_FAILED)
      const parsed = parsePortfolioStatus(data)
      // Starea e a indicatorilor ceruți: un răspuns pe alți indicatori nu se afișează lângă tabelul paginii.
      if (!parsed || parsed.metric_keys.length !== keys.length || !keys.every((k) => parsed.metric_keys.includes(k))) return failed(CONTRACT)
      return ready(parsed)
    },
  }
}
