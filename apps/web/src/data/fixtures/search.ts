import brandsFile from '../../../../../tests/fixtures/ui/brands.json'
import searchFile from '../../../../../tests/fixtures/ui/search.json'
import { failed, notConnected, ready, type ContentGap, type CrawlBucket, type IndexState, type IndexedUrl, type LandingPage, type PriorityUrl, type RankCounts, type RankWeek, type SearchKeyword, type SearchProvider, type SearchQueryRow } from '../../contracts'
import { addDays, daysBetween, lastCompleteDay, weekStart } from '../../lib/period'
import { unit } from './rng'

interface KwDef {
  keyword: string
  url: string
  volume: number | null
  rank_mobile: number | null
  rank_desktop: number | null
  change_mobile: number | null
  is_brand: boolean
  competitor: { label: string; position: number } | null
  shared: boolean
}
interface PageDef {
  url: string
  base_clicks: number
  impressions_per_click: number
  position: number
  key_events_per_click: number | null
  shared: boolean
}
interface GapDef {
  keyword: string
  volume: number
  competitor: string
  position: number
}
const data = searchFile.brands as unknown as Record<string, { keywords: KwDef[]; pages: PageDef[]; gaps: GapDef[] }>

export function createSearchFixtures(allowed: Set<string>): SearchProvider {
  const denied = failed<never>('Acces refuzat la acest spațiu de brand.')
  /** Lista prioritară din sesiunea de previzualizare (doar în memorie); pornește cu prima pagină a brandului. */
  const priority = new Map<string, PriorityUrl[]>()
  let seq = 0
  const domainOf = (brandId: string) => (brandsFile.brands as Array<{ id: string; domain: string }>).find((b) => b.id === brandId)?.domain ?? 'exemplu.test'
  const absolute = (brandId: string, path: string) => (/^https?:\/\//.test(path) ? path : `https://${domainOf(brandId)}${path.startsWith('/') ? path : `/${path}`}`)
  const priorityOf = (brandId: string): PriorityUrl[] => {
    if (!priority.has(brandId)) priority.set(brandId, (data[brandId]?.pages ?? []).slice(0, 1).map((p) => ({ id: `idx-${brandId}-0`, url: absolute(brandId, p.url), inspected: true })))
    return priority.get(brandId)!
  }
  const competitorName = (brandId: string, label: string) => (brandsFile.competitor_sets as Record<string, { competitors: Array<{ name: string; label: string }> }>)[brandId]?.competitors.find((c) => c.label === label)?.name ?? label

  return {
    keywords: async (ctx, f) => {
      if (!allowed.has(ctx.brandId)) return denied
      return ready(
        (data[ctx.brandId]?.keywords ?? [])
          .filter((k) => (f.keywordType === 'brand' ? k.is_brand : f.keywordType === 'nonbrand' ? !k.is_brand : true))
          .map<SearchKeyword>((k, i) => ({
            id: `kw-${ctx.brandId}-${i}`,
            keyword: k.keyword,
            url: k.url,
            volume: k.volume,
            volume_as_of: k.volume === null ? null : ctx.period.to,
            rank_mobile: k.rank_mobile,
            rank_desktop: k.rank_desktop,
            change_mobile: k.change_mobile,
            is_brand: k.is_brand,
            competitor: k.competitor ? { label: k.competitor.label, name: competitorName(ctx.brandId, k.competitor.label), position: k.competitor.position } : null,
            shared: k.shared,
          })),
      )
    },

    landingPages: async (ctx) => {
      if (!allowed.has(ctx.brandId)) return denied
      const days = daysBetween(ctx.period.from, ctx.period.to) + 1
      return ready(
        (data[ctx.brandId]?.pages ?? []).map<LandingPage>((p) => {
          const clicks = Math.round(((p.base_clicks * days) / 28) * (0.85 + 0.3 * unit(`${ctx.brandId}:${p.url}:${ctx.period.to}`)))
          const impressions = clicks * p.impressions_per_click
          return {
            url: p.url,
            clicks,
            impressions,
            // Stand-in pentru CTR-ul calculat de server din totaluri (doar fixtures).
            ctr: Math.round((1000 * clicks) / impressions) / 10,
            position: p.position,
            key_events: p.key_events_per_click === null ? null : Math.round(clicks * p.key_events_per_click),
            shared: p.shared,
          }
        }),
      )
    },

    contentGaps: async (ctx) => {
      if (!allowed.has(ctx.brandId)) return denied
      return ready((data[ctx.brandId]?.gaps ?? []).map<ContentGap>((g, i) => ({ id: `gap-${ctx.brandId}-${i}`, keyword: g.keyword, volume: g.volume, competitor: { label: g.competitor, name: competitorName(ctx.brandId, g.competitor) }, position: g.position })))
    },

    // Interogări fictive, deterministe (doar pentru previzualizare): cuvintele din fixture, cu volume derivate din ele.
    // Adunările de aici țin locul calculului de pe server (`brand_search_queries`).
    queries: async (ctx) => {
      if (!allowed.has(ctx.brandId)) return denied
      const kws = data[ctx.brandId]?.keywords
      if (!kws) return notConnected('Căutările Google nu sunt încă colectate pentru acest brand.')
      const days = daysBetween(ctx.period.from, ctx.period.to) + 1
      const rows = kws
        .map<SearchQueryRow>((k) => {
          const rank = k.rank_mobile ?? k.rank_desktop
          const r = unit(`${ctx.brandId}:query:${k.keyword}:${ctx.period.to}`)
          const impressions = Math.round((((k.volume ?? 300) * days) / 30) * (0.35 + 0.3 * r))
          const clicks = rank === null ? 0 : Math.round((impressions * (0.3 + 0.2 * r)) / (rank + 1))
          return { query: k.keyword, clicks, impressions, ctr: impressions > 0 ? Math.round((1000 * clicks) / impressions) / 10 : null, position: rank === null ? null : Math.round((rank + 2 * r) * 10) / 10 }
        })
        .sort((a, b) => (b.clicks ?? 0) - (a.clicks ?? 0) || (b.impressions ?? 0) - (a.impressions ?? 0) || a.query.localeCompare(b.query, 'ro'))
      // În previzualizare, lista urmărită e mai scurtă decât ce raportează Google: totalul e mai mare decât tabelul.
      return ready({ total_queries: rows.length + 40 + Math.round(60 * unit(`${ctx.brandId}:queries-total`)), rows })
    },

    // Distribuție fictivă: pozițiile din fixture, cu o abatere stabilă pe săptămână. Ultima săptămână e cea din tabel.
    rankDistribution: async (ctx) => {
      if (!allowed.has(ctx.brandId)) return denied
      const kws = data[ctx.brandId]?.keywords
      if (!kws) return notConnected('Pozițiile în căutări nu sunt încă colectate pentru acest brand.')
      const device = ctx.filters?.device === 'mobile' ? 'mobile' : 'desktop'
      const weeks: RankWeek[] = []
      const last = weekStart(ctx.period.to)
      for (let start = weekStart(ctx.period.from); start <= last; start = addDays(start, 7)) {
        const from = start < ctx.period.from ? ctx.period.from : start
        const end = addDays(start, 6)
        const to = end > ctx.period.to ? ctx.period.to : end
        const back = daysBetween(start, last) / 7
        // O săptămână fără colectare, mereu aceeași pentru brand, ca starea „fără colectare” să se vadă în previzualizare.
        if (back === 3 && unit(`${ctx.brandId}:rank-gap`) < 0.5) {
          weeks.push({ week_start: from, week_end: to, observed_on: null, counts: null })
          continue
        }
        const c: RankCounts = { top3: 0, top10: 0, top20: 0, beyond: 0, unranked: 0, unreadable: 0, total: 0 }
        for (const k of kws) {
          const base = device === 'mobile' ? k.rank_mobile : k.rank_desktop
          const rank = base === null ? null : Math.max(1, Math.round(base + back * (0.4 + unit(`${ctx.brandId}:${k.keyword}:drift`)) + 2 * (unit(`${ctx.brandId}:${k.keyword}:${start}`) - 0.5)))
          if (rank === null) c.unranked += 1
          else if (rank <= 3) c.top3 += 1
          else if (rank <= 10) c.top10 += 1
          else if (rank <= 20) c.top20 += 1
          else c.beyond += 1
          c.total += 1
        }
        weeks.push({ week_start: from, week_end: to, observed_on: to, counts: c })
      }
      return ready({ device, weeks })
    },

    // Stările sunt fictive și deterministe (doar pentru previzualizare): fiecare pagină din fixture primește o stare stabilă.
    indexStatus: async (brandId) => {
      if (!allowed.has(brandId)) return denied
      const pages = data[brandId]?.pages
      if (!pages) return notConnected('Căutările Google nu sunt încă colectate pentru acest brand.')
      const day = addDays(lastCompleteDay(), -1)
      const list = priorityOf(brandId)
      const urls = pages.map<IndexedUrl>((p) => {
        const url = absolute(brandId, p.url)
        const r = unit(`${brandId}:index:${p.url}`)
        const state: IndexState = r < 0.7 ? 'indexed' : r < 0.9 ? 'not_indexed' : 'unknown'
        const mismatch = state === 'indexed' && unit(`${brandId}:canonical:${p.url}`) < 0.15
        // Zilele de la ultima accesare: fictive, între 0 și 44, ca toate intervalele să apară în previzualizare.
        const age = state === 'unknown' ? null : Math.round(r * r * 55)
        const bucket: CrawlBucket = age === null ? 'unknown' : age <= 7 ? 'within_7' : age <= 14 ? 'within_14' : age <= 30 ? 'within_30' : 'older'
        return {
          url, priority: list.some((u) => u.url === url), state,
          verdict: state === 'indexed' ? 'PASS' : state === 'not_indexed' ? 'NEUTRAL' : null,
          coverage_state: state === 'indexed' ? 'Trimisă și indexată' : state === 'not_indexed' ? 'Accesată cu crawlere, momentan neindexată' : null,
          indexing_state: state === 'unknown' ? null : 'INDEXING_ALLOWED', robots_txt_state: state === 'unknown' ? null : 'ALLOWED', page_fetch_state: state === 'unknown' ? null : 'SUCCESSFUL',
          crawled_as: state === 'unknown' ? null : 'MOBILE', last_crawl_time: age === null ? null : `${addDays(day, -age)}T04:12:00+00:00`, crawl_age_days: age, crawl_bucket: bucket,
          google_canonical: state === 'unknown' ? null : mismatch ? `${url}?ref=canonic` : url, user_canonical: state === 'unknown' ? null : url,
          canonical_matches: state === 'unknown' ? null : !mismatch, inspected_on: day,
        }
      })
      const known = new Set(urls.map((u) => u.url))
      const count = (s: IndexState) => urls.filter((u) => u.state === s).length
      const crawled = (b: CrawlBucket) => urls.filter((u) => u.crawl_bucket === b).length
      return ready({
        inspected_on: urls.length ? day : null,
        summary: { total: urls.length, indexed: count('indexed'), not_indexed: count('not_indexed'), unknown: count('unknown'), canonical_mismatch: urls.filter((u) => u.canonical_matches === false).length },
        crawl: { within_7: crawled('within_7'), within_14: crawled('within_14'), within_30: crawled('within_30'), older: crawled('older'), unknown: crawled('unknown'), recent: crawled('within_7') + crawled('within_14') },
        urls,
        priority_urls: list.map((u) => ({ ...u, inspected: known.has(u.url) })),
      })
    },

    addIndexUrl: async (brand, url) => {
      if (!allowed.has(brand.id)) return denied
      const list = priorityOf(brand.id)
      if (!/^https?:\/\/\S+$/.test(url.trim())) return failed('Adresa trebuie să înceapă cu http:// sau https:// și să nu conțină spații.')
      if (list.some((u) => u.url === url.trim())) return failed('URL-ul e deja în listă.')
      list.push({ id: `idx-${brand.id}-${++seq}`, url: url.trim(), inspected: false })
      return ready(null)
    },

    removeIndexUrl: async (id) => {
      for (const [brandId, list] of priority) priority.set(brandId, list.filter((u) => u.id !== id))
      return ready(null)
    },
  }
}
