import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { isAgencyRole, type Brand, type QueryContext, type Sentiment, type SentimentFilter } from '../../contracts'
import { useProviders } from '../../data/DataProvidersContext'
import { ctxKey, useDefinitions, useMetrics, useTrends } from '../../data/hooks'
import { useAsync } from '../../data/useAsync'
import { brandPath } from '../../lib/navigation'
import { sharedSearch } from '../../lib/period'
import { useLayout } from '../../routing/AppLayout'
import { EvidenceHost, type EvidenceTarget } from '../shared/EvidenceHost'
import { KpiGrid } from '../shared/KpiGrid'
import { LISTENING_KPI_KEYS, LISTENING_KPI_SLOTS } from './slots'
import { MentionFeed, type MentionFilters } from './MentionFeed'
import { SentimentSection } from './SentimentSection'
import { SourceTypesSection } from './SourceTypesSection'
import { AutoSentimentCard, AutoSentimentPanel, CompetitionListening, EngagementCard, MentionsPerDay, ReviewCard, ReviewTimeCard, TopicsSection, TopVoices } from './OverviewSections'

const SENTIMENTS: readonly Sentiment[] = ['positive', 'neutral', 'negative']

/** Filtrele din URL → filtrele provider-ului; valorile au trecut deja de allowlist-ul din `useQueryContext`. */
export function mentionFiltersFrom(ctx: QueryContext): MentionFilters {
  const s = ctx.filters.sentiment
  const src = ctx.filters.source
  const author = ctx.filters.author
  return {
    // `language` ajunge în context doar pentru agency_admin (filtru de agenție); altfel lipsește.
    language: ctx.filters.language === 'all' ? 'all' : null,
    sentiment: s === 'unreviewed' || (SENTIMENTS as readonly string[]).includes(s ?? '') ? (s as SentimentFilter) : null,
    source: src && src !== 'all' ? src : null,
    author: author === 'external' || author === 'owned' ? author : null,
  }
}

/**
 * Listening (spec cap. 18, deciziile AI): rândul de indicatori (Mențiuni din registru, interacțiunile și sentimentul automat),
 * mențiunile pe zi și pe rețea, vocile principale, distribuția sentimentului (revizuită, cu cea automată alături), competiția,
 * topicurile și feed-ul cu marcare pentru farmacovigilență. Tot ce nu e în registru vine calculat de `brand_listening_overview`.
 * Jurnalul PV are submeniul lui (Farmacovigilență, E-2), doar pentru `agency_admin`.
 */
export function ListeningPage() {
  const { brand, ctx, user, changeFilters } = useLayout()
  if (!brand || !ctx) return null
  // Filtrul pe platformă stă în URL, sub cheia `source` (aceeași ca în bara de filtre); „toate” e valoarea implicită.
  const onPlatform = (platform: string | null) => changeFilters({ filters: { ...ctx.filters, source: platform ?? 'all' } })
  return <ListeningContent brand={brand} ctx={ctx} admin={user.role === 'agency_admin'} agency={isAgencyRole(user.role)} onPlatform={onPlatform} />
}

