import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { pageReady, renderApp, where } from '../../test/renderApp'
import { missingWith } from '../../test/missing'

const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!
const ROUTE = '/brands/brand-urinal/ux'
const open = () => pageReady('Experiența pe site')

describe('User experience: pagina (E-1, varianta a)', () => {
  it('titlul, subtitlul și secțiunea „Comportament pe dispozitiv”; apare în meniu după Trafic', async () => {
    renderApp({ route: ROUTE })
    await open()
    expect(screen.getByText(/Cum folosesc vizitatorii site-ul: unde se blochează, unde renunță/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Comportament pe dispozitiv' })).toBeInTheDocument()
    const links = within(screen.getByRole('navigation', { name: 'Module' })).getAllByRole('link').map((a) => a.textContent)
    expect(links.indexOf('Experiența pe site')).toBe(links.indexOf('Trafic și conversii') + 1)
    expect(document.title).toBe('Experiența pe site · Urinal · Analyzator')
  })

  it('o singură cerere Clarity; niciuna pentru canale, AI referrals sau tracking', async () => {
    const calls = { ch: 0, ai: 0, cl: 0, tq: 0 }
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, traffic: { ...b.traffic, channels: async (c, d) => (calls.ch++, b.traffic.channels(c, d)), aiReferrals: async (c) => (calls.ai++, b.traffic.aiReferrals(c)), clarityDevices: async (c) => (calls.cl++, b.traffic.clarityDevices(c)), trackingQuality: async (c) => (calls.tq++, b.traffic.trackingQuality(c)) } }) })
    await open()
    await within(section('Comportament pe dispozitiv')).findByRole('table')
    expect(calls).toEqual({ ch: 0, ai: 0, cl: 1, tq: 0 })
  })

  it('un brand nepermis nu declanșează nicio cerere Clarity', async () => {
    const { providers } = renderApp({ route: '/brands/brand-strain/ux' })
    const spy = vi.spyOn(providers.traffic, 'clarityDevices')
    expect(await screen.findByRole('heading', { name: 'Spațiu de brand indisponibil' })).toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('User experience: comportament (Clarity), mutat din Trafic', () => {
  it('Urinal: banner de sincronizare cu motivul, „Reconectează în Surse" pentru agency_admin', async () => {
    renderApp({ route: ROUTE })
    await open()
    const alert = await within(section('Comportament pe dispozitiv')).findByRole('alert')
    expect(alert).toHaveTextContent('Colectarea are probleme: Tokenul API a expirat.')
    expect(alert).toHaveTextContent(/Afișăm ultimele date importate/)
    await userEvent.click(within(alert).getByRole('button', { name: 'Reconectează în Surse' }))
    await waitFor(() => expect(where()).toBe('/admin/clients/brand-urinal?source=clarity'))
  })

  it.each(['strategist', 'client_viewer'] as const)('%s vede bannerul, fără detaliul tehnic și fără acțiunea spre Surse', async (role) => {
    renderApp({ route: ROUTE, role })
    await open()
    const alert = await within(section('Comportament pe dispozitiv')).findByRole('alert')
    expect(alert).toHaveTextContent(/Colectarea are probleme\. .*Afișăm ultimele date importate/)
    expect(alert).not.toHaveTextContent(/Token|Clarity/)
    expect(within(alert).queryByRole('button')).toBeNull()
  })

  it('tabelul: patru metrici din registru, coloanele Toate + device, definiții provizorii marcate, stare Învechit', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Comportament pe dispozitiv')
    const table = await within(s).findByRole('table')
    for (const h of ['Indicator', 'Toate', 'Desktop', 'Mobil', 'Tabletă', 'Stare']) expect(within(table).getByRole('columnheader', { name: h })).toBeInTheDocument()
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual([
      expect.stringContaining('Sesiuni cu clickuri repetate'), expect.stringContaining('Sesiuni cu clickuri fără efect'), expect.stringContaining('Sesiuni cu întoarcere rapidă'), expect.stringContaining('Adâncimea medie de derulare'),
    ])
    for (const r of rows) {
      expect(within(r).getByText('Provizoriu')).toBeInTheDocument() // definiții draft în registru
      expect(within(r).getByText('Învechit')).toBeInTheDocument()
    }
    expect(within(s).getAllByText(/Date până la/).length).toBeGreaterThan(0)
  })

  it('valorile pe device nu sunt zero când lipsesc: Proenzi nu are Clarity conectat', async () => {
    renderApp({ route: '/brands/brand-proenzi/ux' })
    await open()
    // Fără sursă (decizia AG): secțiunea nu apare; pagina o numește, cu motivul în tooltip. Nicio valoare zero.
    expect(await missingWith(/Comportamentul pe site nu este încă colectat pentru acest brand/)).toHaveTextContent('Comportament pe dispozitiv')
    expect(screen.queryByRole('heading', { level: 2, name: 'Comportament pe dispozitiv' })).toBeNull()
  })

  it('Minimartieni: Clarity sănătos, fără banner', async () => {
    renderApp({ route: '/brands/brand-minimartieni/ux' })
    await open()
    await within(section('Comportament pe dispozitiv')).findByRole('table')
    expect(within(section('Comportament pe dispozitiv')).queryByRole('alert')).toBeNull()
  })

  it('tooltipul fiecărui indicator arată definiția din registru', async () => {
    renderApp({ route: ROUTE })
    await open()
    const th = within(await within(section('Comportament pe dispozitiv')).findByRole('table')).getAllByRole('rowheader')[0]!
    await userEvent.click(within(th).getByRole('button', { name: 'Ce înseamnă indicatorul' }))
    const tip = within(th).getByRole('tooltip')
    expect(tip).toHaveTextContent('Vizite în care cineva a apăsat de mai multe ori, nervos, în același loc.')
    expect(tip).toHaveTextContent('Sesiunile cu clickuri repetate (rage clicks); suma zilelor.')
    expect(tip).not.toHaveTextContent(/Clarity/)
  })
})
