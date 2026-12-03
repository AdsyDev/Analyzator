import { COMPETITION_CHANNEL_KEYS, failed, METRIC_STATUSES, METRIC_UNITS, notConnected, ready, type CompetitionChannel, type CompetitionChannels, type CompetitionGap, type CompetitionMatrix, type CompetitionProvider, type CompetitionSetEntity, type CompetitorAd } from '../../contracts'
import { serverPeriodKind } from '../../lib/period'
import type { DataClient } from './dataClient'
import { QUERY_FAILED } from './dataClient'

const CONTRACT = 'Răspunsul serverului nu respectă contractul așteptat. Reîncearcă sau anunță echipa tehnică.'
const NO_SET = 'Brandul nu are încă un set de competitori în vigoare; comparațiile apar după configurarea lui.'
const DIMENSIONS = ['ai', 'seo', 'social', 'listening', 'ads']
const AD_FORMATS = ['text', 'image', 'video', 'unknown']
const NO_ADS = 'Reclamele competitorilor nu au fost încă colectate din biblioteca publică de reclame Google. Apar după prima colectare, pentru competitorii cu ID de advertiser configurat.'
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const dateOrNull = (v: unknown) => v === null || (typeof v === 'string' && ISO_DATE.test(v))
const countOrNull = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0)
const DIRECTIONS = ['higher_is_better', 'lower_is_better', 'neutral']
const rpcError = (e: { code?: string } | null) => (e?.code === '42501' ? 'Nu ai acces la acest spațiu de brand.' : QUERY_FAILED)
const CHANNEL_STATUSES = ['ok', 'partial', 'unavailable']
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
// Postgres dă `numeric` ca număr sau ca text; lipsa rămâne `null`, nu devine zero (regula 8).
const numericOrNull = (v: unknown): boolean => v === null || ((typeof v === 'number' || (typeof v === 'string' && v !== '')) && Number.isFinite(Number(v)))
const toNumber = (v: unknown): number | null => (v === null ? null : Number(v))
const textOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string'
const positiveInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1

/** Validează și normalizează răspunsul `brand_competition_channels`; orice abatere de la contract e eroare, nu lipsă. */
function parseChannels(d: Record<string, unknown>): CompetitionChannels | null {
  if (!positiveInt(d.set_version) || typeof d.effective_from !== 'string' || !ISO_DATE.test(d.effective_from) || typeof d.set_changed_in_period !== 'boolean') return null
  if (!Array.isArray(d.entities) || !Array.isArray(d.channels) || !isRecord(d.ai_trend)) return null
  const entities: CompetitionSetEntity[] = []
  for (const e of d.entities as unknown[]) {
    if (!isRecord(e) || typeof e.id !== 'string' || typeof e.name !== 'string' || typeof e.label !== 'string' || (e.kind !== 'brand' && e.kind !== 'competitor') || !dateOrNull(e.since ?? null)) return null
    entities.push({ id: e.id, name: e.name, label: e.label, kind: e.kind, since: (e.since as string | null | undefined) ?? null })
  }
  if (entities.filter((e) => e.kind === 'brand').length !== 1) return null
  const ids = new Set(entities.map((e) => e.id))

  const channels: CompetitionChannel[] = []
  for (const c of d.channels as unknown[]) {
    if (!isRecord(c) || !(COMPETITION_CHANNEL_KEYS as readonly unknown[]).includes(c.key) || !CHANNEL_STATUSES.includes(c.status as string)) return null
    if (!textOrNull(c.reason) || !dateOrNull(c.data_as_of ?? null) || !numericOrNull(c.total ?? null) || !isRecord(c.cells)) return null
    const cells: CompetitionChannel['cells'] = {}
    for (const [id, cell] of Object.entries(c.cells)) {
      if (!ids.has(id) || !isRecord(cell) || !numericOrNull(cell.value) || !numericOrNull(cell.share_pct) || typeof cell.included !== 'boolean' || !textOrNull(cell.reason)) return null
      cells[id] = { value: toNumber(cell.value), share_pct: toNumber(cell.share_pct), included: cell.included, reason: cell.reason }
    }
    let rank: CompetitionChannel['rank'] = null
    if (c.rank !== null && c.rank !== undefined) {
      if (!isRecord(c.rank) || !positiveInt(c.rank.position) || !positiveInt(c.rank.of) || c.rank.position > c.rank.of) return null
      rank = { position: c.rank.position, of: c.rank.of }
    }
    channels.push({ key: c.key as CompetitionChannel['key'], status: c.status as CompetitionChannel['status'], reason: c.reason, data_as_of: (c.data_as_of as string | null | undefined) ?? null, total: toNumber(c.total ?? null), cells, rank })
  }
  if (new Set(channels.map((c) => c.key)).size !== channels.length) return null

  const t = d.ai_trend
  if (!Array.isArray(t.collections) || !Array.isArray(t.series) || !t.collections.every((x) => typeof x === 'string' && ISO_DATE.test(x))) return null
  const series: CompetitionChannels['ai_trend']['series'] = []
  for (const s of t.series as unknown[]) {
    if (!isRecord(s) || typeof s.entity_id !== 'string' || !ids.has(s.entity_id) || !Array.isArray(s.values) || s.values.length !== t.collections.length || !s.values.every(numericOrNull)) return null
    series.push({ entity_id: s.entity_id, values: s.values.map(toNumber) })
  }
  return { entities, set_version: d.set_version, effective_from: d.effective_from, set_changed_in_period: d.set_changed_in_period, channels, ai_trend: { collections: t.collections as string[], series } }
}

