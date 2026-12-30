import {
  AI_ENGINES,
  failed,
  METRIC_STATUSES,
  notConnected,
  ready,
  type AiAnswerDetail,
  type AiAnswerSummary,
  type AiCited,
  type AiCitedSource,
  type AiCitedType,
  type AiDomainRow,
  type AiDomainTypes,
  DOMAIN_TYPE_ORIGINS,
  DOMAIN_TYPES,
  type DomainType,
  type DomainTypeOrigin,
  type AiEngineStat,
  type AiEngineTrend,
  type AiTopicMatrix,
  type AiVisibilityProvider,
  type Page,
  type ProviderResult,
} from '../../contracts'
import { serverPeriodKind } from '../../lib/period'
import type { DataClient } from './dataClient'
import { QUERY_FAILED } from './dataClient'

const CONTRACT = 'Răspunsul serverului nu respectă contractul așteptat. Reîncearcă sau anunță echipa tehnică.'
const NO_SOURCE = 'Răspunsurile AI nu sunt încă colectate pentru acest brand.'
const OUTCOMES = ['recommended', 'mentioned', 'not_mentioned', 'refused', 'error', 'not_collected']
const isEngine = (v: unknown) => (AI_ENGINES as readonly string[]).includes(String(v))
const isStatus = (v: unknown) => (METRIC_STATUSES as readonly string[]).includes(String(v))
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null)

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const isShare = (v: unknown): v is number | null => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100)
const isDelta = (v: unknown): v is number | null => v === null || (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 100)
const isIsoDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isType = (v: unknown): v is DomainType => (DOMAIN_TYPES as readonly unknown[]).includes(v)
const isOrigin = (v: unknown): v is DomainTypeOrigin => (DOMAIN_TYPE_ORIGINS as readonly unknown[]).includes(v)
/** Tipul și originea vin împreună: un domeniu neclasificat nu are origine, unul clasificat are. */
const typed = (r: Record<string, unknown>): { type: DomainType | null; type_origin: DomainTypeOrigin | null } | null => {
  if (r.type === null && r.type_origin === null) return { type: null, type_origin: null }
  return isType(r.type) && isOrigin(r.type_origin) ? { type: r.type, type_origin: r.type_origin } : null
}
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Validează răspunsul `brand_ai_cited_sources`; orice abatere e eroare de contract, nu lipsă și nu zero. */
export function parseCited(d: Record<string, unknown>): AiCited | null {
  const c = d.comparison
  if (!isCount(d.valid_answers) || !isCount(d.domains_total) || !isCount(d.citations_total)) return null
  if (!isRecord(c) || !isIsoDate(c.start) || !isIsoDate(c.end) || !isCount(c.valid_answers)) return null
  if (!Array.isArray(d.sources) || !Array.isArray(d.types)) return null
  const sources: AiCitedSource[] = []
  for (const s of d.sources as unknown[]) {
    if (!isRecord(s) || typeof s.domain !== 'string' || s.domain === '' || !isCount(s.count) || !isShare(s.share) || !isDelta(s.delta_pp)) return null
    const t = typed(s)
    if (!t) return null
    sources.push({ domain: s.domain, ...t, count: s.count, share: s.share, delta_pp: s.delta_pp })
  }
  const types: AiCitedType[] = []
  for (const t of d.types as unknown[]) {
    if (!isRecord(t) || !(isType(t.type) || t.type === 'unclassified') || !isCount(t.domains) || !isCount(t.citations) || !isShare(t.share)) return null
    types.push({ type: t.type, domains: t.domains, citations: t.citations, share: t.share })
  }
  // Inelul și totalul spun același lucru: fiecare tip o singură dată, iar citările lor dau totalul.
  if (new Set(types.map((t) => t.type)).size !== types.length || types.length !== DOMAIN_TYPES.length + 1) return null
  if (types.reduce((n, t) => n + t.citations, 0) !== d.citations_total || types.reduce((n, t) => n + t.domains, 0) !== d.domains_total) return null
  return { valid_answers: d.valid_answers, comparison: { start: c.start, end: c.end, valid_answers: c.valid_answers }, domains_total: d.domains_total, citations_total: d.citations_total, sources, types }
}

