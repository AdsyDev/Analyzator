import type { DiseaseBlock, DiseaseSection } from '../../contracts'
import { MissingData } from '../../components/MissingData'
import { useProviders } from '../../data/DataProvidersContext'
import { useAsync } from '../../data/useAsync'
import { formatDate, formatRange } from '../../lib/format'
import { useLayout } from '../../routing/AppLayout'
import { DISEASE_MODULES } from '../../routing/modules'
import { ProviderProblem } from '../../routing/pages'
import { DiseaseBlockView } from './Blocks'

const isHalf = (b: DiseaseBlock | undefined) => b?.kind === 'bars' && b.half === true

/** Care blocuri stau pe jumătate de rând: doar perechile vecine. Un bloc rămas singur ia tot rândul. */
export function pairedHalves(blocks: readonly DiseaseBlock[]): boolean[] {
  const out = blocks.map(() => false)
  for (let i = 0; i + 1 < blocks.length; i++) {
    if (!isHalf(blocks[i]) || !isHalf(blocks[i + 1])) continue
    out[i] = out[i + 1] = true
    i++
  }
  return out
}

/**
 * Paginile spațiilor Disease intelligence (decizia CJ): ultimul raport încărcat, câte o secțiune pe pagină. Conținutul vine
 * întreg din bază; aplicația știe doar cum se desenează fiecare tip de bloc.
 */
export function DiseasePage({ segment }: { segment: DiseaseSection }) {
  const { brand } = useLayout()
  const providers = useProviders()
  const brandId = brand?.id ?? ''
  const { state, reload } = useAsync(() => providers.disease.report(brandId), [providers, brandId])
  if (state.status === 'loading') return <div role="status" aria-label="Se încarcă raportul" className="h-64 rounded-xl bg-skeleton" />
  if (state.status === 'failed') return <ProviderProblem result={{ kind: 'error', message: state.message }} onRetry={reload} />
  const label = `„${DISEASE_MODULES[segment]!.title}”`
  if (state.value.kind === 'not_connected') return <MissingData label={label} reason={state.value.reason} />
  if (state.value.kind !== 'ready') return <ProviderProblem result={state.value} onRetry={reload} />

  const report = state.value.data
  const blocks = report.content.sections[segment]
  const halves = pairedHalves(blocks ?? [])
  return (
    <>
      <p className="flex flex-wrap gap-x-2 gap-y-1 text-[14px] text-text-2">
        <span className="font-medium text-text">{report.title}</span>
        {report.subtitle && <span>· {report.subtitle}</span>}
        <span>· {formatRange(report.period.from, report.period.to)}</span>
        <span>· raport din {formatDate(report.report_date)}</span>
      </p>
      {blocks ? (
        <div className="az-grid">
          {blocks.map((b, i) => <DiseaseBlockView key={`${segment}-${i}`} block={b} half={halves[i]} hero={i === 0} />)}
        </div>
      ) : (
        <MissingData label={label} reason="Raportul încărcat nu are această secțiune." />
      )}
    </>
  )
}
