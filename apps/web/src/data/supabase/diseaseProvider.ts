import { failed, notConnected, parseDiseaseContent, ready, type DiseaseContent, type DiseaseProvider } from '../../contracts'
import type { DataClient } from './dataClient'
import { QUERY_FAILED } from './dataClient'

const CONTRACT = 'Răspunsul serverului nu respectă contractul așteptat. Reîncearcă sau anunță echipa tehnică.'

/** Ultimul raport Disease intelligence al spațiului, citit prin sesiunea utilizatorului (RLS). */
export function createSupabaseDisease(client: DataClient): DiseaseProvider {
  return {
    async report(brandId) {
      const { data, error } = await client
        .from('disease_reports')
        .select('id, period_start, period_end, report_date, title, subtitle, content')
        .eq('brand_id', brandId)
        .order('period_end', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) return failed(QUERY_FAILED)
      if (!data) return notConnected('Spațiul nu are încă niciun raport încărcat.')
      const r = data as unknown as { id: string; period_start: string; period_end: string; report_date: string; title: string; subtitle: string | null; content: unknown }
      let content: DiseaseContent
      try {
        content = parseDiseaseContent(r.content)
      } catch {
        return failed(CONTRACT)
      }
      return ready({ id: r.id, period: { from: r.period_start, to: r.period_end }, report_date: r.report_date, title: r.title, subtitle: r.subtitle, content })
    },
  }
}
