import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../auth/AuthContext'
import { ready, type DataProviders } from '../contracts'
import { createPreviewAuth } from '../preview/previewAuth'
import { CachedDataProviders, useProviders } from './DataProvidersContext'
import { useAsync } from './useAsync'

function Brands() {
  const providers = useProviders()
  const { state } = useAsync(() => providers.brands.list(), [providers])
  return <output>{state.status === 'done' && state.value.kind === 'ready' ? state.value.data.map((b) => b.name).join(',') : state.status}</output>
}

describe('CachedDataProviders (decizia BN)', () => {
  it('memoria ține de sesiune: alt rol sau ieșirea din cont pornesc de la zero, fără nimic din ce s-a văzut înainte (regula 3)', async () => {
    const auth = createPreviewAuth('agency_admin')
    // Serverul răspunde după rolul sesiunii, ca RLS: același apel, alte branduri.
    const list = vi.fn(async () => ready([{ name: auth.preview?.role === 'client_viewer' ? 'Doar brandul clientului' : 'Toate brandurile' }]))
    const providers = { kind: 'supabase', brands: { list } } as unknown as DataProviders
    const tree = (show: boolean) => (
      <AuthProvider source={auth}>
        <CachedDataProviders providers={providers}>{show && <Brands />}</CachedDataProviders>
      </AuthProvider>
    )
    const { rerender } = render(tree(true))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Toate brandurile'))

    // Aceeași sesiune, pagina redeschisă: din memorie.
    rerender(tree(false))
    rerender(tree(true))
    expect(screen.getByRole('status')).toHaveTextContent('Toate brandurile')
    expect(list).toHaveBeenCalledTimes(1)

    act(() => auth.preview?.setRole('client_viewer'))
    expect(screen.getByRole('status')).not.toHaveTextContent('Toate brandurile')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Doar brandul clientului'))
    expect(list).toHaveBeenCalledTimes(2)

    await act(() => auth.signOut())
    act(() => auth.preview?.signIn('agency_admin'))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Toate brandurile'))
    // O cerere fără sesiune (arborele de test nu are poarta de autentificare) și una după reintrare: niciuna din memorie.
    expect(list).toHaveBeenCalledTimes(4)
  })
})
