import { createContext, useCallback, useContext, type ReactNode } from 'react'
import type { MetricItem } from '../contracts'
import { metricView, type MetricView } from '../lib/metricView'

/**
 * Cine citește pagina: echipa agenției sau clientul.
 *
 * Decizia AV (cererea proprietarului produsului din 3 dec. 2026): clientul nu vede mesajele despre date întârziate
 * („Ultimele date sunt din …; colectarea nu s-a actualizat la timp”, „Datele sunt întârziate”, eticheta „Învechit”).
 * Întârzierea unei colectări e treaba echipei, care o vede în continuare. Valoarea, variația și linia „Date până la”
 * rămân aceleași pentru toți: starea indicatorului nu se schimbă, doar comentariul despre ea.
 *
 * Fără provider (o componentă desenată singură), vederea e cea a agenției: nimic nu se ascunde pe tăcute.
 */
const AudienceCtx = createContext(true)

export function AudienceProvider({ agency, children }: { agency: boolean; children: ReactNode }) {
  return <AudienceCtx.Provider value={agency}>{children}</AudienceCtx.Provider>
}

/** `true` pentru rolurile de agenție. */
export function useAgencyView(): boolean {
  return useContext(AudienceCtx)
}

/** `metricView` pentru cititorul paginii: clientului nu i se spune că datele sunt întârziate. */
export function useMetricView(): (m: MetricItem) => MetricView {
  const agency = useAgencyView()
  return useCallback((m: MetricItem) => metricView(m, { hideStale: !agency }), [agency])
}