/** Validează răspunsul `brand_ai_domain_types`. */
export function parseDomainTypes(d: Record<string, unknown>): AiDomainTypes | null {
  if (typeof d.can_edit !== 'boolean' || !isCount(d.domains_total) || !isCount(d.domains_unclassified) || !isCount(d.citations_total) || !isCount(d.citations_unclassified)) return null
  if (d.domains_unclassified > d.domains_total || d.citations_unclassified > d.citations_total || !Array.isArray(d.domains)) return null
  const domains: AiDomainRow[] = []
  for (const r of d.domains as unknown[]) {
    if (!isRecord(r) || typeof r.domain !== 'string' || r.domain === '' || !isCount(r.citations) || !isCount(r.answers)) return null
    if (!(r.manual_type === null || isType(r.manual_type)) || !(r.last_cited_on === null || isIsoDate(r.last_cited_on))) return null
    const t = typed(r)
    if (!t) return null
    domains.push({ domain: r.domain, ...t, manual_type: r.manual_type, citations: r.citations, answers: r.answers, last_cited_on: r.last_cited_on })
  }
  return { can_edit: d.can_edit, domains_total: d.domains_total, domains_unclassified: d.domains_unclassified, citations_total: d.citations_total, citations_unclassified: d.citations_unclassified, domains }
}

/**
 * AI Visibility din SQL (D-15): RPC INVOKER pe răspunsurile AI colectate. Ratele, numărătorii și numitorii vin de la
 * server, ca rata să se poată reface din răspunsurile afișate (spec cap. 13).
 */
