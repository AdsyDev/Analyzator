import { useMemo, type ReactNode } from 'react'
import { ChartEventsProvider } from '../components/ChartEvents'
import { ANNOTATION_MODULES, type AnnotationModule } from '../contracts'
import { useProviders } from '../data/DataProvidersContext'
import { useAsync } from '../data/useAsync'
import type { ChartEvent } from '../lib/chartEvents'

const hasCharts = (segment: string | null): segment is AnnotationModule => segment !== null && (ANNOTATION_MODULES as readonly string[]).includes(segment)

/**
 * Evenimentele notate pentru graficele modulului curent (decizia BB). Se citesc o dată pe brand și pe modul, deci o
 * adnotare adăugată în „Analize și acțiuni” apare la următoarea deschidere a unui modul. În afara modulelor cu grafice
 * de evoluție nu se face nicio cerere. Adnotările sunt un strat peste grafice: dacă lista nu se poate citi, graficele
 * rămân fără linii, fără niciun mesaj de eroare în locul lor.
 */
export function ChartEventsHost({ brandId, segment, children }: { brandId: string | null; segment: string | null; children: ReactNode }) {
  const providers = useProviders()
  const module = hasCharts(segment) ? segment : null
  const list = useAsync(() => (brandId && module ? Promise.resolve().then(() => providers.insights.annotations(brandId)) : Promise.resolve(null)), [providers, brandId, module])
  const events = useMemo<readonly ChartEvent[]>(() => {
    const r = list.state.status === 'done' ? list.state.value : null
    if (!r || r.kind !== 'ready' || !module) return []
    return r.data.annotations.filter((a) => a.modules.length === 0 || a.modules.includes(module)).map((a) => ({ id: a.id, date: a.date, label: a.label }))
  }, [list.state, module])
  return <ChartEventsProvider events={events}>{children}</ChartEventsProvider>
}