/** Competiția din SQL (D-16): aceleași definiții și intervale pentru brand și competitori; N/A cu motiv, nu zero. */
export function createSupabaseCompetition(client: DataClient): CompetitionProvider {
  return {
    async matrix(ctx) {
      const { data, error } = await client.rpc('brand_competition', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to, p_kind: serverPeriodKind(ctx.period.preset, ctx.comparison) })
      if (error) return failed(rpcError(error))
      const d = data as (CompetitionMatrix & { has_set?: boolean }) | null
      if (!d || typeof d.has_set !== 'boolean') return failed(CONTRACT)
      if (!d.has_set) return notConnected(NO_SET)
      for (const g of d.groups ?? []) {
        if (!DIMENSIONS.includes(g.dimension)) return failed(CONTRACT)
        for (const r of g.rows) {
          if (!DIRECTIONS.includes(r.direction)) return failed(CONTRACT)
          for (const c of Object.values(r.cells)) {
            if (!(METRIC_STATUSES as readonly string[]).includes(c.status) || !(METRIC_UNITS as readonly string[]).includes(c.unit)) return failed(CONTRACT)
            c.value = c.value === null || c.value === undefined ? null : Number(c.value)
          }
        }
      }
      const { has_set: _h, ...matrix } = d
      return ready(matrix as CompetitionMatrix)
    },

    async channels(ctx) {
      const { data, error } = await client.rpc('brand_competition_channels', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      if (!isRecord(data) || typeof data.has_set !== 'boolean') return failed(CONTRACT)
      if (!data.has_set) return notConnected(NO_SET)
      const parsed = parseChannels(data)
      return parsed ? ready(parsed) : failed(CONTRACT)
    },

    async gaps(ctx) {
      const { data, error } = await client.rpc('brand_competition_gaps', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = data as { has_set?: boolean; connected?: boolean; gaps?: CompetitionGap[] } | null
      if (!d || typeof d.has_set !== 'boolean') return failed(CONTRACT)
      if (!d.has_set) return notConnected(NO_SET)
      if (d.connected === false) return notConnected('Răspunsurile AI nu sunt încă colectate pentru acest brand.')
      if (!Array.isArray(d.gaps)) return failed(CONTRACT)
      return ready(d.gaps)
    },

    async ads(ctx, { page, page_size }) {
      const { data, error } = await client.rpc('brand_competitor_ads', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to, p_limit: page_size, p_offset: (page - 1) * page_size })
      if (error) return failed(rpcError(error))
      const d = data as { has_set?: boolean; connected?: boolean; total?: number; items?: CompetitorAd[]; data_as_of?: string | null } | null
      if (!d || typeof d.has_set !== 'boolean') return failed(CONTRACT)
      if (!d.has_set) return notConnected(NO_SET)
      if (d.connected === false) return notConnected(NO_ADS)
      if (!Array.isArray(d.items) || typeof d.total !== 'number' || !dateOrNull(d.data_as_of ?? null)) return failed(CONTRACT)
      for (const a of d.items) {
        if (typeof a.id !== 'string' || typeof a.ad_id !== 'string' || typeof a.competitor_label !== 'string' || !AD_FORMATS.includes(a.format)) return failed(CONTRACT)
        if (!dateOrNull(a.first_shown) || !dateOrNull(a.last_shown) || !countOrNull(a.times_shown_lower) || !countOrNull(a.times_shown_upper)) return failed(CONTRACT)
        // Linkul se deschide în pagina clientului: doar spre Ads Transparency Center, altfel nu se afișează.
        if (a.source_url !== null && !/^https:\/\/adstransparency\.google\.com\//.test(a.source_url)) a.source_url = null
      }
      return ready({ items: d.items, total: d.total, page, page_size, data_as_of: d.data_as_of ?? null })
    },
  }
}
