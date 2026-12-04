import type { AiCrawler, AiCrawlerAccess, CrawlerEffect, CrawlerRule, CrawlerStatus, ProviderResult } from '../../contracts'
import { StatusChip, type ChipTone } from '../../components/ui/Chip'
import type { AsyncState } from '../../data/useAsync'
import { formatDate, formatInteger } from '../../lib/format'
import { safeUrl } from '../../lib/safeUrl'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

/** Cele patru stări; explicația fiecăreia e și în tooltipul etichetei (regula 7). */
const STATUS: Record<CrawlerStatus, { label: string; tone: ChipTone; hint: string }> = {
  allowed: { label: 'Permis', tone: 'pos', hint: 'Fișierul numește robotul și nu îi interzice nimic.' },
  partial: { label: 'Blocat parțial', tone: 'warn', hint: 'Fișierul numește robotul și îi interzice o parte din site.' },
  blocked: { label: 'Blocat', tone: 'neg', hint: 'Fișierul numește robotul și îi interzice tot site-ul.' },
  unspecified: { label: 'Nespecificat', tone: 'neutral', hint: 'Fișierul nu numește robotul: i se aplică regula generală, cea pentru toți roboții.' },
}
const GENERAL: Record<CrawlerEffect, string> = {
  allowed: 'Regula generală nu îi interzice nimic.',
  partial: 'Regula generală blochează o parte din site.',
  blocked: 'Regula generală blochează tot site-ul.',
}
const GENERAL_BEFORE: Record<CrawlerEffect, string> = {
  allowed: 'regula generală nu interzicea nimic',
  partial: 'regula generală bloca o parte din site',
  blocked: 'regula generală bloca tot site-ul',
}
/** Câte reguli se arată pe rând; restul se numără. */
const RULES_SHOWN = 3

/** Ce spune fișierul despre robot, într-o propoziție. Nu interpretează regulile: starea vine de la server. */
function explain(r: AiCrawler, fileFound: boolean): string {
  if (!fileFound) return 'Fără fișier, nu are nicio restricție.'
  if (r.status === 'unspecified') return `Fișierul nu îl numește. ${GENERAL[r.general_effect ?? 'allowed']}`
  if (r.status === 'blocked') return 'O regulă Disallow blochează tot site-ul.'
  if (r.status === 'partial') return 'Regulile lui blochează o parte din site.'
  return 'Fișierul îl numește și nu îi interzice nimic.'
}

function before(p: NonNullable<AiCrawler['previous']>): string {
  return p.status === 'unspecified' ? `Nespecificat (${GENERAL_BEFORE[p.general_effect ?? 'allowed']})` : STATUS[p.status].label
}

const ruleText = (r: CrawlerRule) => `${r.type === 'allow' ? 'Allow' : 'Disallow'}: ${r.path}`

/** Regulile se arată doar când restrâng ceva: la „Blocat parțial” și la regula generală care blochează o parte. */
function showsRules(r: AiCrawler): boolean {
  return r.rules.length > 0 && (r.status === 'partial' || (r.status === 'unspecified' && r.general_effect === 'partial'))
}

/**
 * „Accesul roboților AI” (macheta din decembrie 2026, decizia BG): ce spune fișierul robots.txt al site-ului despre
 * roboții asistenților AI. Starea fiecărui robot o hotărăște serverul din regulile fișierului; aici se arată, cu regulile
 * scrise cum sunt în fișier. Fără nicio citire reușită secțiunea nu se desenează (lipsă de date, nu „Permis”).
 * Nu depinde de Search Console: apare și când inspecția de indexare nu are date.
 */
export function CrawlerAccessSection({ state, onRetry, className }: { state: AsyncState<ProviderResult<AiCrawlerAccess>>; onRetry: () => void; className?: string }) {
  return (
    <Section id="index-ai-crawlers" title="Accesul roboților AI" description="Ce spune fișierul robots.txt al site-ului despre roboții asistenților AI." className={className}>
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă accesul roboților AI" skeletonClass="h-48">
        {(d) => <CrawlerList access={d} />}
      </Resolved>
    </Section>
  )
}

function CrawlerList({ access: d }: { access: AiCrawlerAccess }) {
  const href = safeUrl(d.robots_url)
  return (
    <div className="flex flex-col gap-2.5">
      {!d.file_found && <p className="rounded-lg bg-surface-2 px-3 py-2 text-[13px] leading-snug text-text-2">Site-ul nu are fișier robots.txt: niciun robot nu are restricții.</p>}
      <ul aria-label="Roboții AI, după regulile din robots.txt" className="flex flex-col divide-y divide-border">
        {d.robots.map((r) => {
          const s = STATUS[r.status]
          const more = r.rules_total - Math.min(r.rules.length, RULES_SHOWN)
          return (
            <li key={r.robot} data-testid="ai-crawler" data-status={r.status} className="flex flex-col gap-1 py-2.5">
              {/* Numele și starea pe același rând, la orice lățime; explicația dedesubt. */}
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 text-[13.5px] font-medium [overflow-wrap:anywhere]">{r.robot}</p>
                <span title={s.hint} className="flex-none">
                  <StatusChip tone={s.tone}>{s.label}</StatusChip>
                </span>
              </div>
              <p className="text-[12.5px] leading-snug text-text-2">
                {r.purpose ? `${r.operator}, ${r.purpose}.` : `${r.operator}.`} {explain(r, d.file_found)}
              </p>
              {showsRules(r) && (
                <ul aria-label={`Reguli pentru ${r.robot}`} className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11.5px] leading-snug text-text-2">
                  {r.rules.slice(0, RULES_SHOWN).map((x, i) => (
                    <li key={i} className="font-mono [overflow-wrap:anywhere]">{ruleText(x)}</li>
                  ))}
                  {more > 0 && <li>{more === 1 ? 'și încă o regulă' : `și încă ${formatInteger(more)} reguli`}</li>}
                </ul>
              )}
              {r.previous && <p className="text-[12px] leading-snug text-text-2">{`Schimbat la citirea din ${formatDate(r.previous.changed_on)}. Înainte: ${before(r.previous)}.`}</p>}
            </li>
          )
        })}
      </ul>
      <p className="text-[12px] leading-snug text-text-2">
        {`După citirea din ${formatDate(d.checked_on)}. Fișierul se citește săptămânal`}
        {href ? (
          <>
            {', de la '}
            <a href={href} target="_blank" rel="noopener noreferrer" className="font-mono text-[11.5px] text-accent-text [overflow-wrap:anywhere] hover:underline">{d.robots_url}</a>
            .
          </>
        ) : (
          '.'
        )}
      </p>
    </div>
  )
}
