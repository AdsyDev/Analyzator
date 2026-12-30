import { render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AudienceProvider } from '../components/Audience'
import { ComparisonTable } from '../components/ComparisonTable'
import { CoverageBadge } from '../components/CoverageBadge'
import { KpiCard } from '../components/KpiCard'
import { MissingDataProvider } from '../components/MissingData'
import type { DataProviders, MetricItem, Role } from '../contracts'
import { brandNavFor } from '../lib/navigation'
import { metric, warning } from './factories'
import { renderApp } from './renderApp'

/**
 * Decizia AV (cererea proprietarului produsului din 3 dec. 2026): clientul nu vede mesajele despre date întârziate.
 * „Ultimele date sunt din 24 nov. 2026; colectarea nu s-a actualizat la timp” e o problemă a echipei, nu a clientului.
 * Agenția le vede în continuare, iar valorile rămân aceleași pentru toți.
 */
const STALE_TEXT = /nu s-a actualizat la timp|Datele sunt întârziate|Învechit|Colectarea are probleme|ultimele date importate|nu au mai fost actualizate/i

/** Tot ce ajunge la cititor: textul, tooltipurile (`title`) și etichetele ARIA. */
const shown = () =>
  [
    document.body.textContent ?? '',
    ...[...document.querySelectorAll('[title]')].map((e) => e.getAttribute('title') ?? ''),
    ...[...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label') ?? ''),
  ].join('\n')

/** Fiecare metrică devine întârziată: jumătate cu valoare, jumătate fără; sursele sunt și ele întârziate. */
function allStale(base: DataProviders): DataProviders {
  const late = (m: MetricItem, i: number): MetricItem =>
    m.status === 'not_connected'
      ? m
      : { ...m, status: 'stale', data_as_of: '2026-11-24', warnings: [...m.warnings, warning('stale')], ...(i % 2 === 1 ? { value: null, absolute_change: null, relative_change: null } : {}) }
  return {
    ...base,
    metrics: { ...base.metrics, metrics: async (ctx, keys) => base.metrics.metrics(ctx, keys).then((b) => ({ ...b, items: b.items.map(late) })) },
    sources: {
      ...base.sources,
      statuses: async (brandId) =>
        base.sources.statuses(brandId).then((r) => (r.kind === 'ready' ? { ...r, data: r.data.map((s) => (s.state === 'not_connected' ? s : { ...s, state: 'stale' as const, data_as_of: '2026-11-24' })) } : r)),
    },
  }
}

const ready = async () => {
  await screen.findByRole('heading', { level: 1 })
  await waitFor(() => expect(screen.queryAllByRole('status', { name: /Se încarcă/ })).toHaveLength(0), { timeout: 4000 })
}

describe('clientul nu vede mesajele despre date întârziate (decizia AV)', () => {
  const segments = brandNavFor('client_viewer').map((i) => i.segment)

  it.each(segments)('clientul, pagina „%s”, cu toate metricile și sursele întârziate: niciun mesaj de întârziere', async (segment) => {
    renderApp({ role: 'client_viewer', route: `/brands/brand-urinal/${segment}`, wrap: allStale })
    await ready()
    expect(shown()).not.toMatch(STALE_TEXT)
  })

  it.each<[Role, string]>([
    ['strategist', 'overview'],
    ['agency_admin', 'ux'],
    ['account', 'reports'],
  ])('agenția (%s), pagina „%s”, cu aceleași date: mesajele de întârziere rămân', async (role, segment) => {
    renderApp({ role, route: `/brands/brand-urinal/${segment}`, wrap: allStale })
    await ready()
    expect(shown()).toMatch(STALE_TEXT)
  })

  it('clientul vede aceeași valoare și aceeași dată ca agenția; dispare doar comentariul', () => {
    const late = metric({ status: 'stale', data_as_of: '2026-11-24', warnings: [warning('stale')] })
    const card = (agency: boolean) =>
      render(
        <AudienceProvider agency={agency}>
          <MissingDataProvider>
            <KpiCard label="Sesiuni" definition="Sesiuni în perioadă." metric={late} onOpen={() => {}} />
          </MissingDataProvider>
        </AudienceProvider>,
      )

    const agency = card(true)
    expect(agency.getByText('Ultimele date sunt din 24 nov. 2026; colectarea nu s-a actualizat la timp.')).toBeInTheDocument()
    expect(agency.getByText('Învechit')).toBeInTheDocument()
    agency.unmount()

    const client = card(false)
    expect(client.getByText('1.240')).toBeInTheDocument()
    expect(client.getByText(/Date până la/)).toHaveTextContent('24 nov. 2026')
    expect(shown()).not.toMatch(STALE_TEXT)
    // Nici „Complet”: ar fi o afirmație falsă despre o metrică întârziată.
    expect(client.queryByText('Complet')).toBeNull()
  })

  it('o metrică întârziată fără valoare apare clientului ca lipsă de date, fără cauză', () => {
    render(
      <AudienceProvider agency={false}>
        <MissingDataProvider>
          <KpiCard label="Sesiuni" definition="Sesiuni în perioadă." metric={metric({ status: 'stale', value: null, absolute_change: null, relative_change: null, data_as_of: '2026-11-24' })} onOpen={() => {}} />
        </MissingDataProvider>
      </AudienceProvider>,
    )
    expect(screen.getByText('Fără date pentru interval')).toBeInTheDocument()
    expect(screen.getByText('Indisponibil')).toBeInTheDocument()
    expect(screen.queryByText('0')).toBeNull()
    expect(shown()).not.toMatch(STALE_TEXT)
  })

  it('eticheta „Învechit” nu se desenează pentru client; celelalte stări rămân', () => {
    const { container } = render(
      <AudienceProvider agency={false}>
        <CoverageBadge state="stale" />
        <CoverageBadge state="partial" pct={80} />
      </AudienceProvider>,
    )
    expect(within(container).queryByText('Învechit')).toBeNull()
    expect(within(container).getByText('Parțial')).toBeInTheDocument()
  })

  it('tabelul de comparație: o celulă întârziată fără valoare rămâne „Fără date”, fără motiv, pentru client', () => {
    const cell = metric({ status: 'stale', value: null, absolute_change: null, relative_change: null, data_as_of: '2026-11-24' })
    const table = (agency: boolean) =>
      render(
        <AudienceProvider agency={agency}>
          <ComparisonTable caption="Comparație" columns={[{ key: 'own', short: 'Brand', full: 'Brand', kind: 'brand' }]} groups={[{ name: 'Grup', rows: [{ key: 'r', label: 'Sesiuni', cells: { own: cell } }] }]} setVersion={1} effectiveFrom="2026-11-01" dataAsOf="2026-11-24" />
        </AudienceProvider>,
      )
    const agency = table(true)
    expect(shown()).toMatch(STALE_TEXT)
    agency.unmount()
    table(false)
    expect(screen.getAllByText(/Fără date/).length).toBeGreaterThan(0)
    expect(shown()).not.toMatch(STALE_TEXT)
  })
})
