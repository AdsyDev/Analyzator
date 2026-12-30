import { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { isDiseaseBrand, type MetricItem, type QueryContext } from '../../contracts'
import { FilterBar } from '../../components/FilterBar'
import { BrandMark } from '../../components/ui/BrandMark'
import { SortableTable, type Column } from '../../components/ui/SortableTable'
import { useProviders } from '../../data/DataProvidersContext'
import { useDefinitions } from '../../data/hooks'
import { csvFileName } from '../../lib/csv'
import { useMetricView } from '../../components/Audience'
import { brandPath } from '../../lib/navigation'
import { sharedSearch } from '../../lib/period'
import { useLayout } from '../../routing/AppLayout'
import { useQueryContext } from '../../routing/useQueryContext'
import { KPI_SLOTS } from '../overview/slots'
import { MentionRateBars, OpenActions, PortfolioCards, TrendCell, trendLabel, trendOrder, type PortfolioRow, type StatusState } from './Blocks'

/** Indicatorii din portofoliu: aceiași ca pe cardurile din Overview, ca cifra de aici să fie cea de acolo. */
const KEYS: readonly string[] = KPI_SLOTS.map((s) => s.key)

type Row = PortfolioRow

/** Indicatorii și starea sosesc separat; fiecare completează rândul când ajunge. */
type Loaded = { items?: MetricItem[] | null; error?: string | null; status?: StatusState }

/**
 * Portofoliu (Etapa 3, K-3): toate brandurile la care utilizatorul are acces, pe aceeași perioadă, cu indicatorii
 * din Overview. Fiecare brand e citit separat, cu drepturile utilizatorului (RLS); un brand căzut nu le ascunde pe celelalte.
 * Tabelul apare imediat, cu brandurile; cifrele fiecărui brand se completează când sosesc, fără să aștepte brandul cel mai lent.
 * Starea brandului și acțiunile lui deschise vin tot pe brand (`brand_portfolio_status`, decizia AT): pagina nu citește
 * niciodată mai multe branduri printr-o singură cerere.
 */
export function PortfolioPage() {
  // Spațiile Disease intelligence nu au indicatorii din portofoliu (decizia CJ).
  const brands = useLayout().brands.filter((b) => !isDiseaseBrand(b))
  const viewOf = useMetricView()
  const providers = useProviders()
  const [params] = useSearchParams()
  // Perioada și comparația vin din URL, ca în modulele de brand; brandul din context e doar purtătorul lor.
  const { ctx, change, reset } = useQueryContext(brands[0]?.id ?? null, [])
  const { byKey } = useDefinitions(KEYS)
  const periodKey = ctx ? [ctx.period.preset, ctx.period.from, ctx.period.to, ctx.comparison].join('|') : ''
  const brandKey = brands.map((b) => b.id).join(',')
  const requestKey = `${brandKey}#${periodKey}`

  // Rezultatele sunt legate de cererea care le-a produs: la schimbarea perioadei, cifrele vechi nu apar nici un cadru.
  const [loaded, setLoaded] = useState<{ key: string; byBrand: Record<string, Loaded> }>({ key: '', byBrand: {} })
  useEffect(() => {
    if (!ctx) return
    let alive = true
    const put = (id: string, v: Loaded) => {
      if (!alive) return
      setLoaded((prev) => {
        const byBrand = prev.key === requestKey ? prev.byBrand : {}
        return { key: requestKey, byBrand: { ...byBrand, [id]: { ...byBrand[id], ...v } } }
      })
    }
    for (const brand of brands) {
      providers.metrics.metrics({ ...ctx, brandId: brand.id, filters: {} } satisfies QueryContext, KEYS).then(
        (bundle) => put(brand.id, { items: bundle.items, error: null }),
        (e: unknown) => put(brand.id, { items: null, error: e instanceof Error ? e.message : 'Indicatorii nu au putut fi citiți.' }),
      )
      providers.brands.portfolioStatus({ ...ctx, brandId: brand.id, filters: {} } satisfies QueryContext, KEYS).then(
        (status) => put(brand.id, { status }),
        () => put(brand.id, { status: { kind: 'error', message: 'Starea brandului nu a putut fi citită.' } }),
      )
    }
    return () => {
      alive = false
    }
  }, [providers, requestKey])

  if (brands.length === 0) return <Navigate to="/" replace />
  if (!ctx) return null
  const byBrand = loaded.key === requestKey ? loaded.byBrand : {}
  const rows: Row[] = brands.map((brand) => ({ brand, items: byBrand[brand.id]?.items, error: byBrand[brand.id]?.error ?? null, status: byBrand[brand.id]?.status }))
  const busy = rows.some((r) => r.items === undefined || r.status === undefined)
  const rateLabel = byKey.get('ai_mention_rate')?.label ?? KPI_SLOTS.find((s) => s.key === 'ai_mention_rate')?.label ?? 'AI Mention Rate'
  const search = sharedSearch(params)
  const item = (r: Row, key: string) => r.items?.find((i) => i.metric_key === key) ?? null

  const columns: Column<Row>[] = [
    {
      key: 'brand',
      header: 'Brand',
      cardTitle: true,
      sortValue: (r) => r.brand.name,
      render: (r) => (
        <div className="flex items-center gap-3">
          <BrandMark name={r.brand.name} domain={r.brand.domain} decorative />
          <div className="flex min-w-0 flex-col">
            <Link to={{ pathname: brandPath(r.brand.id, 'overview'), search }} className="font-semibold text-accent-text hover:underline">
              {r.brand.name}
            </Link>
            {r.error && <span role="alert" className="text-[12px] text-neg-text">{r.error}</span>}
          </div>
        </div>
      ),
    },
    { key: 'client', header: 'Client', sortValue: (r) => r.brand.tenant_name, exportValue: (r) => r.brand.tenant_name, render: (r) => r.brand.tenant_name ?? <span className="text-text-3">Necunoscut</span> },
    ...KPI_SLOTS.map<Column<Row>>((slot) => ({
      key: slot.key,
      header: byKey.get(slot.key)?.label ?? slot.label,
      align: 'right',
      sortValue: (r) => item(r, slot.key)?.value ?? null,
      render: (r) => {
        if (r.items === undefined) return <span aria-hidden="true" className="inline-block h-4 w-14 animate-pulse rounded bg-skeleton align-middle" />
        const m = item(r, slot.key)
        const v = m ? viewOf(m) : null
        if (!v?.hasValue) return <span className="text-text-3" title={v?.emptyReason ?? undefined}>{v?.emptyTitle ?? 'Fără date'}</span>
        return (
          <span className="inline-flex flex-col items-end">
            <span className="font-semibold">{v.valueText}</span>
            <span className="text-[12px] text-text-2">{v.deltaText ?? 'fără comparație'}</span>
          </span>
        )
      },
    })),
    { key: 'trend', header: 'Stare', sortValue: (r) => trendOrder(r.status), exportValue: (r) => trendLabel(r.status), render: (r) => <TrendCell state={r.status} /> },
  ]

  return (
    <div className="flex flex-col gap-5">
      <FilterBar value={ctx} onChange={change} onReset={reset} filterDefs={[]} />
      {rows.length > 0 && <PortfolioCards rows={rows} />}
      <div aria-busy={busy || undefined}>
        <SortableTable
          caption="Portofoliu: indicatorii brandurilor"
          columns={columns}
          rows={rows}
          rowKey={(r) => r.brand.id}
          pageSize={25}
          emptyText="Nu ai acces la niciun spațiu de brand."
          exportFileName={csvFileName('portofoliu', ctx.period.from, ctx.period.to)}
        />
      </div>
      {busy && <span role="status" className="sr-only">Se încarcă indicatorii brandurilor</span>}
      {rows.length > 0 && (
        <div className="az-grid az-pair">
          <MentionRateBars rows={rows} label={rateLabel} search={search} className="az-s5" />
          <OpenActions rows={rows} search={search} className="az-s7" />
        </div>
      )}
      <p className="text-[12.5px] leading-snug text-text-2">Indicatorii sunt cei de pe cardurile din Imagine de ansamblu, pe perioada aleasă. Starea compară aceiași indicatori cu perioada de comparație: cel puțin doi în scădere înseamnă „De urmărit”, cel puțin trei în creștere înseamnă „În creștere”. Deschide un brand ca să vezi detaliile și dovezile din spatele fiecărei cifre.</p>
    </div>
  )
}
