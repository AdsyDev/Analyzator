import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { failed } from '../contracts'
import { pageReady, renderApp } from '../test/renderApp'

/** Etichetele distincte ale liniilor de pe graficele paginii (aceeași adnotare apare pe fiecare grafic de evoluție). */
const eventLabels = () => [...new Set(screen.queryAllByTestId('chart-event').map((l) => l.textContent))].sort()

describe('adnotările ajung pe graficele modulului (decizia BB)', () => {
  it('Căutări și SEO: adnotările pentru toate graficele și cele alese pentru pagină', async () => {
    renderApp({ route: '/brands/brand-urinal/seo' })
    await pageReady('Căutări și SEO')
    await waitFor(() => expect(eventLabels()).toEqual(['Pagină nouă de produs', 'Start campanie']))
  })

  it('Vizibilitate în AI: doar adnotările pentru toate graficele, nu și cele alese pentru alte pagini', async () => {
    renderApp({ route: '/brands/brand-urinal/ai' })
    await pageReady('Ce spun asistenții AI despre brand')
    await waitFor(() => expect(eventLabels()).toEqual(['Start campanie']))
  })

  it('Competiție: și schimbarea setului de competitori, recunoscută automat', async () => {
    renderApp({ route: '/brands/brand-urinal/competition?period=90d' })
    await pageReady('Competiție')
    await waitFor(() => expect(eventLabels()).toEqual(expect.arrayContaining(['Set de competitori v3', 'Start campanie'])))
    expect(eventLabels()).not.toContain('Pagină nouă de produs')
  })

  it('clientul vede aceleași linii ca echipa', async () => {
    renderApp({ route: '/brands/brand-urinal/seo', role: 'client_viewer' })
    await pageReady('Căutări și SEO')
    await waitFor(() => expect(eventLabels()).toEqual(['Pagină nouă de produs', 'Start campanie']))
  })

  it('o singură citire pe brand și pe modul; în afara modulelor cu grafice de evoluție, niciuna', async () => {
    let reads = 0
    const counting = (b: Parameters<NonNullable<Parameters<typeof renderApp>[0]['wrap']>>[0]) => ({ ...b, insights: { ...b.insights, annotations: (id: string) => { reads++; return b.insights.annotations(id) } } })
    renderApp({ route: '/brands/brand-urinal/seo', wrap: counting })
    await pageReady('Căutări și SEO')
    await waitFor(() => expect(eventLabels().length).toBeGreaterThan(0))
    expect(reads).toBe(1)
    reads = 0
    renderApp({ route: '/brands/brand-urinal/reports', wrap: counting })
    await pageReady('Rapoarte')
    expect(reads).toBe(0)
  })

  it('dacă lista nu se poate citi, graficele rămân, fără linii și fără eroare în locul lor', async () => {
    renderApp({ route: '/brands/brand-urinal/seo', wrap: (b) => ({ ...b, insights: { ...b.insights, annotations: async () => failed('Adnotările nu au putut fi citite.') } }) })
    await pageReady('Căutări și SEO')
    expect((await screen.findAllByRole('group', { name: /Folosește săgețile/ })).length).toBeGreaterThan(0)
    expect(screen.queryByTestId('chart-event')).toBeNull()
    expect(screen.queryByText('Adnotările nu au putut fi citite.')).toBeNull()
  })
})
