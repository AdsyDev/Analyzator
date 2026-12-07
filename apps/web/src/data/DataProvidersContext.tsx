import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useAuth } from '../auth/AuthContext'
import type { DataProviders } from '../contracts'
import { withCache } from './cache'

const DataProvidersContext = createContext<DataProviders | null>(null)

export function DataProvidersProvider({ providers, children }: { providers: DataProviders; children: ReactNode }) {
  return <DataProvidersContext.Provider value={providers}>{children}</DataProvidersContext.Provider>
}

/**
 * Furnizorii aplicației, cu memoria rezultatelor (`./cache`, decizia BN). Memoria ține de sesiune: la schimbarea
 * utilizatorului, a rolului sau la ieșirea din cont se creează una nouă, goală, deci nimic din ce a văzut un utilizator
 * nu poate fi dat altuia (regula 3). Stă sub `AuthProvider`.
 */
export function CachedDataProviders({ providers, children }: { providers: DataProviders; children: ReactNode }) {
  const { state } = useAuth()
  const session = state.status === 'signed_in' ? `${state.user.id}|${state.user.role}` : state.status
  // `session` nu e folosit în calcul: e motivul pentru care memoria se reface.
  const cached = useMemo(() => withCache(providers), [providers, session])
  return <DataProvidersProvider providers={cached}>{children}</DataProvidersProvider>
}

export function useProviders(): DataProviders {
  const ctx = useContext(DataProvidersContext)
  if (!ctx) throw new Error('useProviders se folosește în interiorul DataProvidersProvider')
  return ctx
}
