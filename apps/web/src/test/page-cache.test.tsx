import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { DataProviders } from '../contracts'
import { pageReady, renderApp, where } from './renderApp'

/** Numără cererile care ajung la furnizorii de bază (adică la server), pe metodele paginii „Vizibilitate în AI”. */
function counting() {
  const calls = { cards: 0, engines: 0, cited: 0 }
  const wrap = (b: DataProviders): DataProviders => ({
    ...b,
    metrics: { ...b.metrics, metrics: async (c, k) => (calls.cards++, b.metrics.metrics(c, k)) },
    ai: {
      ...b.ai,
      engines: async (c, f) => (calls.engines++, b.ai.engines(c, f)),
      citedSources: async (c, f) => (calls.cited++, b.ai.citedSources(c, f)),
    },
  })
  return { calls, wrap }
}

const go = async (name: string) => userEvent.click(within(await screen.findByRole('navigation', { name: 'Module' })).getByRole('link', { name }))
const loading = () => screen.queryAllByRole('status', { name: /Se încarcă/ })

describe('aplicația întreagă: întoarcerea pe o pagină deja văzută (decizia BN)', () => {
  it('aceeași pagină, aceeași perioadă: rezultatele apar pe loc, fără „se încarcă” și fără cereri noi', async () => {
    const { calls, wrap } = counting()
    renderApp({ route: '/brands/brand-urinal/ai', wrap })
    await pageReady('Ce spun asistenții AI despre brand')
    const first = { ...calls }
    expect(first.engines).toBeGreaterThan(0)
    expect(first.cards).toBeGreaterThan(0)

    await go('Căutări și SEO')
    await pageReady('Căutări și SEO')
    const away = { ...calls }

    await go('Vizibilitate în AI')
    await waitFor(() => expect(where()).toBe('/brands/brand-urinal/ai'))
    // Fără așteptare: prima desenare a paginii are deja rezultatele.
    expect(screen.getByRole('heading', { level: 1, name: 'Ce spun asistenții AI despre brand' })).toBeInTheDocument()
    expect(loading()).toHaveLength(0)
    expect(calls).toEqual(away)
    expect(calls.engines).toBe(first.engines)
    expect(calls.cited).toBe(first.cited)
  })

  it('altă perioadă înseamnă altă cerere; întoarcerea la prima perioadă vine din memorie', async () => {
    const { calls, wrap } = counting()
    renderApp({ route: '/brands/brand-urinal/ai', wrap })
    await pageReady('Ce spun asistenții AI despre brand')
    const first = calls.engines

    await userEvent.click(screen.getByRole('button', { name: 'Perioadă' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Ultimele 7 zile/ }))
    await waitFor(() => expect(where()).toBe('/brands/brand-urinal/ai?period=7d'))
    await pageReady('Ce spun asistenții AI despre brand')
    expect(calls.engines).toBeGreaterThan(first)
    const second = calls.engines

    await userEvent.click(screen.getByRole('button', { name: 'Perioadă' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Ultimele 28 de zile/ }))
    await waitFor(() => expect(where()).not.toContain('period=7d'))
    expect(loading()).toHaveLength(0)
    expect(calls.engines).toBe(second)
  })
})
