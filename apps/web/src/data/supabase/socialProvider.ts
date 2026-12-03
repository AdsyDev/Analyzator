import { failed, notConnected, ready, SOCIAL_PLATFORMS, SOCIAL_TIMING_SLOTS, type ProviderResult, type QueryContext, type SocialCompetitor, type SocialFilters, type SocialFollowersSeries, type SocialFollowersWeek, type SocialKpi, type SocialKpiKey, type SocialPlatform, type SocialPost, type SocialProvider, type SocialTimingCell } from '../../contracts'
import { METRIC_STATUSES } from '../../contracts'
import { serverPeriodKind } from '../../lib/period'
import type { DataClient } from './dataClient'

const NO_SOURCE = 'Nu există date de social media pentru acest brand: colectarea nu a rulat încă și nu există niciun import.'
const CONTRACT = 'Răspunsul serverului nu respectă contractul așteptat. Reîncearcă sau anunță echipa tehnică.'
const NO_FORMAT_TOPIC = 'Formatul și subiectul postărilor nu sunt disponibile la colectare, deci gruparea pe format și pe subiect nu se poate calcula.'
const NO_COMPETITORS = 'Profilurile publice ale competitorilor nu au fost încă colectate. Apar după ce sunt puse în urmărire și rulează colectarea.'
const NO_SET = 'Brandul nu are încă un set de competitori în vigoare; competiția publică apare după configurarea lui.'
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Textele cardurilor (descrieri, nu formule: valorile vin din SQL). */
const KPI_TEXT: Record<SocialKpiKey, { label: string; definition: string; note: string | null }> = {
  posts: { label: 'Postări', definition: 'Postările publicate în perioadă pe conturile brandului.', note: null },
  followers: { label: 'Urmăritori', definition: 'Suma urmăritorilor conturilor, la ultima observație din perioadă.', note: null },
  net_growth: { label: 'Creștere netă', definition: 'Pe fiecare cont: ultima minus prima observație de urmăritori din perioadă, însumat. Lipsește dacă un cont are o singură observație.', note: null },
  interactions: { label: 'Interacțiuni', definition: 'Interacțiunile zilnice de pe conturile brandului, însumate pe perioadă.', note: null },
  interactions_per_post: { label: 'Interacțiuni pe postare', definition: 'Suma interacțiunilor împărțită la numărul postărilor publicate în perioadă, la ultima observație a fiecărei postări. Postările prea noi și cele fără interacțiuni raportate nu intră în medie.', note: null },
  reach: { label: 'Reach', definition: 'Persoane unice care au văzut conținutul.', note: 'Reach-ul zilnic nu se poate aduna între zile, iar platformele nu dau un total pe perioadă.' },
}

type Report = {
  connected: boolean
  kpis: Array<Record<string, unknown>>
  posts: Array<Record<string, unknown>>
  interactions_per_post?: Record<string, unknown> | null
  data_as_of: string | null
  imported_at: string | null
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null)

