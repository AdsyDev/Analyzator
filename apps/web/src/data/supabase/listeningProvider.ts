import {
  failed,
  INSIGHT_STATUSES,
  MENTION_SOURCE_TYPES,
  notConnected,
  ready,
  type Insight,
  type InsightsProvider,
  type ListeningOverview,
  type Mention,
  type MentionPage,
  type MentionPlatformCount,
  type MentionReviewSummary,
  type MentionSourceType,
  type MentionSourceTypes,
  type MentionsProvider,
  type Page,
  type PvFlag,
  type PvLogEntry,
  type PvSnapshot,
  type SentimentDistribution,
} from '../../contracts'
import type { DataClient } from './dataClient'
import { QUERY_FAILED } from './dataClient'
import { parseActionBoard, parseAnnotations, parseInsightsSummary, teamRole } from './parsePortfolio'
import { todayBucharest } from '../../lib/period'

const CONTRACT = 'Răspunsul serverului nu respectă contractul așteptat. Reîncearcă sau anunță echipa tehnică.'
const NO_LISTENING = 'Mențiunile nu sunt încă colectate pentru acest brand.'
const short = (id: string) => `utilizator ${id.slice(0, 8)}`
const rpcError = (e: { code?: string } | null) => (e?.code === '42501' ? 'Nu ai acces la acest spațiu de brand.' : QUERY_FAILED)
const PV_STATUS: Record<string, PvFlag['status']> = { open: 'pending', notified: 'notified', transmitted: 'acknowledged', closed: 'acknowledged' }

