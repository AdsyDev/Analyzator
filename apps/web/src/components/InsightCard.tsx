import type { ReactNode } from 'react'
import type { ClientResponse, EvidenceQuery, Insight, InsightRecommendation, InsightStatus } from '../contracts'
import { formatDate, formatRange } from '../lib/format'
import { Avatar } from './ui/Avatar'
import { StatusChip, type ChipTone } from './ui/Chip'

export const INSIGHT_STATUS_LABELS: Record<InsightStatus, { label: string; tone: ChipTone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  in_review: { label: 'În review', tone: 'warn' },
  published: { label: 'Publicat', tone: 'pos' },
  superseded: { label: 'Înlocuit', tone: 'lav' },
}

interface InsightCardProps {
  insight: Insight
  /** Vederea agenției: arată badge-ul de status. Clientul nu-l vede. */
  agencyView?: boolean
  onOpenEvidence?: (evidenceQuery: EvidenceQuery) => void
  /** Butoanele clientului pe o recomandare („Acceptă”, „Solicită ajustare”); lipsesc acolo unde cardul e doar de citit. */
  recommendationActions?: (recommendation: InsightRecommendation) => ReactNode
}

export const CLIENT_RESPONSE_LABELS: Record<ClientResponse['response'], { label: string; tone: ChipTone }> = {
  accepted: { label: 'Acceptată de client', tone: 'pos' },
  adjustment_requested: { label: 'Ajustare cerută de client', tone: 'warn' },
}

/** Răspunsul în vigoare al clientului la o recomandare. Fără răspuns nu se afișează nimic: lipsa nu e acceptare. */
function ClientResponseNote({ response }: { response: ClientResponse }) {
  const s = CLIENT_RESPONSE_LABELS[response.response]
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-text-2">
      <StatusChip tone={s.tone}>{s.label}</StatusChip>
      <span>
        {response.own ? 'de tine' : response.by}, <span className="font-mono text-[12px]">{formatDate(response.at.slice(0, 10))}</span>
      </span>
      {response.comment && <span className="basis-full text-text">„{response.comment}”</span>}
    </span>
  )
}

/**
 * Clientul vede doar analize publicate. Filtrarea reală e în server (RLS); aici componenta refuză
 * să randeze o analiză nepublicată în vederea clientului, ca a doua barieră.
 */
export function InsightCard({ insight, agencyView = false, onOpenEvidence, recommendationActions }: InsightCardProps) {
  if (!agencyView && insight.status !== 'published') return null
  const status = INSIGHT_STATUS_LABELS[insight.status]

  return (
    <article aria-label={insight.title} data-status={insight.status} className="flex flex-col gap-4 rounded-xl border border-border bg-surface px-4 py-5 sm:px-[26px] sm:py-6">
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="eyebrow mb-2.5 text-lav-text">Analiza perioadei</p>
          <h3 className="max-w-[34ch] text-[22px] font-normal leading-[1.25] sm:text-[28px]">{insight.title}</h3>
        </div>
        {insight.origin === 'adsy_ai' && <StatusChip tone="lav">Generată de AdSy AI</StatusChip>}
        {agencyView && <StatusChip tone={status.tone}>{status.label}</StatusChip>}
      </header>
      {insight.origin === 'adsy_ai' && (
        <p className="rounded-lg bg-lav-soft px-3 py-2 text-[12.5px] leading-snug text-text">
          {insight.status === 'published' || insight.status === 'superseded'
            ? 'Ciorna a fost scrisă de AdSy AI din indicatorii perioadei, apoi revizuită și publicată de echipa Analyzator.'
            : 'Ciornă scrisă de AdSy AI din indicatorii perioadei. Cifrele sunt verificate față de dovezile citate; interpretarea și recomandările sunt ipoteze până le revizuiește echipa.'}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-text-2">
        <Avatar name={insight.author.name} size="sm" tone="accent" />
        <span className="font-medium text-text">{insight.author.name}</span>
        <span>{insight.author.role}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono text-[12px]">{formatRange(insight.period.from, insight.period.to)}</span>
        {insight.published_at && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              Publicată la <span className="font-mono text-[12px]">{formatDate(insight.published_at.slice(0, 10))}</span>
            </span>
          </>
        )}
      </div>
      <p className="max-w-[75ch] text-[15px] leading-relaxed text-text">{insight.summary}</p>
      {insight.evidence.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-semibold text-text-2">Dovezi atașate</span>
          {insight.evidence.map((e) => (
            <button
              key={`${e.label}-${e.evidence_query.metric_key}-${e.evidence_query.period.start}`}
              type="button"
              onClick={() => onOpenEvidence?.(e.evidence_query)}
              className="rounded-full border border-border px-3 py-1.5 text-[13px] font-medium text-accent-text hover:bg-accent-soft"
            >
              {e.label}
            </button>
          ))}
        </div>
      )}
      {(insight.recommendations?.length ?? 0) > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-[12px] font-semibold text-text-2">Recomandări</span>
          <ol className="flex flex-col gap-2">
            {insight.recommendations!.map((r) => (
              <li key={r.id} className="rounded-xl border border-border px-4 py-3.5 text-[14px] leading-snug">
                <span className="font-medium text-text">{r.action}</span>
                <span className="mt-0.5 block text-[12.5px] text-text-2">
                  <span className="text-text-3">Problema:</span> {r.problem} <span className="text-text-3">Beneficiu așteptat:</span> {r.expected_benefit}
                </span>
                {r.client_response && <ClientResponseNote response={r.client_response} />}
                {recommendationActions && <span className="mt-2 flex flex-wrap items-center gap-2">{recommendationActions(r)}</span>}
              </li>
            ))}
          </ol>
        </div>
      )}
      {insight.limits && (
        <p className="rounded-lg bg-lav-soft px-4 py-3 text-[13.5px] leading-snug text-text-2">
          <strong className="font-semibold text-text">Limite:</strong> {insight.limits}
        </p>
      )}
    </article>
  )
}
