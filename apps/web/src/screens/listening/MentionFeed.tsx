import { useState } from 'react'
import type { Brand, Mention, MentionPage, MentionPlatformCount, QueryContext, SentimentFilter, AuthorFilter, LanguageFilter } from '../../contracts'
import { EmptyState } from '../../components/EmptyState'
import { ReadyMark } from '../../components/MissingData'
import { PharmacovigilanceButton } from '../../components/PharmacovigilanceButton'
import { PlatformGlyph, SocialPostCard } from '../../components/SocialPostCard'
import { StatusChip } from '../../components/ui/Chip'
import { Pager } from '../../components/ui/Pager'
import { useProviders } from '../../data/DataProvidersContext'
import { ctxKey } from '../../data/hooks'
import { useAsync } from '../../data/useAsync'
import { cn } from '../../lib/cn'
import { formatInteger } from '../../lib/format'
import { platformOf, sourceLabel } from '../../lib/platform'
import { safeUrl } from '../../lib/safeUrl'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { SENTIMENT_LABELS } from './labels'
import { ReviewControl } from './ReviewControl'

/** Zece pe pagină: cinci rânduri de câte două carduri pe ecran lat. */
export const MENTION_PAGE_SIZE = 10

export interface MentionFilters {
  sentiment: SentimentFilter | null
  source: string | null
  author: AuthorFilter | null
  language: LanguageFilter | null
}

function SentimentBadge({ m }: { m: Mention }) {
  if (m.sentiment === null) {
    return (
      <span title="Sentimentul nu a fost încă revizuit de un om">
        <StatusChip tone="warn">Nerevizuit</StatusChip>
      </span>
    )
  }
  const s = SENTIMENT_LABELS[m.sentiment]
  return <StatusChip tone={s.tone}>{s.label}</StatusChip>
}

/**
 * Mențiunile pe care sursa le trimite fără text și fără link (mențiunile web din Planable): sunt numărate, dar feed-ul nu
 * are ce arăta din ele și nu inventează nimic în loc.
 */
export function withoutContentNote(n: number): string {
  return `${formatInteger(n)} ${n === 1 ? 'mențiune din perioadă a venit' : 'mențiuni din perioadă au venit'} de la sursă fără text și fără link (de regulă, cele de pe web). ${n === 1 ? 'E numărată' : 'Sunt numărate'} la „Mențiuni”, dar nu ${n === 1 ? 'poate fi afișată sau revizuită' : 'pot fi afișate sau revizuite'}.`
}

/** Câte mențiuni au fost lăsate deoparte pentru limbă (deciziile AC): Listening arată doar mențiunile în română. */
export function otherLanguageNote(n: number, admin = false): string {
  const base = `${formatInteger(n)} ${n === 1 ? 'mențiune din perioadă e' : 'mențiuni din perioadă sunt'} în altă limbă decât româna și nu ${n === 1 ? 'e afișată' : 'sunt afișate'}. Limba se stabilește din text; mențiunile prea scurte ca să se poată stabili rămân în listă. Mențiunile în altă limbă nu se numără nici la „Mențiuni”.`
  return admin ? `${base} Pentru verificarea de farmacovigilență, alege „Limbă: Toate limbile”.` : base
}

/** Nota feed-ului cu toate limbile (doar agenția): ce arată și ce nu se schimbă. */
export const ALL_LANGUAGES_NOTE = 'Afișezi mențiunile în toate limbile, pentru verificarea de farmacovigilență. Distribuția sentimentului și indicatorii rămân doar pe limba română.'

const NOTE = 'rounded-lg border border-border bg-surface-2 px-3 py-2 text-[12.5px] leading-snug text-text-2'

/**
 * Filtrul pe platformă (decizia CC): un buton cu siglă pentru fiecare platformă a perioadei, cu numărul de mențiuni numărat de
 * server, și „Toate”. Platforma aleasă rămâne în rând și când nu are mențiuni pentru celelalte filtre, ca să poată fi scoasă.
 * Nu apare când perioada are o singură platformă și niciuna aleasă: n-ar avea ce filtra.
 */
