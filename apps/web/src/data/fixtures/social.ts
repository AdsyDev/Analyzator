import brandsFile from '../../../../../tests/fixtures/ui/brands.json'
import socialFile from '../../../../../tests/fixtures/ui/social.json'
import { failed, notConnected, ready, SOCIAL_TIMING_SLOTS, type QueryContext, type SocialCalendarItem, type SocialFollowersSeries, type SocialFollowersWeek, type SocialGroupStat, type SocialKpi, type SocialPlatform, type SocialFormat, type SocialPost, type SocialProvider, type SocialTimingCell } from '../../contracts'
import { addDays, daysBetween, lastCompleteDay, weekStart } from '../../lib/period'
import { unit } from './rng'

interface PostDef {
  days_ago: number
  platform: SocialPlatform
  format: SocialFormat
  topic: string | null
  label: string | null
  excerpt: string
  reach: number | null
  impressions: number | null
  interactions: number | null
}
interface BrandSocial {
  imported_days_ago: number
  followers_end: number
  followers_start: number
  reach_interval: number
  posts: PostDef[]
  competitors: Array<{ label: string; name: string; posts_per_week: number | null; followers: number | null; public_interactions_per_post: number | null; as_of_days_ago: number | null }>
}
const data = socialFile.brands as unknown as Record<string, BrandSocial>
const NO_IMPORT = 'Nu există date sociale importate pentru acest brand.'
const MATURITY_DAYS = 7
const TIMING_WINDOW_DAYS = 90
const TIMING_MIN_POSTS = 2

