/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DISEASE_SECTIONS, notConnected, parseDiseaseContent, ready, type Brand, type DataProviders, type DiseaseReport, type ProviderResult } from '../../contracts'
import { DISEASE_NAV } from '../../lib/navigation'
import { DISEASE_MODULES } from '../../routing/modules'
import { pageReady, renderApp, where } from '../../test/renderApp'
import { pairedHalves } from './DiseasePage'

// Raportul real, din fișierul pe care îl încarcă workerul: testul arată că fiecare bloc al lui se desenează.
const file = JSON.parse(readFileSync(resolve(process.cwd(), '../../connectors/disease-reports/reports/lecigon-2026-09-01_2026-11-30.json'), 'utf8')) as { title: string; subtitle: string; content: unknown }
const report: DiseaseReport = { id: 'r1', period: { from: '2026-09-01', to: '2026-11-30' }, report_date: '2026-12-29', title: file.title, subtitle: file.subtitle, content: parseDiseaseContent(file.content) }
const lecigon: Brand = { id: 'brand-lecigon', tenant_id: 't', tenant_name: 'STADA România', is_demo: false, intelligence_type: 'disease', name: 'Lecigon', category: null, domain: null }

const statuses = vi.fn()
const withLecigon = (result: ProviderResult<DiseaseReport> = ready(report), only = false) => (base: DataProviders): DataProviders => ({
  ...base,
  brands: { ...base.brands, list: async () => {
    const r = await base.brands.list()
    return r.kind === 'ready' ? ready(only ? [lecigon] : [lecigon, ...r.data]) : r
  } },
  sources: { ...base.sources, statuses: (id) => { statuses(id); return base.sources.statuses(id) } },
  disease: { report: async () => result },
})
const titleOf = (s: (typeof DISEASE_SECTIONS)[number]) => DISEASE_MODULES[s].headline ?? DISEASE_MODULES[s].title
const plain = (t: string) => t.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')

describe('Disease intelligence (Lecigon)', () => {
  it('meniul are secțiunile raportului, fără modulele de brand și fără „Surse”', async () => {
    renderApp({ route: '/brands/brand-lecigon/overview', wrap: withLecigon() })
    await pageReady('Imaginea completă a bolii')
    const nav = screen.getByRole('navigation', { name: 'Module' })
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(DISEASE_NAV.map((i) => i.label))
    expect(DISEASE_NAV.map((i) => i.segment)).toEqual([...DISEASE_SECTIONS])
    expect(screen.getByText('Disease intelligence / Sinteză / Imagine de ansamblu')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/brand intelligence/i)
    expect(document.body.textContent).not.toContain('Nicio sursă nu a importat date')
    expect(screen.queryByRole('link', { name: 'Starea datelor' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Surse' })).toBeNull()
    expect(statuses).not.toHaveBeenCalledWith('brand-lecigon')
  })

  it.each(DISEASE_SECTIONS)('secțiunea „%s” desenează fiecare bloc al raportului, fără marcaje rămase în text', async (segment) => {
    renderApp({ role: 'client_viewer', route: `/brands/brand-lecigon/${segment}`, wrap: withLecigon() })
    await pageReady(titleOf(segment))
    const main = screen.getByRole('main')
    for (const b of report.content.sections[segment]!) expect(within(main).getByRole('heading', { level: 2, name: plain(b.title) })).toBeInTheDocument()
    expect(main.textContent).not.toMatch(/\*\*|\]\(/)
    for (const a of within(main).queryAllByRole('link')) {
      expect(a).toHaveAttribute('rel', 'noopener noreferrer')
      expect(a.getAttribute('href')).toMatch(/^https:\/\//)
    }
    cleanup()
  })

  it('„fără date” nu devine zero, iar zero rămâne zero', async () => {
    renderApp({ route: '/brands/brand-lecigon/searches', wrap: withLecigon() })
    await pageReady('Căutări în Google')
    const list = screen.getByRole('list', { name: 'Căutările despre terapii avansate au volum foarte mic' })
    expect(within(list).getAllByText('fără date')).toHaveLength(6)
    cleanup()
    renderApp({ route: '/brands/brand-lecigon/ai-answers', wrap: withLecigon() })
    await pageReady('Răspunsurile Google și AI')
    expect(within(screen.getByRole('list', { name: 'Cine ocupă prima pagină Google' })).getByText('Asociații de pacienți').parentElement).toHaveTextContent('Asociații de pacienți0')
  })

  it('paginile celuilalt tip duc la Imaginea de ansamblu; o adresă inexistentă rămâne „Pagina nu există”', async () => {
    renderApp({ route: '/brands/brand-lecigon/seo', wrap: withLecigon() })
    await waitFor(() => expect(where()).toBe('/brands/brand-lecigon/overview'))
    cleanup()
    renderApp({ route: '/brands/brand-urinal/journey', wrap: withLecigon() })
    await waitFor(() => expect(where()).toBe('/brands/brand-urinal/overview'))
    cleanup()
    renderApp({ route: '/brands/brand-lecigon/nimic', wrap: withLecigon() })
    expect(await screen.findByText('Pagina nu există')).toBeInTheDocument()
  })

  it('trecerea din selector la un spațiu de alt tip deschide Imaginea de ansamblu', async () => {
    renderApp({ route: '/brands/brand-lecigon/journey', wrap: withLecigon() })
    await pageReady('Traseul pacientului')
    await userEvent.click(screen.getByRole('button', { name: /Spațiu de brand/ }))
    await userEvent.click(await screen.findByRole('menuitemradio', { name: /Urinal/ }))
    await waitFor(() => expect(where()).toMatch(/^\/brands\/brand-urinal\/overview/))
  })

  it('Portofoliul rămâne al brandurilor cu indicatori', async () => {
    renderApp({ route: '/portfolio', wrap: withLecigon() })
    const table = await screen.findByRole('table', { name: 'Portofoliu: indicatorii brandurilor' })
    expect(within(table).queryByText('Lecigon')).toBeNull()
    cleanup()
    renderApp({ role: 'client_viewer', route: '/portfolio', wrap: withLecigon(ready(report), true) })
    await waitFor(() => expect(where()).toBe('/brands/brand-lecigon/overview'))
    expect(screen.queryByRole('link', { name: 'Portofoliu' })).toBeNull()
  })

  it('fără raport: mesajul paginii; eroarea rămâne eroare, cu „Reîncearcă”', async () => {
    renderApp({ route: '/brands/brand-lecigon/press', wrap: withLecigon(notConnected('Spațiul nu are încă niciun raport încărcat.')) })
    expect(await screen.findByText('„Ce s-a publicat”')).toHaveAttribute('title', 'Spațiul nu are încă niciun raport încărcat.')
    cleanup()
    renderApp({ route: '/brands/brand-lecigon/press', wrap: withLecigon({ kind: 'error', message: 'Citirea a eșuat.' }) })
    expect(await screen.findByRole('button', { name: 'Reîncearcă' })).toBeInTheDocument()
  })

  it('jumătățile de rând se pun doar în perechi', () => {
    const b = (half: boolean) => ({ kind: 'bars' as const, title: 'x', max: 1, items: [], half })
    expect(pairedHalves([b(false), b(true), b(true), b(true), b(false)])).toEqual([false, true, true, false, false])
  })
})