export function createSupabaseAi(client: DataClient): AiVisibilityProvider {
  async function call<T>(fn: string, args: Record<string, unknown>, pick: (d: Record<string, unknown>) => T | null): Promise<ProviderResult<T>> {
    const { data, error } = await client.rpc(fn, args)
    if (error) return failed(error.code === '42501' ? 'Nu ai acces la acest spațiu de brand.' : QUERY_FAILED)
    const d = data as Record<string, unknown> | null
    if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
    if (!d.connected) return notConnected(NO_SOURCE)
    const out = pick(d)
    return out === null ? failed(CONTRACT) : ready(out)
  }
  const base = (ctx: { brandId: string; period: { from: string; to: string } }) => ({ p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })

  return {
    async groups(brandId) {
      const { data, error } = await client.from('keyword_groups').select('name').eq('brand_id', brandId).order('name').limit(2000)
      if (error) return failed(QUERY_FAILED)
      return ready([...new Set(((data ?? []) as Array<{ name: string | null }>).map((g) => g.name).filter((n): n is string => !!n))])
    },

    engines: (ctx, f) =>
      call('brand_ai_engines', { ...base(ctx), p_kind: serverPeriodKind(ctx.period.preset, ctx.comparison), p_group: f.group }, (d) => {
        const list = d.engines as Array<Record<string, unknown>>
        if (!Array.isArray(list) || list.some((e) => !isEngine(e.engine) || !isStatus(e.status))) return null
        return list.map<AiEngineStat>((e) => ({
          engine: e.engine as AiEngineStat['engine'], mention_rate: num(e.mention_rate), delta_pp: num(e.delta_pp),
          valid_answers: Number(e.valid_answers), total_answers: Number(e.total_answers), status: e.status as AiEngineStat['status'],
        }))
      }),

    trends: (ctx, f) =>
      call('brand_ai_trends', { ...base(ctx), p_engine: f.engine, p_group: f.group }, (d) => {
        const list = d.trends as Array<Record<string, unknown>>
        if (!Array.isArray(list) || list.some((t) => !isEngine(t.engine) || !isStatus(t.status) || !Array.isArray(t.points))) return null
        return list.map<AiEngineTrend>((t) => ({
          engine: t.engine as AiEngineTrend['engine'], status: t.status as AiEngineTrend['status'],
          points: (t.points as Array<{ date: string; value: unknown }>).map((p) => ({ date: p.date, value: num(p.value) })),
        }))
      }),

    topicMatrix: (ctx, f) =>
      call('brand_ai_topic_matrix', { ...base(ctx), p_engine: f.engine, p_group: f.group }, (d) => {
        if (!Array.isArray(d.entities) || !Array.isArray(d.topics) || typeof d.cells !== 'object') return null
        const cells = d.cells as Record<string, Record<string, Record<string, unknown>>>
        for (const row of Object.values(cells)) for (const c of Object.values(row)) if (!isStatus(c.status)) return null
        return {
          entities: d.entities as AiTopicMatrix['entities'],
          topics: (d.topics as Array<Record<string, unknown>>).map((t) => ({ topic: String(t.topic), group: String(t.group), n: Number(t.n), coverage: num(t.coverage) })),
          cells: Object.fromEntries(Object.entries(cells).map(([topic, row]) => [topic, Object.fromEntries(Object.entries(row).map(([id, c]) => [id, {
            value: num(c.value), numerator: num(c.numerator), denominator: num(c.denominator), status: c.status as AiTopicMatrix['cells'][string][string]['status'],
          }]))])),
        }
      }),

    citedSources: (ctx, f) =>
      call('brand_ai_cited_sources', { ...base(ctx), p_engine: f.engine, p_group: f.group, p_kind: serverPeriodKind(ctx.period.preset, ctx.comparison) }, parseCited),

    async domainTypes(brandId) {
      const { data, error } = await client.rpc('brand_ai_domain_types', { p_brand_id: brandId })
      if (error) return failed(error.code === '42501' ? 'Clasificarea domeniilor este disponibilă doar echipei Analyzator cu acces la acest brand.' : QUERY_FAILED)
      const d = data as Record<string, unknown> | null
      if (!d || typeof d.connected !== 'boolean') return failed(CONTRACT)
      if (!d.connected) return notConnected(NO_SOURCE)
      const out = parseDomainTypes(d)
      return out === null ? failed(CONTRACT) : ready(out)
    },

    async setDomainType(brand, domain, type) {
      const DENIED = 'Doar administratorul agenției și strategistul pot clasifica domeniile.'
      const FAILED = 'Clasificarea nu a putut fi salvată. Reîncearcă.'
      const row = () => client.from('domain_types')
      if (type === null) {
        const { error } = await row().delete().eq('tenant_id', brand.tenant_id).eq('brand_id', brand.id).eq('domain', domain)
        return error ? failed(error.code === '42501' ? DENIED : FAILED) : ready(null)
      }
      const user = (await client.auth.getSession()).data.session?.user.id ?? null
      if (!user) return failed('Sesiunea a expirat. Autentifică-te din nou.')
      const inserted = await row().insert({ tenant_id: brand.tenant_id, brand_id: brand.id, domain, type, created_by: user })
      if (!inserted.error) return ready(null)
      // Domeniul are deja un tip dat de agenție: se schimbă tipul rândului existent.
      if (inserted.error.code !== '23505') return failed(inserted.error.code === '42501' ? DENIED : FAILED)
      const { error } = await row().update({ type }).eq('tenant_id', brand.tenant_id).eq('brand_id', brand.id).eq('domain', domain)
      return error ? failed(error.code === '42501' ? DENIED : FAILED) : ready(null)
    },

    answers: (ctx, f, page) =>
      call('brand_ai_answers', { ...base(ctx), p_engine: f.engine, p_group: f.group, p_page: page.page, p_page_size: page.page_size }, (d) => {
        const items = d.items as Array<Record<string, unknown>>
        if (!Array.isArray(items) || items.some((i) => !isEngine(i.engine) || !OUTCOMES.includes(String(i.outcome)))) return null
        return { items: items as unknown as AiAnswerSummary[], total: Number(d.total), page: Number(d.page), page_size: Number(d.page_size) } satisfies Page<AiAnswerSummary>
      }),

    async answer(brandId, id) {
      const { data, error } = await client.rpc('brand_ai_answer', { p_brand_id: brandId, p_answer_id: id })
      if (error) return failed(error.code === '42501' ? 'Nu ai acces la acest spațiu de brand.' : QUERY_FAILED)
      if (data === null) return failed('Răspunsul nu există în acest brand.')
      const d = data as AiAnswerDetail
      if (!isEngine(d.engine) || !OUTCOMES.includes(d.outcome) || !Array.isArray(d.segments) || !Array.isArray(d.citations)) return failed(CONTRACT)
      return ready(d)
    },
  }
}