const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? (s[m] ?? null) : (((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2)
}

export function createSocialFixtures({ allowed, now }: { allowed: Set<string>; now: () => Date }): SocialProvider {
  const denied = failed<never>('Acces refuzat la acest spațiu de brand.')
  const asOf = () => lastCompleteDay(now())
  const need = (ctx: QueryContext) => (allowed.has(ctx.brandId) ? (data[ctx.brandId] ?? null) : undefined)

  const postsFor = (ctx: QueryContext, b: BrandSocial, platform: string | null, format: string | null): SocialPost[] =>
    b.posts
      .map<SocialPost>((p, i) => {
        const date = addDays(asOf(), -p.days_ago)
        return {
          id: `post-${ctx.brandId}-${i}`,
          published_at: `${date}T10:00:00+03:00`,
          platform: p.platform,
          format: p.format,
          topic: p.topic,
          label: p.label,
          excerpt: p.excerpt,
          permalink: `https://${p.platform}.example/p/${ctx.brandId}-${i}`,
          age_days: p.days_ago,
          mature: p.days_ago >= MATURITY_DAYS,
          reach: p.reach,
          impressions: p.impressions,
          interactions: p.interactions,
        }
      })
      .filter((p) => p.published_at.slice(0, 10) >= ctx.period.from && p.published_at.slice(0, 10) <= ctx.period.to)
      .filter((p) => (!platform || p.platform === platform) && (!format || p.format === format))
      .sort((x, y) => y.published_at.localeCompare(x.published_at))

  const perPost = (posts: SocialPost[]): SocialKpi => {
    const mature = posts.filter((p) => p.mature && p.interactions !== null)
    const value = mature.length ? Math.round((mature.reduce((a, p) => a + (p.interactions ?? 0), 0) / mature.length) * 10) / 10 : null
    return {
      key: 'interactions_per_post', label: 'Interacțiuni pe postare', value, change: null, status: value === null ? 'unavailable' : 'ok',
      definition: 'Suma interacțiunilor împărțită la numărul postărilor publicate în perioadă. Postările prea noi și cele fără interacțiuni raportate nu intră în medie.',
      note: value === null ? `Nicio postare mai veche de ${MATURITY_DAYS} zile, cu interacțiuni raportate, în perioada aleasă.` : `Din ${mature.length} postări mai vechi de ${MATURITY_DAYS} zile.`,
    }
  }

  return {
    // Serii fictive, deterministe (doar pentru previzualizare): totalul brandului, împărțit pe platformele postărilor lui.
    followers: async (ctx, f) => {
      const b = need(ctx)
      if (b === undefined) return denied
      if (!b) return notConnected(NO_IMPORT)
      const weeks: SocialFollowersWeek[] = []
      const last = weekStart(ctx.period.to)
      for (let start = weekStart(ctx.period.from); start <= last; start = addDays(start, 7)) {
        const end = addDays(start, 6)
        weeks.push({ week_start: start < ctx.period.from ? ctx.period.from : start, week_end: end > ctx.period.to ? ctx.period.to : end })
      }
      const platforms = [...new Set(b.posts.map((p) => p.platform))].filter((p) => !f.platform || p === f.platform).sort()
      const weights = platforms.map((p) => 0.6 + unit(`${ctx.brandId}:followers:${p}`))
      const total = weights.reduce((a, w) => a + w, 0) || 1
      const series = platforms.map<SocialFollowersSeries>((platform, i) => {
        const share = weights[i]! / total
        // Săptămâna după ultima zi cu date nu are observație: rămâne goală, nu repetă ultima valoare.
        const values = weeks.map((w, k) => (w.week_start > asOf() ? null : Math.round(share * (b.followers_start + ((b.followers_end - b.followers_start) * (k + 1)) / weeks.length))))
        return { platform, accounts: 1, latest: [...values].reverse().find((v) => v !== null) ?? null, values }
      })
      series.sort((x, y) => (y.latest ?? -1) - (x.latest ?? -1) || x.platform.localeCompare(y.platform))
      return ready({ weeks, series, data_as_of: series.length ? addDays(asOf(), -(b.imported_days_ago - 1)) : null })
    },

    // Celule fictive, deterministe (doar pentru previzualizare), la scara interacțiunilor din postările brandului.
    timing: async (ctx, f) => {
      const b = need(ctx)
      if (b === undefined) return denied
      if (!b) return notConnected(NO_IMPORT)
      const mine = b.posts.filter((p) => (!f.platform || p.platform === f.platform) && p.interactions !== null && p.days_ago >= MATURITY_DAYS)
      const base = mine.length ? mine.reduce((a, p) => a + (p.interactions ?? 0), 0) / mine.length : 0
      const cells: SocialTimingCell[] = []
      if (mine.length > 0) {
        for (let weekday = 1; weekday <= 7; weekday++) {
          SOCIAL_TIMING_SLOTS.forEach((_, slot) => {
            const k = `${ctx.brandId}:${f.platform ?? 'all'}:${weekday}:${slot}`
            const n = Math.floor(unit(`${k}:n`) * 6)
            if (n === 0) return
            cells.push({ weekday, slot, posts: n, interactions_per_post: n >= TIMING_MIN_POSTS ? Math.round(base * (0.35 + 1.3 * unit(`${k}:avg`)) * 10) / 10 : null })
          })
        }
      }
      const outside = mine.length ? Math.floor(unit(`${ctx.brandId}:outside`) * 3) : 0
      return ready({
        window: { from: addDays(asOf(), -(TIMING_WINDOW_DAYS - 1)), to: asOf() },
        min_posts: TIMING_MIN_POSTS, maturity_days: MATURITY_DAYS,
        posts: cells.reduce((a, c) => a + c.posts, 0) + outside, outside_posts: outside, cells,
      })
    },

    summary: async (ctx, f) => {
      const b = need(ctx)
      if (b === undefined) return denied
      if (!b) return notConnected(NO_IMPORT)
      const posts = postsFor(ctx, b, f.platform, f.format)
      const withPerf = posts.filter((p) => p.interactions !== null)
      const kpi = (key: SocialKpi['key'], label: string, value: number | null, definition: string, note: string | null = null): SocialKpi => ({ key, label, value, change: null, status: value === null ? 'unavailable' : note ? 'partial' : 'ok', definition, note })
      return ready({
        kpis: [
          kpi('posts', 'Postări publicate', posts.length, 'Numărul de postări publicate în perioadă, pe profilurile conectate.'),
          kpi('followers', 'Followers', b.followers_end, 'Followers la sfârșitul intervalului (ultima observație validă), nu o sumă pe zile.'),
          kpi('net_growth', 'Creștere netă', b.followers_end - b.followers_start, 'Followers la sfârșit minus followers la început; pierderile sunt incluse.'),
          kpi('interactions', 'Interacțiuni', withPerf.length ? withPerf.reduce((a, p) => a + (p.interactions ?? 0), 0) : null, 'Interacțiunile publice ale postărilor cu date de performanță.', withPerf.length < posts.length ? `${posts.length - withPerf.length} postări fără date de performanță nu sunt incluse.` : null),
          // Stand-in pentru calculul serverului (doar fixtures): media pe postările mature, cu interacțiuni.
          perPost(posts),
          kpi('reach', 'Reach valid', b.reach_interval, 'Reach din raportul pe intervalul întreg; zilele și postările nu se însumează.'),
        ],
        imported_at: `${addDays(asOf(), -(b.imported_days_ago - 1))}T06:00:00+03:00`,
        data_as_of: addDays(asOf(), -(b.imported_days_ago - 1)),
      })
    },

    posts: async (ctx, f) => {
      const b = need(ctx)
      if (b === undefined) return denied
      if (!b) return notConnected(NO_IMPORT)
      return ready(postsFor(ctx, b, f.platform, f.format))
    },

    groups: async (ctx, f) => {
      const b = need(ctx)
      if (b === undefined) return denied
      if (!b) return notConnected(NO_IMPORT)
      // Doar postările mature intră în median: nu clasăm o postare de ieri împotriva uneia de acum o lună (spec cap. 17).
      const posts = postsFor(ctx, b, f.platform, f.format)
      const weeks = (daysBetween(ctx.period.from, ctx.period.to) + 1) / 7
      const stat = (group: string, mine: SocialPost[]): SocialGroupStat => {
        const mature = mine.filter((p) => p.mature && p.interactions !== null)
        return { group, n: mature.length, posts_per_week: Math.round((mine.length / weeks) * 10) / 10, median_interactions: median(mature.map((p) => p.interactions ?? 0)) }
      }
      const groupBy = (key: 'topic' | 'format') => [...new Set(posts.map((p) => p[key] ?? 'Fără topic'))].map((g) => stat(g, posts.filter((p) => (p[key] ?? 'Fără topic') === g)))
      return ready({ by_topic: groupBy('topic'), by_format: groupBy('format'), observed: { from: ctx.period.from, to: ctx.period.to } })
    },

    calendar: async (ctx, f) => {
      const b = need(ctx)
      if (b === undefined) return denied
      if (!b) return notConnected(NO_IMPORT)
      return ready(postsFor(ctx, b, f.platform, f.format).map<SocialCalendarItem>((p) => ({ date: p.published_at.slice(0, 10), post_id: p.id, platform: p.platform, label: p.label, has_performance: p.interactions !== null })))
    },

    competitors: async (ctx) => {
      const b = need(ctx)
      if (b === undefined) return denied
      if (!b) return notConnected(NO_IMPORT)
      const names = (brandsFile.competitor_sets as Record<string, { competitors: Array<{ label: string; name: string }> }>)[ctx.brandId]?.competitors ?? []
      return ready(b.competitors.map((c) => ({ label: c.label, name: names.find((n) => n.label === c.label)?.name ?? c.name, posts_per_week: c.posts_per_week, followers: c.followers, public_interactions_per_post: c.public_interactions_per_post, as_of: c.as_of_days_ago === null ? null : addDays(asOf(), -c.as_of_days_ago) })))
    },
  }
}