function ListeningContent({ brand, ctx: listCtx, admin, agency, onPlatform }: { brand: Brand; ctx: QueryContext; admin: boolean; agency: boolean; onPlatform: (platform: string | null) => void }) {
  const providers = useProviders()
  const [params] = useSearchParams()
  const [target, setTarget] = useState<EvidenceTarget | null>(null)
  const filters = mentionFiltersFrom(listCtx)
  // Filtrele paginii (sentiment, autor, platformă, limbă) sunt ale listei de mențiuni. Indicatorii, graficele și distribuțiile
  // depind doar de brand și de perioadă, deci nu se recitesc și nu clipesc când se schimbă un filtru al listei (decizia CC).
  const ctx: QueryContext = { ...listCtx, filters: {} }
  const key = ctxKey(ctx)
  const listKey = ctxKey(listCtx)
  // Drumul echipei spre mențiunile fără sentiment confirmat: aceeași pagină, cu filtrul din listă pus în URL.
  const review = new URLSearchParams(params)
  review.set('sentiment', 'unreviewed')
  // Cardul numără doar autorii externi (conturile proprii nu intră în sentiment, D-22): lista din spatele lui, la fel.
  review.set('author', 'external')
  const reviewPath = `?${review.toString()}#feed`
  // Linkul din card schimbă doar filtrul și ancora: pagina nu se reîncarcă, deci derularea la listă se face aici.
  const { hash } = useLocation()
  useEffect(() => {
    if (hash === '#feed') document.getElementById('feed')?.scrollIntoView?.({ block: 'start' })
  }, [hash, listKey])

  const metrics = useMetrics(ctx, LISTENING_KPI_KEYS)
  const { byKey, loaded: registryLoaded } = useDefinitions(LISTENING_KPI_KEYS)
  const sparks = useTrends(ctx, LISTENING_KPI_KEYS)
  const sentiment = useAsync(() => providers.mentions.sentiment(ctx), [providers, key])
  const overview = useAsync(() => providers.mentions.overview(ctx), [providers, key])
  const reviews = useAsync(() => providers.mentions.reviewSummary(ctx), [providers, key])
  const sourceTypes = useAsync(() => providers.mentions.sourceTypes(ctx), [providers, key])
  const canReview = reviews.state.status === 'done' && reviews.state.value.kind === 'ready' && reviews.state.value.data.can_review

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-2.5 sm:gap-4 md:grid-cols-2 xl:grid-cols-5">
        <KpiGrid className="contents" slots={LISTENING_KPI_SLOTS} page="Social listening" metrics={metrics.state} definitions={byKey} registryLoaded={registryLoaded} trends={sparks.state} onRetry={metrics.reload} onOpen={setTarget} />
        <EngagementCard state={overview.state} />
        <AutoSentimentCard state={overview.state} />
        <ReviewCard state={sentiment.state} reviewPath={agency ? reviewPath : null} />
        <ReviewTimeCard state={reviews.state} />
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <MentionsPerDay state={overview.state} onRetry={overview.reload} />
        <TopVoices state={overview.state} onRetry={overview.reload} />
      </div>
      <SentimentSection state={sentiment.state} onRetry={sentiment.reload} auto={<AutoSentimentPanel state={overview.state} />} />
      <CompetitionListening state={overview.state} onRetry={overview.reload} competitionPath={`${brandPath(brand.id, 'competition')}${sharedSearch(params)}`} />
      {/* Când una dintre cele două nu are sursă, cealaltă ia toată lățimea (regula perechilor din grilă). */}
      <div className="az-grid az-pair">
        <SourceTypesSection state={sourceTypes.state} onRetry={sourceTypes.reload} className="az-s6" />
        <TopicsSection state={overview.state} onRetry={overview.reload} className="az-s6 @container" />
      </div>
      <MentionFeed
        // Remontată doar la alt brand sau altă perioadă; la un filtru al listei, mențiunile afișate rămân până vin cele noi.
        key={key}
        brand={brand}
        ctx={listCtx}
        filters={filters}
        onPlatform={onPlatform}
        admin={admin}
        canReview={canReview}
        // O etichetă nouă schimbă distribuția, numărul „De revizuit” și timpul până la revizuire: se recitesc de la server.
        onChanged={() => {
          sentiment.reload()
          reviews.reload()
        }}
      />
      {admin && (
        <p className="text-[12.5px] text-text-2">
          Marcajele pentru farmacovigilență, cu starea notificării, sunt în{' '}
          <Link to={{ pathname: brandPath(brand.id, 'pharmacovigilance'), search: sharedSearch(params) }} className="font-medium text-accent-text underline-offset-2 hover:underline">
            Listening → Farmacovigilență
          </Link>
          .
        </p>
      )}
      <EvidenceHost brand={brand} target={target} onClose={() => setTarget(null)} canManageSources={admin} />
    </div>
  )
}
