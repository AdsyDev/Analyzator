import type { MentionSourceType, MentionSourceTypes, ProviderResult } from '../../contracts'
import { EmptyState } from '../../components/EmptyState'
import type { AsyncState } from '../../data/useAsync'
import { formatInteger, formatMetricValue } from '../../lib/format'
import { BarList } from '../shared/BarList'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

/** Numele tipurilor, cum le vede și clientul. „Web” nu primește un tip mai precis: sursa nu îl raportează (decizia BF). */
export const SOURCE_TYPE_LABELS: Record<MentionSourceType, string> = {
  social: 'Rețele sociale',
  news: 'Presă online',
  forum: 'Forumuri',
  blog: 'Bloguri',
  review: 'Recenzii',
  web: 'Web, tip neprecizat',
  other: 'Alte surse',
  unknown: 'Sursă necunoscută',
}

const WEB_NOTE = 'Mențiunile de pe web vin fără un tip mai precis: nu știm dacă sunt din presă, de pe bloguri sau de pe forumuri, așa că nu le împărțim.'

function emptyNote(n: number): string {
  return n === 1
    ? 'O mențiune a venit fără text și fără link: e numărată, dar nu poate fi afișată sau revizuită.'
    : `${formatInteger(n)} mențiuni au venit fără text și fără link: sunt numărate, dar nu pot fi afișate sau revizuite.`
}

/**
 * „De unde vin mențiunile” (decizia BF): mențiunile perioadei pe tipul sursei, ca bare. Numerele și ponderile sunt cele
 * trimise de server, pe aceeași bază ca indicatorul „Mențiuni”; lungimea barei e scara graficului.
 */
export function SourceTypesSection({ state, onRetry, className }: { state: AsyncState<ProviderResult<MentionSourceTypes>>; onRetry: () => void; className?: string }) {
  return (
    <Section id="mention-sources" title="De unde vin mențiunile" description="Tipul de sursă, în perioada aleasă." className={className}>
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă tipurile de sursă" skeletonClass="h-40">
        {(d) =>
          d.types.length === 0 ? (
            <EmptyState compact title="Nicio mențiune în perioadă" text="Alege o perioadă mai lungă." />
          ) : (
            <div className="flex flex-col gap-2.5">
              <BarList
                label="Mențiuni pe tipul sursei"
                testId="source-type"
                labelWidth="10.5rem"
                format={formatInteger}
                items={d.types.map((t) => ({ key: t.type, label: SOURCE_TYPE_LABELS[t.type], value: t.mentions, detail: formatMetricValue(t.share_pct, 'percent') }))}
              />
              {d.types.some((t) => t.type === 'web') && <p className="text-[12px] leading-snug text-text-2">{WEB_NOTE}</p>}
              {d.without_content > 0 && <p className="text-[12px] leading-snug text-text-2">{emptyNote(d.without_content)}</p>}
            </div>
          )
        }
      </Resolved>
    </Section>
  )
}