function PlatformFilter({ platforms, selected, onSelect }: { platforms: MentionPlatformCount[]; selected: string | null; onSelect: (platform: string | null) => void }) {
  const rows = selected && !platforms.some((p) => p.platform === selected) ? [...platforms, { platform: selected, total: 0 }] : platforms
  if (rows.length < 2 && !selected) return null
  const chip = (active: boolean) =>
    cn(
      'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors sm:min-h-8',
      active ? 'border-transparent bg-text text-bg' : 'border-border bg-surface text-text hover:border-border-strong',
    )
  return (
    <div role="group" aria-label="Filtrează după platformă" className="flex flex-wrap gap-1.5">
      <button type="button" aria-pressed={!selected} onClick={() => onSelect(null)} className={chip(!selected)}>
        Toate
        <span className="tabular-nums opacity-70">{formatInteger(platforms.reduce((sum, p) => sum + p.total, 0))}</span>
      </button>
      {rows.map((p) => {
        const active = selected === p.platform
        return (
          <button key={p.platform} type="button" aria-pressed={active} onClick={() => onSelect(active ? null : p.platform)} className={chip(active)}>
            <PlatformGlyph platform={platformOf(null, p.platform)} size={15} />
            {sourceLabel(p.platform)}
            <span className="tabular-nums opacity-70">{formatInteger(p.total)}</span>
          </button>
        )
      })}
    </div>
  )
}

interface MentionFeedProps {
  brand: Brand
  ctx: QueryContext
  filters: MentionFilters
  admin?: boolean
  canReview?: boolean
  onChanged: () => void
  /** Alege (sau scoate, cu `null`) platforma; filtrul stă în URL, deci îl schimbă pagina, nu lista. Fără el, butoanele nu apar. */
  onPlatform?: (platform: string | null) => void
}

/**
 * Feed-ul de mențiuni, cu fiecare mențiune ca o postare (E-3): platforma cu sigla ei, autorul (cont propriu sau extern, fără
 * nume inventate), data, textul complet, sentimentul cu starea validării și butonul de marcare pentru farmacovigilență.
 * Starea „marcat" vine de la provider, deci rămâne după reîncărcare. Cu `canReview` (strategist și administratorul agenției,
 * spus de server), fiecare mențiune externă are butoanele de etichetare; conturile proprii nu intră în sentiment (D-22).
 *
 * Paginare și filtru pe platformă (decizia CC): la schimbarea paginii sau a unui filtru al listei, mențiunile deja afișate
 * rămân pe ecran, estompate, până vine răspunsul nou, deci pagina nu sare. La altă perioadă sau alt brand componenta e
 * remontată de pagină (`key`), așa că mențiunile vechi nu apar niciodată sub o perioadă nouă.
 */
