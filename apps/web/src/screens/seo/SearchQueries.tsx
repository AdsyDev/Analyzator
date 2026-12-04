import type { ProviderResult, SearchQueries as Queries, SearchQueryRow } from '../../contracts'
import { StatusChip } from '../../components/ui/Chip'
import { SortableTable, type Column } from '../../components/ui/SortableTable'
import type { AsyncState } from '../../data/useAsync'
import { formatInteger, formatMetricValue } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { useExportName } from '../shared/useExportName'

const none = <span className="text-text-3">Fără date</span>
const int = (v: number | null) => (v === null ? none : formatInteger(v))

const TYPE = (q: SearchQueryRow) => (q.is_brand === null ? null : q.is_brand ? 'Brand' : 'Generic')
const query: Column<SearchQueryRow> = { key: 'query', header: 'Interogare', sortValue: (q) => q.query, render: (q) => <span className="font-medium text-text">{q.query}</span> }
/** „Tip”: doar când brandul are termeni de brand. Clasificarea e a serverului; o interogare neclasificată rămâne „Fără date”. */
const type: Column<SearchQueryRow> = {
  key: 'type',
  header: 'Tip',
  sortValue: TYPE,
  exportValue: (q) => TYPE(q) ?? '',
  render: (q) => (q.is_brand === null ? none : <StatusChip tone={q.is_brand ? 'accent' : 'neutral'}>{TYPE(q)}</StatusChip>),
}
const numbers: Column<SearchQueryRow>[] = [
  { key: 'clicks', header: 'Clickuri', align: 'right', sortValue: (q) => q.clicks, render: (q) => int(q.clicks) },
  { key: 'impressions', header: 'Afișări', align: 'right', sortValue: (q) => q.impressions, render: (q) => int(q.impressions) },
  { key: 'ctr', header: 'Rata de click', align: 'right', sortValue: (q) => q.ctr, render: (q) => formatMetricValue(q.ctr, 'percent') ?? none },
  { key: 'position', header: 'Poziție', align: 'right', sortValue: (q) => q.position, render: (q) => formatMetricValue(q.position, 'position') ?? none },
]

/**
 * „Ce caută oamenii”: interogările din căutările Google, adunate pe perioadă de server. Coloana „Tip” (brand sau generic)
 * apare când brandul are termeni de brand configurați (decizia BA); până atunci nu se ghicește.
 */
export function SearchQueries({ state, onRetry }: { state: AsyncState<ProviderResult<Queries>>; onRetry: () => void }) {
  const exportName = useExportName('interogari')
  return (
    <Section id="queries" title="Ce caută oamenii" description="Interogările reale care au adus afișări și clickuri din Google.">
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă interogările" skeletonClass="h-48">
        {(d) => (
          <>
            <SortableTable caption="Ce caută oamenii" exportFileName={exportName} columns={d.terms_configured ? [query, type, ...numbers] : [query, ...numbers]} rows={d.rows} rowKey={(q) => q.query} pageSize={10} emptyText="Nicio interogare cu date în perioada aleasă." />
            {d.rows.length > 0 && (
              <p className="text-[12.5px] leading-snug text-text-2">
                {d.total_queries > d.rows.length ? `Primele ${formatInteger(d.rows.length)} interogări după clickuri, din ${formatInteger(d.total_queries)}. ` : ''}
                Google nu raportează interogările rare, așa că suma lor poate fi mai mică decât totalul de clickuri din carduri.
              </p>
            )}
          </>
        )}
      </Resolved>
    </Section>
  )
}
