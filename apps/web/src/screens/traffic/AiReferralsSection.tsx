import type { AiReferralSource, AiReferrals, ProviderResult } from '../../contracts'
import { SortableTable, type Column } from '../../components/ui/SortableTable'
import type { AsyncState } from '../../data/useAsync'
import { formatDate, formatInteger, formatMetricValue } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { useExportName } from '../shared/useExportName'

const num = (v: number | null) => (v === null ? <span className="text-text-3">Fără date</span> : formatInteger(v))

const RATE_KEY = 'rate'
const columns: Column<AiReferralSource>[] = [
  { key: 'domain', header: 'Sursă', sortValue: (s) => s.domain, render: (s) => <span className="font-mono text-[12.5px]">{s.domain}</span> },
  { key: 'sessions', header: 'Sesiuni', align: 'right', sortValue: (s) => s.sessions, render: (s) => num(s.sessions) },
  { key: 'key_events', header: 'Evenimente cheie', align: 'right', sortValue: (s) => s.key_events, render: (s) => num(s.key_events) },
  { key: RATE_KEY, header: 'Rată', align: 'right', sortValue: (s) => s.conversion_rate, render: (s) => formatMetricValue(s.conversion_rate, 'percent') ?? <span className="text-text-3">Fără date</span> },
]

export function AiReferralsSection({ state, onRetry }: { state: AsyncState<ProviderResult<AiReferrals>>; onRetry: () => void }) {
  const exportName = useExportName('ai referrals')
  return (
    <Section id="ai-referrals" title="Vizite din asistenții AI" description="Sesiunile venite din linkurile asistenților AI, identificate după domenii și reguli UTM cunoscute.">
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă vizitele din asistenții AI" skeletonClass="h-40">
        {(d) => (
          <div className="flex flex-col gap-2">
            {/* Rata apare doar când serverul o trimite: fără definiție în registru, coloana nu se arată goală. */}
            <SortableTable caption="Vizite din asistenții AI" exportFileName={exportName} columns={d.sources.some((s) => s.conversion_rate !== null) ? columns : columns.filter((c) => c.key !== RATE_KEY)} rows={d.sources} rowKey={(s) => s.domain} pageSize={10} emptyText="Nicio vizită identificată din surse AI în perioada aleasă." />
            <p className="text-[12px] leading-snug text-text-2">
              Reguli de clasificare <strong className="font-semibold text-text">{d.rules_version}</strong>, în vigoare din <span className="font-mono text-[11.5px]">{formatDate(d.rules_effective_from)}</span>. Traficul fără referrer poate ajunge în Direct, iar cel din Google AI Overviews vine ca Google organic: arătăm doar partea identificabilă.
            </p>
          </div>
        )}
      </Resolved>
    </Section>
  )
}