function kpi(o: Record<string, unknown>): SocialKpi {
  const key = o.key as SocialKpiKey
  if (!(key in KPI_TEXT) || !(METRIC_STATUSES as readonly string[]).includes(String(o.status))) throw new Error(CONTRACT)
  return { key, ...KPI_TEXT[key], value: num(o.value), change: num(o.change), status: o.status as SocialKpi['status'] }
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${n % 100 === 0 || n % 100 >= 20 ? 'de ' : ''}${many}`)

/**
 * Cardul „Interacțiuni pe postare” (decizia AQ): valoarea, variația și numărul de postări vin din `brand_social`.
 * Aici se alege doar textul notei. Fără câmp în răspuns, contractul e încălcat: cardul nu se sare în tăcere.
 */
function perPost(o: Record<string, unknown> | null | undefined): SocialKpi {
  const posts = num(o?.posts)
  const days = num(o?.maturity_days)
  if (!o || posts === null || days === null || !(METRIC_STATUSES as readonly string[]).includes(String(o.status))) throw new Error(CONTRACT)
  const value = num(o.value)
  const note = value === null ? `Nicio postare mai veche de ${plural(days, 'o zi', 'zile')}, cu interacțiuni raportate, în perioada aleasă.` : `${posts === 1 ? 'Dintr-o postare' : `Din ${plural(posts, 'o postare', 'postări')}`} mai ${posts === 1 ? 'veche' : 'vechi'} de ${plural(days, 'o zi', 'zile')}.`
  return { key: 'interactions_per_post', ...KPI_TEXT.interactions_per_post, note, value, change: num(o.change), status: o.status as SocialKpi['status'] }
}

const nullableNumber = (v: unknown): boolean => v === null || (v !== undefined && v !== '' && typeof v !== 'boolean' && typeof v !== 'object' && Number.isFinite(Number(v)))
const rpcMessage = (e: { code?: string }) => (e.code === '42501' ? 'Nu ai acces la acest spațiu de brand.' : 'Datele sociale nu au putut fi citite. Reîncearcă.')
const platformArg = (f: SocialFilters) => (f.platform && (SOCIAL_PLATFORMS as readonly string[]).includes(f.platform) ? f.platform : null)

function post(o: Record<string, unknown>): SocialPost {
  if (typeof o.id !== 'string' || typeof o.published_at !== 'string' || !(SOCIAL_PLATFORMS as readonly string[]).includes(String(o.platform))) throw new Error(CONTRACT)
  return {
    id: o.id,
    published_at: o.published_at,
    platform: o.platform as SocialPlatform,
    format: null,
    topic: null,
    label: null,
    excerpt: typeof o.excerpt === 'string' ? o.excerpt : '',
    permalink: typeof o.permalink === 'string' ? o.permalink : null,
    age_days: num(o.age_days) ?? 0,
    mature: o.mature === true,
    reach: num(o.reach),
    impressions: num(o.impressions),
    interactions: num(o.interactions),
  }
}

/**
 * Social din SQL (`brand_social`, SECURITY INVOKER, D-23): indicatorii și postările calculate pe server (regula 4).
 * Un singur apel per context și platformă; KPI-urile, postările și calendarul îl împart.
 */
export function createSupabaseSocial(client: DataClient): SocialProvider {
  const cache = new Map<string, Promise<ProviderResult<Report>>>()
  function report(ctx: QueryContext, f: SocialFilters): Promise<ProviderResult<Report>> {
    const key = [ctx.brandId, ctx.period.from, ctx.period.to, ctx.period.preset, f.platform ?? 'all'].join('|')
    let p = cache.get(key)
    if (!p) {
      p = (async () => {
        const { data, error } = await client.rpc('brand_social', {
          p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to, p_kind: serverPeriodKind(ctx.period.preset, ctx.comparison),
          p_platform: f.platform && (SOCIAL_PLATFORMS as readonly string[]).includes(f.platform) ? f.platform : null,
        })
        if (error) return failed<Report>(error.code === '42501' ? 'Nu ai acces la acest spațiu de brand.' : 'Datele sociale nu au putut fi citite. Reîncearcă.')
        const r = data as Report | null
        if (!r || typeof r.connected !== 'boolean') return failed<Report>(CONTRACT)
        if (!r.connected) return notConnected<Report>(NO_SOURCE)
        if (!Array.isArray(r.kpis) || !Array.isArray(r.posts)) return failed<Report>(CONTRACT)
        return ready(r)
      })()
      cache.set(key, p)
      void p.finally(() => setTimeout(() => cache.delete(key), 30_000))
    }
    return p
  }
  const guarded = async <T,>(r: ProviderResult<Report>, map: (d: Report) => T): Promise<ProviderResult<T>> => {
    if (r.kind !== 'ready') return r
    try {
      return ready(map(r.data))
    } catch {
      return failed(CONTRACT)
    }
  }

  return {
    async summary(ctx, f) {
      return guarded(await report(ctx, f), (d) => {
        const kpis = d.kpis.map(kpi)
        // Locul din machetă: după „Interacțiuni”, înainte de „Reach”.
        const at = kpis.findIndex((k) => k.key === 'reach')
        kpis.splice(at === -1 ? kpis.length : at, 0, perPost(d.interactions_per_post))
        return { kpis, imported_at: d.imported_at ?? '', data_as_of: d.data_as_of ?? '' }
      })
    },
    async posts(ctx, f) {
      return guarded(await report(ctx, f), (d) => d.posts.map(post))
    },
    async calendar(ctx, f) {
      return guarded(await report(ctx, f), (d) =>
        d.posts.map(post).map((p) => ({
          // Ziua publicării în Europe/Bucharest (regula 9).
          date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(p.published_at)),
          post_id: p.id,
          platform: p.platform,
          label: null,
          has_performance: p.interactions !== null || p.impressions !== null || p.reach !== null,
        })),
      )
    },
    groups: async () => notConnected(NO_FORMAT_TOPIC),

    // Săptămânile, suma pe conturi și golurile vin din `brand_social_followers`; `null` rămâne `null`, nu devine zero.
    async followers(ctx, f) {
      const { data, error } = await client.rpc('brand_social_followers', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to, p_platform: platformArg(f) })
      if (error) return failed(rpcMessage(error))
      const d = data as { connected?: boolean; weeks?: unknown; series?: unknown; data_as_of?: unknown } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected(NO_SOURCE)
      if (!Array.isArray(d.weeks) || !Array.isArray(d.series)) return failed(CONTRACT)
      if (!(d.data_as_of === null || (typeof d.data_as_of === 'string' && ISO_DATE.test(d.data_as_of)))) return failed(CONTRACT)
      const weeks: SocialFollowersWeek[] = []
      for (const w of d.weeks as Array<Record<string, unknown>>) {
        if (typeof w.week_start !== 'string' || typeof w.week_end !== 'string') return failed(CONTRACT)
        weeks.push({ week_start: w.week_start, week_end: w.week_end })
      }
      const series: SocialFollowersSeries[] = []
      for (const s of d.series as Array<Record<string, unknown>>) {
        const accounts = num(s.accounts)
        const v = s.values
        if (!(SOCIAL_PLATFORMS as readonly string[]).includes(String(s.platform)) || accounts === null || !nullableNumber(s.latest)) return failed(CONTRACT)
        // O valoare pe săptămână: o serie mai scurtă nu se completează cu zero.
        if (!Array.isArray(v) || v.length !== weeks.length || !v.every(nullableNumber)) return failed(CONTRACT)
        series.push({ platform: s.platform as SocialPlatform, accounts, latest: num(s.latest), values: v.map(num) })
      }
      return ready({ weeks, series, data_as_of: (d.data_as_of as string | null) ?? null })
    },

    // Fereastra de 90 de zile, pragurile și mediile vin din `brand_social_timing`; pagina nu trimite perioada.
    async timing(ctx, f) {
      const { data, error } = await client.rpc('brand_social_timing', { p_brand_id: ctx.brandId, p_platform: platformArg(f) })
      if (error) return failed(rpcMessage(error))
      const d = data as { connected?: boolean; window?: { start?: unknown; end?: unknown } | null; min_posts?: unknown; maturity_days?: unknown; posts?: unknown; outside_posts?: unknown; cells?: unknown } | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected(NO_SOURCE)
      const [min, days, posts, outside] = [num(d.min_posts), num(d.maturity_days), num(d.posts), num(d.outside_posts)]
      const from = d.window?.start
      const to = d.window?.end
      if (typeof from !== 'string' || typeof to !== 'string' || !ISO_DATE.test(from) || !ISO_DATE.test(to)) return failed(CONTRACT)
      if (min === null || days === null || posts === null || outside === null || !Array.isArray(d.cells)) return failed(CONTRACT)
      const cells: SocialTimingCell[] = []
      for (const c of d.cells as Array<Record<string, unknown>>) {
        const [weekday, slot, n] = [num(c.weekday), num(c.slot), num(c.posts)]
        if (weekday === null || !Number.isInteger(weekday) || weekday < 1 || weekday > 7) return failed(CONTRACT)
        if (slot === null || !Number.isInteger(slot) || slot < 0 || slot >= SOCIAL_TIMING_SLOTS.length) return failed(CONTRACT)
        if (n === null || !nullableNumber(c.interactions_per_post)) return failed(CONTRACT)
        cells.push({ weekday, slot, posts: n, interactions_per_post: num(c.interactions_per_post) })
      }
      return ready({ window: { from, to }, min_posts: min, maturity_days: days, posts, outside_posts: outside, cells })
    },
    // Planable Competitors (deciziile Y): aceleași valori ca rândurile „Social public” din matricea de Competiție.
    async competitors(ctx) {
      const { data, error } = await client.rpc('brand_social_competitors', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(error.code === '42501' ? 'Nu ai acces la acest spațiu de brand.' : CONTRACT)
      const d = data as { has_set?: boolean; connected?: boolean; items?: Array<Record<string, unknown>> } | null
      if (!d || typeof d.has_set !== 'boolean') return failed(CONTRACT)
      if (!d.has_set) return notConnected(NO_SET)
      if (d.connected === false) return notConnected(NO_COMPETITORS)
      if (!Array.isArray(d.items)) return failed(CONTRACT)
      const out: SocialCompetitor[] = []
      for (const i of d.items) {
        if (typeof i.label !== 'string' || typeof i.name !== 'string' || !(i.as_of === null || (typeof i.as_of === 'string' && ISO_DATE.test(i.as_of)))) return failed(CONTRACT)
        out.push({ label: i.label, name: i.name, posts_per_week: num(i.posts_per_week), followers: num(i.followers), public_interactions_per_post: num(i.public_interactions_per_post), as_of: (i.as_of as string | null) ?? null })
      }
      return ready(out)
    },
  }
}
