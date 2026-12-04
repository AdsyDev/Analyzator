import { createContext, useContext, type ReactNode } from 'react'
import type { ChartEvent } from '../lib/chartEvents'

const NONE: readonly ChartEvent[] = []
const ChartEventsContext = createContext<readonly ChartEvent[]>(NONE)

/**
 * Evenimentele notate pentru graficele de evoluție ale paginii curente (decizia BB). Le pune aici layoutul, o dată pe
 * brand și pe modul; fiecare `TrendChart` care își cunoaște zilele (`dates`) le desenează singur. Fără furnizor, lista e goală.
 */
export function ChartEventsProvider({ events, children }: { events: readonly ChartEvent[]; children: ReactNode }) {
  return <ChartEventsContext.Provider value={events}>{children}</ChartEventsContext.Provider>
}

export const useChartEvents = (): readonly ChartEvent[] => useContext(ChartEventsContext)
