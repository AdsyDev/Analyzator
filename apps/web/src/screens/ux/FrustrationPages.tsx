import type { ProviderResult, UxPageRow, UxPages } from '../../contracts'
import { SortableTable, type Column } from '../../components/ui/SortableTable'
import type { AsyncState } from '../../data/useAsync'
import { formatDate, formatInteger, formatMetricValue } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { useExportName } from '../shared/useExportName'

const none = <span className="text-text-3">Fără date</span>
const pct = (v: number | null) => formatMetricValue(v, 'percent') ?? none

/** Adresa fără protocol și domeniu, cât încape într-o coloană; adresa întreagă rămâne în `title` și în export. */
function pathOf(url: string): string {
  const m = /^https?:\/\/[^/]+(\/.*)?$/.exec(url)
  return m ? (m[1] ?? '/') : url
}

const columns: Column<UxPageRow>[] = [
  { key: 'url', header: 'Pagină', sortValue: (p) => p.url, exportValue: (p) => p.url, render: (p) => <span title={p.url} className="font-mono text-[12px] text-text [overflow-wrap:anywhere]">{pathOf(p.url)}</span> },
  { key: 'sessions', header: 'Sesiuni', align: 'right', sortValue: (p) => p.sessions, render: (p) => formatInteger(p.sessions) },
  { key: 'dead', header: 'Clickuri fără efect', align: 'right', sortValue: (p) => p.dead_click_pct, render: (p) => pct(p.dead_click_pct) },
  { key: 'rage', header: 'Clickuri repetate', align: 'right', sortValue: (p) => p.rage_click_pct, render: (p) => pct(p.rage_click_pct) },
  { key: 'scroll', header: 'Derulare medie', align: 'right', sortValue: (p) => p.scroll_depth, render: (p) => pct(p.scroll_depth) },
]

/**
 * „Pagini cu cele mai multe semne de frustrare” (decizia AP). Pragul de sesiuni, ordinea și ponderile vin de la server.
 * Coloana „De verificat” din machetă e un text scris de agenție: apare când are unde să fie salvat (etapa 5 din plan).
 */
export function FrustrationPages({ state, onRetry }: { state: AsyncState<ProviderResult<UxPages>>; onRetry: () => void }) {
  const exportName = useExportName('pagini-semne-de-frustrare')
  return (
    <Section id="ux-pages" title="Pagini cu cele mai multe semne de frustrare" description="Unde merită să se uite echipa de site prima dată.">
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă paginile cu semne de frustrare" skeletonClass="h-48">
        {(d) => (
          <>
            <SortableTable
              caption="Pagini cu cele mai multe semne de frustrare"
              exportFileName={exportName}
              columns={columns}
              rows={d.pages}
              rowKey={(p) => p.url}
              pageSize={10}
              emptyText={
                d.total_pages === 0
                  ? 'Nicio pagină cu sesiuni măsurate în perioada aleasă.'
                  : `Nicio pagină nu a avut cel puțin ${formatInteger(d.min_sessions)} de sesiuni în perioada aleasă (${formatInteger(d.total_pages)} ${d.total_pages === 1 ? 'pagină măsurată' : 'pagini măsurate'}).`
              }
            />
            {d.pages.length > 0 && (
              <p className="text-[12.5px] leading-snug text-text-2">
                Doar paginile cu cel puțin {formatInteger(d.min_sessions)} de sesiuni: {formatInteger(d.eligible_pages)} din {formatInteger(d.total_pages)} măsurate
                {d.eligible_pages > d.pages.length ? `, primele ${formatInteger(d.pages.length)} în listă` : ''}. Procentele arată din 100 de sesiuni ale paginii câte au avut semnul respectiv.
                {d.data_as_of && (
                  <>
                    {' '}
                    Date până la <span className="font-mono text-[11.5px] text-text">{formatDate(d.data_as_of)}</span>.
                  </>
                )}
              </p>
            )}
          </>
        )}
      </Resolved>
    </Section>
  )
}