export function MentionFeed({ brand, ctx, filters, admin = false, canReview = false, onChanged, onPlatform }: MentionFeedProps) {
  const providers = useProviders()
  const key = ctxKey(ctx)
  // Pagina aparține filtrelor pentru care a fost aleasă: cu alte filtre, lista pornește de la prima pagină.
  const [position, setPosition] = useState({ key, page: 1 })
  const page = position.key === key ? position.page : 1
  const state = useAsync(() => providers.mentions.list(ctx, { sentiment: filters.sentiment, source: filters.source, author: filters.author, language: filters.language, page, page_size: MENTION_PAGE_SIZE }), [providers, key, page])

  const fresh = state.state.status === 'done' && state.state.value.kind === 'ready' ? state.state.value.data : null
  const [kept, setKept] = useState<MentionPage | null>(null)
  // O pagină goală de dincolo de ultima nu se păstrează: e doar pasul spre ultima pagină (mai jos).
  if (fresh && fresh !== kept && !(fresh.items.length === 0 && fresh.total > 0)) setKept(fresh)
  const stale = state.state.status === 'loading' ? kept : null

  // După o etichetare sau o colectare nouă, pagina curentă poate rămâne dincolo de ultima: lista se întoarce pe ultima.
  const lastPage = fresh ? Math.max(1, Math.ceil(fresh.total / fresh.page_size)) : null
  if (fresh && fresh.items.length === 0 && fresh.total > 0 && lastPage !== null && page > lastPage) setPosition({ key, page: lastPage })

  const goTo = (next: number) => {
    setPosition({ key, page: next })
    // Butoanele de pagină sunt sub listă: pagina nouă se citește de sus.
    document.getElementById('feed')?.scrollIntoView?.({ block: 'start' })
  }

  const body = (p: MentionPage, busy: boolean) => (
    <div className="flex flex-col gap-3" aria-busy={busy || undefined}>
      {onPlatform && <PlatformFilter platforms={p.platforms} selected={filters.source} onSelect={onPlatform} />}
      {p.items.length === 0 ? (
        p.without_content > 0 || p.other_language > 0 ? (
          <EmptyState compact title="Nicio mențiune de afișat" text={[p.without_content > 0 ? withoutContentNote(p.without_content) : null, p.other_language > 0 ? otherLanguageNote(p.other_language, admin) : null].filter(Boolean).join(' ')} />
        ) : (
          <EmptyState compact title="Nicio mențiune pentru filtrele alese" text="Schimbă sentimentul, platforma sau perioada." />
        )
      ) : (
        <>
          {p.without_content > 0 && <p role="note" className={NOTE}>{withoutContentNote(p.without_content)}</p>}
          {p.other_language > 0 && <p role="note" className={NOTE}>{otherLanguageNote(p.other_language, admin)}</p>}
          {filters.language === 'all' && <p role="note" className={NOTE}>{ALL_LANGUAGES_NOTE}</p>}
          <ul className={cn('grid grid-cols-1 gap-3 transition-opacity lg:grid-cols-2', busy && 'opacity-50')}>
            {p.items.map((m) => {
              const own = m.owned_account === true
              return (
                <li key={m.id} data-testid="mention" data-flagged={m.pv_flag ? 'true' : 'false'}>
                  <SocialPostCard
                    platform={platformOf(m.url, m.source_name)}
                    author={own ? brand.name : (m.author ?? 'Autor extern')}
                    own={own}
                    source={sourceLabel(m.source_name)}
                    publishedAt={m.published_at}
                    text={m.text}
                    href={safeUrl(m.url)}
                    aside={<SentimentBadge m={m} />}
                    tags={own ? <StatusChip tone="accent">Cont propriu</StatusChip> : undefined}
                    footer={<span className="text-text-2">{m.reviewed_by ? `Revizuit de ${m.reviewed_by}` : 'Fără revizuire umană încă'}</span>}
                    actions={
                      <>
                        {canReview && !own && (
                          <ReviewControl
                            mention={m}
                            onReview={(s) => providers.mentions.review(brand.id, m.id, s)}
                            onDone={() => {
                              state.reload()
                              onChanged()
                            }}
                          />
                        )}
                        <PharmacovigilanceButton
                          item={{ kind: 'mention', id: m.id }}
                          flag={m.pv_flag}
                          loadSnapshot={(i) => providers.mentions.pvPreview(brand.id, i)}
                          onConfirm={(i) => providers.mentions.pvFlag(brand.id, i)}
                          onFlagged={() => {
                            state.reload()
                            onChanged()
                          }}
                        />
                      </>
                    }
                  />
                </li>
              )
            })}
          </ul>
          <Pager label="Paginare mențiuni" numbers busy={busy} current={busy ? page : p.page} pages={Math.max(1, Math.ceil(p.total / p.page_size))} pageSize={p.page_size} total={p.total} onPage={goTo} />
        </>
      )}
    </div>
  )

  return (
    <Section id="feed" title="Mențiuni" description="Cele mai recente mențiuni eligibile. Sentimentul este etichetat de un om; „Nerevizuit” înseamnă că încă nu a fost verificat.">
      {stale ? (
        <>
          <ReadyMark />
          {body(stale, true)}
        </>
      ) : (
        <Resolved state={state.state} onRetry={state.reload} loadingLabel="Se încarcă mențiunile" skeletonClass="h-64">
          {(p) => body(p, false)}
        </Resolved>
      )}
    </Section>
  )
}