async function currentUser(client: DataClient): Promise<string | null> {
  const { data } = await client.auth.getSession()
  return data.session?.user.id ?? null
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isNumOrNull = (v: unknown) => v === null || isNum(v)

/**
 * Forma răspunsului `brand_listening_overview`: seriile au câte o valoare pe zi, numerele sunt numere sau `null` (lipsă), nu
 * text. Un răspuns care nu respectă forma e eroare de contract, nu date parțiale.
 */
function isOverview(d: unknown): d is ListeningOverview & { connected?: boolean } {
  if (!d || typeof d !== 'object') return false
  const o = d as Record<string, unknown>
  const days = o.days
  if (!Array.isArray(days) || !days.every((x) => typeof x === 'string')) return false
  const n = days.length
  const series = (v: unknown) => Array.isArray(v) && v.length === n && v.every(isNumOrNull)
  if (!isNum(o.total) || !series(o.series)) return false
  if (!Array.isArray(o.platforms) || !o.platforms.every((p) => p && typeof p.platform === 'string' && isNum(p.mentions) && series(p.values))) return false
  const s = o.auto_sentiment as Record<string, unknown> | null
  if (!s || !isNum(s.total) || !isNum(s.positive) || !isNum(s.neutral) || !isNum(s.negative) || !isNumOrNull(s.net)) return false
  const e = o.engagement as Record<string, unknown> | null
  if (!e || !isNumOrNull(e.value) || !isNum(e.mentions_with_value)) return false
  if (!Array.isArray(o.top_voices) || !Array.isArray(o.topics)) return false
  const c = o.competition as Record<string, unknown> | null
  if (c !== null && (typeof c !== 'object' || !Array.isArray(c.entities) || !Array.isArray(c.platforms))) return false
  return true
}

const isCount = (v: unknown): v is number => isNum(v) && Number.isInteger(v) && v >= 0

/**
 * Forma răspunsului `brand_mention_review_summary` (decizia BE). Numărătorile sunt întregi, cele două părți se adună la total,
 * iar mediana există exact atunci când e ceva de măsurat. Orice altceva e eroare de contract, nu un card cu valori parțiale.
 */
export function parseReviewSummary(d: unknown): (MentionReviewSummary & { connected: boolean }) | null {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null
  const o = d as Record<string, unknown>
  if (typeof o.can_review !== 'boolean' || typeof o.connected !== 'boolean') return null
  if (!isCount(o.reviewed) || !isCount(o.measured) || !isCount(o.unmeasured) || o.measured + o.unmeasured !== o.reviewed) return null
  const m = o.median_seconds
  if (o.measured === 0 ? m !== null : !(isNum(m) && m >= 0)) return null
  return { connected: o.connected, can_review: o.can_review, reviewed: o.reviewed, measured: o.measured, unmeasured: o.unmeasured, median_seconds: m as number | null }
}

/**
 * Forma răspunsului `brand_mention_source_types` (decizia BF): tipuri cunoscute, fără dubluri, fiecare cu cel puțin o
 * mențiune; mențiunile și cele fără conținut se adună la totaluri. Orice altceva e eroare de contract.
 */
export function parseSourceTypes(d: unknown): MentionSourceTypes | { connected: false } | null {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null
  const o = d as Record<string, unknown>
  if (o.connected === false) return { connected: false }
  if (o.connected !== true || !isCount(o.total) || !isCount(o.without_content) || o.without_content > o.total || !Array.isArray(o.types)) return null
  const seen = new Set<string>()
  const types: MentionSourceTypes['types'] = []
  for (const t of o.types as unknown[]) {
    if (!t || typeof t !== 'object') return null
    const r = t as Record<string, unknown>
    if (typeof r.type !== 'string' || !(MENTION_SOURCE_TYPES as readonly string[]).includes(r.type) || seen.has(r.type)) return null
    if (!isCount(r.mentions) || r.mentions === 0 || !isCount(r.without_content) || r.without_content > r.mentions) return null
    if (!isNum(r.share_pct) || r.share_pct < 0 || r.share_pct > 100) return null
    seen.add(r.type)
    types.push({ type: r.type as MentionSourceType, mentions: r.mentions, share_pct: r.share_pct, without_content: r.without_content })
  }
  if (types.reduce((n, t) => n + t.mentions, 0) !== o.total || types.reduce((n, t) => n + t.without_content, 0) !== o.without_content) return null
  return { total: o.total, without_content: o.without_content, types }
}

/** Mesajele triggerului de revizuire ajung la utilizator; orice altă eroare primește un text general. */
function reviewError(e: { code?: string; message?: string } | null): string {
  if (e?.code === 'P0002') return 'Mențiunea nu mai există. Reîncarcă lista.'
  return writeError(e, 'Eticheta nu a putut fi salvată. Reîncearcă.')
}

/** Numărul de mențiuni pe platformă, cum îl trimite `brand_mentions`; un server mai vechi nu îl trimite (listă goală). */
function parsePlatforms(v: unknown): MentionPlatformCount[] {
  if (!Array.isArray(v)) return []
  return (v as Array<{ platform?: unknown; total?: unknown }>).flatMap((p) =>
    p && typeof p.platform === 'string' && p.platform !== '' && typeof p.total === 'number' ? [{ platform: p.platform, total: p.total }] : [],
  )
}

/** Listening (mențiuni și farmacovigilență) prin sesiunea utilizatorului: RPC INVOKER și tabele cu RLS (D-13). */
export function createSupabaseMentions(client: DataClient): MentionsProvider {
  return {
    async list(ctx, q) {
      const { data, error } = await client.rpc('brand_mentions', {
        p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to,
        p_sentiment: q.sentiment, p_source: q.source, p_page: q.page, p_page_size: q.page_size, p_author: q.author ?? 'all',
        // Implicit serverul arată doar româna (deciziile AC); „toate limbile” se cere explicit.
        ...(q.language === 'all' ? { p_language: 'all' } : {}),
      })
      if (error) return failed(rpcError(error))
      const d = data as (Page<Mention> & { without_content?: unknown; other_language?: unknown; platforms?: unknown }) | null
      if (!d || !Array.isArray(d.items) || typeof d.total !== 'number') return failed(CONTRACT)
      // Un server mai vechi nu trimite câmpurile: atunci nu există mențiuni fără conținut sau în altă limbă de raportat.
      const page: MentionPage = {
        items: d.items, total: d.total, page: d.page, page_size: d.page_size,
        without_content: typeof d.without_content === 'number' ? d.without_content : 0,
        other_language: typeof d.other_language === 'number' ? d.other_language : 0,
        platforms: parsePlatforms(d.platforms),
      }
      if (d.total === 0 && q.page === 1 && !q.sentiment && !q.source && !q.author && !q.language) {
        const s = await this.sentiment(ctx)
        if (s.kind === 'not_connected') return s
      }
      return ready(page)
    },

    async sentiment(ctx) {
      const { data, error } = await client.rpc('brand_mention_sentiment', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = data as (SentimentDistribution & { connected?: boolean }) | null
      if (!d || typeof d.total !== 'number' || typeof d.owned_excluded !== 'number') return failed(CONTRACT)
      if (d.connected === false) return notConnected(NO_LISTENING)
      const { connected: _c, ...dist } = d
      return ready({
        ...dist,
        without_content: typeof dist.without_content === 'number' ? dist.without_content : 0,
        other_language: typeof dist.other_language === 'number' ? dist.other_language : 0,
      } as SentimentDistribution)
    },

    async overview(ctx) {
      const { data, error } = await client.rpc('brand_listening_overview', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = data as (ListeningOverview & { connected?: boolean }) | null
      if (!isOverview(d)) return failed(CONTRACT)
      if (d.connected === false) return notConnected(NO_LISTENING)
      const { connected: _c, ...overview } = d
      return ready(overview as ListeningOverview)
    },

    // Lista o dă serverul (`brand_mention_platforms`, decizia CC): o citire directă a tabelului e tăiată de API la 1000 de
    // rânduri, deci la un brand cu multe mențiuni ieșea incompletă.
    async sources(brandId) {
      const { data, error } = await client.rpc('brand_mention_platforms', { p_brand_id: brandId })
      if (error) return failed(rpcError(error))
      if (!Array.isArray(data)) return failed(CONTRACT)
      return ready((data as unknown[]).filter((s): s is string => typeof s === 'string' && s !== ''))
    },

    async sourceTypes(ctx) {
      const { data, error } = await client.rpc('brand_mention_source_types', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = parseSourceTypes(data)
      if (!d) return failed(CONTRACT)
      return 'connected' in d ? notConnected(NO_LISTENING) : ready(d)
    },

    async reviewSummary(ctx) {
      const { data, error } = await client.rpc('brand_mention_review_summary', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      const d = parseReviewSummary(data)
      if (!d) return failed(CONTRACT)
      if (!d.connected) return notConnected(NO_LISTENING)
      const { connected: _c, ...summary } = d
      return ready(summary)
    },

    async review(brandId, mentionId, sentiment) {
      // Clientul, autorul și momentul le pune serverul (triggerul jurnalului); de aici pleacă doar brandul, mențiunea și eticheta.
      const { error } = await client.from('mention_reviews').insert({ brand_id: brandId, mention_native_id: mentionId, sentiment })
      return error ? failed(reviewError(error)) : ready(null)
    },

    async pvLog(ctx) {
      const { data, error } = await client
        .from('pv_flags')
        .select('id, entity_type, entity_ref, flagged_at, flagged_by, text_snapshot, link, status')
        .eq('brand_id', ctx.brandId)
        .order('flagged_at', { ascending: false })
        .limit(500)
      if (error) return failed(error.code === '42501' ? 'Jurnalul de farmacovigilență e disponibil doar administratorilor agenției.' : QUERY_FAILED)
      const rows = (data ?? []) as Array<{ id: string; entity_type: string; entity_ref: string; flagged_at: string; flagged_by: string; text_snapshot: string; link: string | null; status: string }>
      return ready(
        rows
          .filter((r) => {
            const day = todayBucharest(new Date(r.flagged_at))
            return day >= ctx.period.from && day <= ctx.period.to
          })
          .map<PvLogEntry>((r) => ({
            id: r.id,
            item: { kind: r.entity_type === 'ai_answer' ? 'ai_answer' : 'mention', id: r.entity_ref },
            flagged_at: r.flagged_at,
            user: short(r.flagged_by),
            excerpt: r.text_snapshot.slice(0, 280),
            link: r.link,
            notified: r.status !== 'open',
            // Destinatarii se rezolvă la trimitere (B7-11); jurnalul de notificări e în pv_notifications.
            notified_to: [],
            status: PV_STATUS[r.status] ?? 'pending',
          })),
      )
    },

    async pvPreview(brandId, item) {
      const me = await currentUser(client)
      if (!me) return failed('Sesiunea a expirat. Autentifică-te din nou.')
      let text: string | null = null
      let link: string | null = null
      if (item.kind === 'mention') {
        const { data, error } = await client.from('mentions').select('text, url').eq('brand_id', brandId).eq('native_id', item.id).maybeSingle()
        if (error) return failed(QUERY_FAILED)
        const m = data as { text: string | null; url: string | null } | null
        if (!m) return failed('Mențiunea nu există în acest brand.')
        text = m.text || '(mențiune fără text în sursă)'
        link = m.url
      } else {
        const { data, error } = await client.from('ai_answers').select('content').eq('brand_id', brandId).eq('id', item.id).maybeSingle()
        if (error) return failed(QUERY_FAILED)
        const a = data as { content: string | null } | null
        if (!a) return failed('Răspunsul AI nu există în acest brand.')
        text = a.content || '(răspuns fără conținut text)'
      }
      // Contactele PV sunt vizibile doar agency_admin; ceilalți văd că notificarea pleacă spre contactele configurate.
      const contacts = await client.from('pv_contacts').select('email').eq('active', true)
      const notify = contacts.error ? [] : ((contacts.data ?? []) as Array<{ email: string }>).map((c) => c.email)
      const snapshot: PvSnapshot = { item, at: new Date().toISOString(), user: short(me), link, text, notify: notify.length ? notify : ['contactele de farmacovigilență ale clientului'] }
      return ready(snapshot)
    },

    async pvFlag(brandId, item) {
      // Textul și linkul le completează serverul din înregistrare (trigger pv_flags_before_insert); nu se trimit din UI.
      const { data, error } = await client
        .from('pv_flags')
        .insert({ brand_id: brandId, entity_type: item.kind, entity_ref: item.id, text_snapshot: '-' })
        .select('id, entity_type, entity_ref, flagged_at, flagged_by, status')
        .single()
      if (error) return failed(error.code === '42501' ? 'Doar echipa Analyzator poate marca pentru farmacovigilență.' : 'Marcarea nu a reușit. Reîncearcă.')
      const r = data as { id: string; entity_ref: string; flagged_at: string; flagged_by: string; status: string }
      if (typeof r?.flagged_by !== 'string' || typeof r.flagged_at !== 'string') return failed(CONTRACT)
      return ready<PvFlag>({ id: r.id, item: { kind: item.kind, id: r.entity_ref }, flagged_at: r.flagged_at, flagged_by: short(r.flagged_by), notified: false, status: PV_STATUS[r.status] ?? 'pending' })
    },
  }
}

/**
 * Mesajul unei scrieri refuzate. Triggerele analizelor ridică erori cu text în română scris de noi (de ex. ce
 * lipsește la trimiterea în review): acela se arată. Orice altceva (constrângeri, nume de tabele) rămâne generic.
 */
function writeError(e: { code?: string; message?: string } | null, fallback: string): string {
  if (e?.code === '42501' && !e.message) return 'Nu ai dreptul să faci această modificare.'
  const m = e?.message ?? ''
  const ours = ['22023', '23514', '42501', '23505', '40001'].includes(e?.code ?? '') && m !== '' && !/violates|constraint|relation|column|permission denied|row-level|syntax|duplicate key/i.test(m)
  if (ours) return m.endsWith('.') ? m : `${m}.`
  return e?.code === '42501' ? 'Nu ai dreptul să faci această modificare.' : fallback
}

/** Metricile de poziții (chei `seomonitor_*`, păstrate din istoric) cer un device la îngheț (B7-5); ca pe carduri, implicit desktop. */
const evidenceOptions = (key: string) => (key.startsWith('seomonitor_') ? { device: 'desktop' } : {})

/**
 * Analizele brandului. Citirea: `brand_insights` (INVOKER), deci clientul primește doar ce permite RLS (publicate).
 * Scrierea: direct în tabele, prin sesiunea utilizatorului. RLS și triggerele din `insights_pv` verifică rolul și
 * regulile; statusul se schimbă doar prin jurnalele de tranziții (B7-1).
 */
export function createSupabaseInsights(client: DataClient): InsightsProvider {
  return {
    async list(ctx) {
      const { data, error } = await client.rpc('brand_insights', { p_brand_id: ctx.brandId, p_start: ctx.period.from, p_end: ctx.period.to })
      if (error) return failed(rpcError(error))
      if (!Array.isArray(data)) return failed(CONTRACT)
      const list = data as Insight[]
      if (list.some((i) => !(INSIGHT_STATUSES as readonly string[]).includes(i.status) || !Array.isArray(i.evidence) || !Array.isArray(i.actions))) return failed(CONTRACT)
      return ready(list.map((i) => ({ ...i, author: { ...i.author, role: teamRole(i.author.role) }, actions: i.actions.map((a) => ({ ...a, owner: { ...a.owner, role: teamRole(a.owner.role) } })) })))
    },

    async summary(brandId) {
      const { data, error } = await client.rpc('brand_insights_summary', { p_brand_id: brandId })
      if (error) return failed(rpcError(error))
      const parsed = parseInsightsSummary(data)
      return parsed ? ready(parsed) : failed(CONTRACT)
    },

    async saveDraft(brand, id, draft) {
      const fields = { title: draft.title.trim(), period_start: draft.period.from, period_end: draft.period.to, period_kind: 'custom', summary: draft.summary.trim(), interpretation: draft.interpretation.trim(), limits: draft.limits.trim() }
      let insightId = id
      if (insightId === null) {
        const me = await currentUser(client)
        if (!me) return failed('Sesiunea a expirat. Autentifică-te din nou.')
        const { data, error } = await client.from('insights').insert({ tenant_id: brand.tenant_id, brand_id: brand.id, author_id: me, ...fields }).select('id').single()
        if (error) return failed(writeError(error, 'Ciorna nu a putut fi creată. Reîncearcă.'))
        insightId = (data as { id?: string } | null)?.id ?? null
        if (!insightId) return failed(CONTRACT)
      } else {
        const { error } = await client.from('insights').update(fields).eq('id', insightId).eq('brand_id', brand.id)
        if (error) return failed(writeError(error, 'Ciorna nu a putut fi salvată. Reîncearcă.'))
      }

      // Dovezile: se adaugă ce lipsește și se scoate ce nu mai e bifat; restul rămâne neatins.
      const existing = await client.from('evidence_links').select('id, metric_key').eq('insight_id', insightId).eq('kind', 'metric')
      if (existing.error) return failed(writeError(existing.error, 'Dovezile nu au putut fi citite.'))
      const links = (existing.data ?? []) as unknown as Array<{ id: string; metric_key: string }>
      const wanted = [...new Set(draft.evidence_keys)]
      const drop = links.filter((l) => !wanted.includes(l.metric_key)).map((l) => l.id)
      const add = wanted.filter((k) => !links.some((l) => l.metric_key === k))
      if (drop.length > 0) {
        const { error } = await client.from('evidence_links').delete().in('id', drop)
        if (error) return failed(writeError(error, 'Dovezile nu au putut fi actualizate.'))
      }
      if (add.length > 0) {
        const { error } = await client.from('evidence_links').insert(add.map((k) => ({ tenant_id: brand.tenant_id, brand_id: brand.id, insight_id: insightId, kind: 'metric', metric_key: k, options: evidenceOptions(k) })))
        if (error) return failed(writeError(error, 'Dovezile nu au putut fi actualizate.'))
      }
      return ready({ id: insightId })
    },

    async deleteDraft(id) {
      const { error } = await client.from('insights').delete().eq('id', id)
      return error ? failed(writeError(error, 'Ciorna nu a putut fi ștearsă.')) : ready(null)
    },

    async transition(id, to, reason) {
      const { error } = await client.from('insight_transitions').insert({ insight_id: id, to_status: to, reason: reason?.trim() || null })
      return error ? failed(writeError(error, 'Statusul analizei nu a putut fi schimbat. Reîncearcă.')) : ready(null)
    },

    async supersede(brand, insight) {
      const me = await currentUser(client)
      if (!me) return failed('Sesiunea a expirat. Autentifică-te din nou.')
      // Versiunea, dovezile și recomandările le pune serverul (triggerele din `insights_pv`); de aici pleacă doar textele.
      const { data, error } = await client
        .from('insights')
        .insert({
          tenant_id: brand.tenant_id, brand_id: brand.id, author_id: me, supersedes_id: insight.id, title: insight.title,
          period_start: insight.period.from, period_end: insight.period.to, period_kind: 'custom',
          summary: insight.summary, interpretation: insight.interpretation ?? '', limits: insight.limits ?? '',
        })
        .select('id')
        .single()
      if (error) return failed(writeError(error, 'Versiunea nouă nu a putut fi creată. Reîncearcă.'))
      const id = (data as { id?: string } | null)?.id
      return id ? ready({ id }) : failed(CONTRACT)
    },

    async addRecommendation(brand, insightId, rec) {
      const { error } = await client.from('recommendations').insert({
        tenant_id: brand.tenant_id, brand_id: brand.id, insight_id: insightId,
        problem: rec.problem.trim(), action: rec.action.trim(), expected_benefit: rec.expected_benefit.trim(), priority: rec.priority,
      })
      return error ? failed(writeError(error, 'Recomandarea nu a putut fi adăugată. Reîncearcă.')) : ready(null)
    },

    async deleteRecommendation(id) {
      const { error } = await client.from('recommendations').delete().eq('id', id)
      return error ? failed(writeError(error, 'Recomandarea nu a putut fi ștearsă.')) : ready(null)
    },

    async addAction(brand, insightId, action) {
      const me = await currentUser(client)
      if (!me) return failed('Sesiunea a expirat. Autentifică-te din nou.')
      const { error } = await client.from('actions').insert({
        tenant_id: brand.tenant_id,
        brand_id: brand.id,
        insight_id: insightId,
        title: action.title.trim(),
        responsible_user_id: action.owner_id || me,
        due_date: action.due,
        effort: action.effort?.trim() || null,
        tracked_metric_key: action.tracked_metric_key,
        // Prioritatea pleacă doar când a fost aleasă: fără ea, coloana rămâne NULL (nestabilită).
        ...(action.priority ? { priority: action.priority } : {}),
      })
      return error ? failed(writeError(error, 'Acțiunea nu a putut fi adăugată. Reîncearcă.')) : ready(null)
    },

    async transitionAction(actionId, t) {
      const { error } = await client.from('action_transitions').insert({ action_id: actionId, to_status: t.to, reason: t.reason?.trim() || null, result_note: t.result_note?.trim() || null })
      return error ? failed(writeError(error, 'Statusul acțiunii nu a putut fi schimbat. Reîncearcă.')) : ready(null)
    },

    // Clientul trimite doar recomandarea, răspunsul și motivul; brandul, autorul și data le pune serverul (trigger).
    async respondToRecommendation(recommendationId, response, comment) {
      const { error } = await client.from('recommendation_responses').insert({ recommendation_id: recommendationId, response, comment: comment?.trim() || null })
      return error ? failed(writeError(error, 'Răspunsul nu a putut fi salvat. Reîncearcă.')) : ready(null)
    },

    async addComment(insightId, body) {
      const { error } = await client.from('insight_comments').insert({ insight_id: insightId, body: body.trim() })
      return error ? failed(writeError(error, 'Comentariul nu a putut fi salvat. Reîncearcă.')) : ready(null)
    },

    async actionBoard(brandId) {
      const { data, error } = await client.rpc('brand_action_board', { p_brand_id: brandId })
      if (error) return failed(rpcError(error))
      const parsed = parseActionBoard(data)
      return parsed ? ready(parsed) : failed(CONTRACT)
    },

    async annotations(brandId) {
      const { data, error } = await client.rpc('brand_annotations', { p_brand_id: brandId })
      if (error) return failed(rpcError(error))
      const parsed = parseAnnotations(data)
      return parsed ? ready(parsed) : failed(CONTRACT)
    },

    // Eticheta pleacă așa cum a fost scrisă; spațiile duble și dublurile din module le curăță baza de date.
    async addAnnotation(brand, a) {
      const me = await currentUser(client)
      if (!me) return failed('Sesiunea a expirat. Autentifică-te din nou.')
      const { error } = await client.from('annotations').insert({ tenant_id: brand.tenant_id, brand_id: brand.id, occurred_on: a.date, label: a.label, modules: a.modules, created_by: me })
      if (!error) return ready(null)
      if (error.code === '23505') return failed('Există deja o adnotare cu această etichetă în aceeași zi.')
      if (error.code === '23514' || error.code === '23502') return failed('Adnotarea are nevoie de o dată și de o etichetă de cel mult 30 de caractere.')
      if (error.code === '42501') return failed('Doar echipa Analyzator poate nota evenimente pe grafice.')
      return failed('Adnotarea nu a putut fi salvată. Reîncearcă.')
    },

    async removeAnnotation(brand, id) {
      const { error } = await client.from('annotations').delete().eq('tenant_id', brand.tenant_id).eq('brand_id', brand.id).eq('id', id)
      if (!error) return ready(null)
      return failed(error.code === '42501' ? 'Doar echipa Analyzator poate șterge adnotări.' : 'Adnotarea nu a putut fi ștearsă. Reîncearcă.')
    },
  }
}
