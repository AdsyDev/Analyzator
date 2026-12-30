import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { failed } from '../../contracts'
import { addDays, todayBucharest } from '../../lib/period'
import { pageReady, renderApp } from '../../test/renderApp'
import { annotationPlaces } from './Annotations'

const URINAL = '/brands/brand-urinal/insights'
const section = () => screen.getByRole('heading', { level: 2, name: 'Adnotări pe grafice' }).closest('section')!
const table = () => within(section()).findByRole('table', { name: 'Adnotări pe grafice' })
const rowOf = async (label: string) => (await within(await table()).findByText(label)).closest('tr')!
const form = () => within(within(section()).getByRole('form', { name: 'Adnotare nouă' }))

describe('Adnotări pe grafice (decizia BB)', () => {
  it('lista: data, evenimentul, pe ce grafice apare și autorul; schimbările de set apar automat', async () => {
    renderApp({ route: URINAL })
    await pageReady('Ce am aflat și ce e de făcut')
    expect((await within(await table()).findAllByRole('columnheader')).map((h) => h.textContent?.replace('↕', '').trim())).toEqual(['Data', 'Eveniment', 'Apare pe', 'Autor', 'Șterge'])
    const all = await rowOf('Start campanie')
    expect(all).toHaveTextContent('Toate graficele de evoluție')
    expect(all).toHaveTextContent('Andrei Vasile')
    expect(await rowOf('Pagină nouă de produs')).toHaveTextContent('Căutări și SEO, Trafic și conversii')
    const set = await rowOf('Set de competitori v3')
    expect(set).toHaveTextContent('Imagine de ansamblu, Competiție')
    expect(set).toHaveTextContent('Automat')
    expect(within(set).queryByRole('button')).toBeNull() // nu e un rând care se poate șterge
    expect(section()).toHaveTextContent('Schimbările setului de competitori apar automat')
  })

  it('numele paginilor sunt cele din meniu', () => {
    expect(annotationPlaces([])).toBe('Toate graficele de evoluție')
    expect(annotationPlaces(['ai', 'ux'])).toBe('Vizibilitate în AI, Experiența pe site')
  })

  it('adaugă o adnotare pe toate graficele: data e ziua de azi din România, eticheta are cel mult 30 de caractere', async () => {
    const { providers } = renderApp({ route: URINAL })
    await pageReady('Ce am aflat și ce e de făcut')
    await table()
    expect(form().getByLabelText('Data evenimentului')).toHaveValue(todayBucharest())
    const label = form().getByLabelText('Eveniment')
    expect(label).toHaveAttribute('maxlength', '30')
    await userEvent.type(label, 'Spot TV')
    expect(section()).toHaveTextContent('7 din 30 caractere')
    await userEvent.click(form().getByRole('button', { name: 'Adaugă adnotarea' }))
    const row = await rowOf('Spot TV')
    expect(row).toHaveTextContent('Toate graficele de evoluție')
    await waitFor(() => expect(form().getByLabelText('Eveniment')).toHaveValue(''))
    const list = await providers.insights.annotations('brand-urinal')
    expect(list.kind === 'ready' && list.data.annotations.find((a) => a.label === 'Spot TV')).toMatchObject({ kind: 'note', date: todayBucharest(), modules: [] })
  })

  it('adaugă o adnotare doar pe paginile alese; fără nicio pagină aleasă nu pleacă nimic', async () => {
    let sent = 0
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, insights: { ...b.insights, addAnnotation: (brand, a) => { sent++; return b.insights.addAnnotation(brand, a) } } }) })
    await pageReady('Ce am aflat și ce e de făcut')
    await table()
    await userEvent.type(form().getByLabelText('Eveniment'), 'Articol în presă')
    await userEvent.click(form().getByRole('checkbox', { name: 'Toate graficele de evoluție' }))
    await userEvent.click(form().getByRole('button', { name: 'Adaugă adnotarea' }))
    expect(form().getByRole('alert')).toHaveTextContent('Alege cel puțin o pagină')
    expect(sent).toBe(0)
    await userEvent.click(form().getByRole('checkbox', { name: 'Social listening' }))
    await userEvent.click(form().getByRole('checkbox', { name: 'Vizibilitate în AI' }))
    await userEvent.click(form().getByRole('button', { name: 'Adaugă adnotarea' }))
    expect(await rowOf('Articol în presă')).toHaveTextContent('Vizibilitate în AI, Social listening') // în ordinea meniului, nu a bifării
    expect(sent).toBe(1)
  })

  it('validări în pagină și refuzul serverului: mesajul apare, lista rămâne', async () => {
    renderApp({ route: URINAL })
    await pageReady('Ce am aflat și ce e de făcut')
    await table()
    await userEvent.click(form().getByRole('button', { name: 'Adaugă adnotarea' }))
    expect(form().getByRole('alert')).toHaveTextContent('Scrie o etichetă scurtă pentru eveniment.')
    await userEvent.clear(form().getByLabelText('Data evenimentului'))
    await userEvent.type(form().getByLabelText('Eveniment'), 'Ceva')
    await userEvent.click(form().getByRole('button', { name: 'Adaugă adnotarea' }))
    expect(form().getByRole('alert')).toHaveTextContent('Alege ziua evenimentului.')
    // Aceeași etichetă în aceeași zi, cu alte majuscule: o refuză serverul.
    await rowOf('Start campanie')
    await userEvent.type(form().getByLabelText('Data evenimentului'), addDays(todayBucharest(), -19)) // ziua adnotării din fixtures
    await userEvent.clear(form().getByLabelText('Eveniment'))
    await userEvent.type(form().getByLabelText('Eveniment'), 'start CAMPANIE')
    await userEvent.click(form().getByRole('button', { name: 'Adaugă adnotarea' }))
    expect(await within(section()).findByText('Există deja o adnotare cu această etichetă în aceeași zi.')).toBeInTheDocument()
    expect(within(await table()).getAllByText(/start campanie/i)).toHaveLength(1)
    expect(form().getByLabelText('Eveniment')).toHaveValue('start CAMPANIE') // textul nu se pierde la eșec
  })

  it('șterge o adnotare scrisă; eșecul ștergerii rămâne vizibil', async () => {
    let fail = true
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, insights: { ...b.insights, removeAnnotation: async (brand, id) => (fail ? failed('Adnotarea nu a putut fi ștearsă. Reîncearcă.') : b.insights.removeAnnotation(brand, id)) } }) })
    await pageReady('Ce am aflat și ce e de făcut')
    const remove = async () => within(await rowOf('Start campanie')).getByRole('button', { name: /^Șterge adnotarea „Start campanie” din / })
    await userEvent.click(await remove())
    expect(await within(section()).findByRole('alert')).toHaveTextContent('Adnotarea nu a putut fi ștearsă. Reîncearcă.')
    expect(await rowOf('Start campanie')).toBeInTheDocument()
    fail = false
    await userEvent.click(await remove())
    await waitFor(async () => expect(within(await table()).queryByText('Start campanie')).toBeNull())
    expect(within(section()).queryByRole('alert')).toBeNull()
    expect(await rowOf('Pagină nouă de produs')).toBeInTheDocument()
  })

  it('clientul vede lista, fără formular și fără ștergere', async () => {
    renderApp({ route: URINAL, role: 'client_viewer' })
    await pageReady('Ce am aflat și ce e de făcut')
    expect(await rowOf('Start campanie')).toBeInTheDocument()
    expect(within(section()).queryByRole('form')).toBeNull()
    expect(within(section()).queryByRole('button', { name: /^Șterge/ })).toBeNull()
    expect(within(await table()).queryByRole('columnheader', { name: 'Șterge' })).toBeNull()
    expect(section()).toHaveTextContent('Evenimentele notate de echipa Analyzator')
  })

  it('chiar apelat direct, providerul refuză clientului scrierea și ștergerea', async () => {
    const { providers } = renderApp({ route: URINAL, role: 'client_viewer' })
    await pageReady('Ce am aflat și ce e de făcut')
    const brand = { id: 'brand-urinal', tenant_id: 't' }
    expect((await providers.insights.addAnnotation(brand, { date: '2026-11-01', label: 'x', modules: [] })).kind).toBe('error')
    expect((await providers.insights.removeAnnotation(brand, 'ann-u-1')).kind).toBe('error')
    const list = await providers.insights.annotations('brand-urinal')
    expect(list.kind === 'ready' && list.data.annotations.some((a) => a.id === 'ann-u-1')).toBe(true)
  })

  it('brand fără adnotări: tabelul o spune, formularul rămâne', async () => {
    renderApp({ route: '/brands/brand-proenzi/insights' })
    await pageReady('Ce am aflat și ce e de făcut')
    expect(await within(section()).findByText('Nicio adnotare încă. Notează mai jos primul eveniment.')).toBeInTheDocument()
    expect(form().getByRole('button', { name: 'Adaugă adnotarea' })).toBeInTheDocument()
  })

  it('eroarea la citire rămâne eroare, cu „Reîncearcă”', async () => {
    let calls = 0
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, insights: { ...b.insights, annotations: async (id) => (++calls === 1 ? failed('Adnotările nu au putut fi citite.') : b.insights.annotations(id)) } }) })
    await pageReady('Ce am aflat și ce e de făcut')
    expect(await within(section()).findByText('Adnotările nu au putut fi citite.')).toBeInTheDocument()
    expect(within(section()).queryByRole('form')).toBeNull()
    await userEvent.click(within(section()).getByRole('button', { name: 'Reîncearcă' }))
    expect(await rowOf('Start campanie')).toBeInTheDocument()
  })
})
