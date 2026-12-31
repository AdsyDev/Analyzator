import {
  notConnected,
  type AiVisibilityProvider,
  type AssistantProvider,
  type BrandsProvider,
  type ClientsProvider,
  type CompetitionProvider,
  type ConfigProvider,
  type UsersProvider,
  type PaidProvider,
  type SearchProvider,
  type SocialProvider,
  type TrafficProvider,
  type DataProviders,
  type InsightsProvider,
  type MentionsProvider,
  type MetricItem,
  type MetricsProvider,
  type QueryContext,
  type SourcesProvider,
} from '../../contracts'
import type { DataClient } from './dataClient'
import { createSupabaseConfig, createSupabaseUsers } from './adminProviders'
import { createSupabaseBrands } from './brandsProvider'
import { createSupabaseSources } from './sourcesProvider'
import { createSupabaseClients } from './clientsProvider'
import { createSupabaseMetrics } from './metricsProvider'
import { createSupabaseAssistant } from './assistantProvider'
import { createSupabasePaid } from './paidProvider'
import { createSupabaseSocial } from './socialProvider'
import { createSupabaseInsights, createSupabaseMentions } from './listeningProvider'
import { createSupabaseSearch, createSupabaseTraffic } from './trafficSearchProvider'
import { createSupabaseAi } from './aiProvider'
import { createSupabaseCompetition } from './competitionProvider'
import { createSupabaseDisease } from './diseaseProvider'
import { comparisonRange } from '../../lib/period'

const NO_SOURCE = 'Acest canal nu are încă o colectare activă pentru brand. Nu afișăm valori estimate.'

/** Răspuns pentru o metrică fără sursă: `value` e null, nu 0 (regula 8). Unitatea e necunoscută până la registru. */
export function notConnectedMetric(ctx: QueryContext, metricKey: string): MetricItem {
  const cmp = comparisonRange(ctx.period, ctx.comparison)
  return {
    metric_key: metricKey,
    value: null,
    unit: 'count',
    currency: null,
    numerator: null,
    denominator: null,
    comparison_value: null,
    absolute_change: null,
    relative_change: null,
    status: 'not_connected',
    data_as_of: null,
    coverage: null,
    evidence_query: {
      metric_key: metricKey,
      version: 0,
      brand_id: ctx.brandId,
      period: { start: ctx.period.from, end: ctx.period.to },
      comparison_period: { start: cmp.from, end: cmp.to },
    },
    source: null,
    warnings: [],
  }
}

const metrics: MetricsProvider = {
  definitions: async () => notConnected('Registrul de metrici nu este încă conectat.'),
  registry: async () => notConnected('Registrul de metrici nu este încă conectat.'),
  // Fără răspuns de server nu există `meta`: UI-ul nu fabrică `tenant_id` sau data generării.
  metrics: async (ctx, keys) => ({ items: keys.map((key) => notConnectedMetric(ctx, key)), meta: null }),
  trends: async (_ctx, keys) =>
    keys.map((key) => ({
      metric_key: key,
      label: key,
      unit: 'count' as const,
      points: [],
      comparison_points: null,
      status: 'not_connected' as const,
    })),
  evidence: async () => notConnected(NO_SOURCE),
  changeDriver: async () => notConnected(NO_SOURCE),
}

const INSIGHTS_OFF = 'Analizele nu sunt încă disponibile pentru acest brand.'
const insights: InsightsProvider = {
  list: async () => notConnected(INSIGHTS_OFF),
  summary: async () => notConnected(INSIGHTS_OFF),
  saveDraft: async () => notConnected(INSIGHTS_OFF),
  deleteDraft: async () => notConnected(INSIGHTS_OFF),
  transition: async () => notConnected(INSIGHTS_OFF),
  supersede: async () => notConnected(INSIGHTS_OFF),
  addRecommendation: async () => notConnected(INSIGHTS_OFF),
  deleteRecommendation: async () => notConnected(INSIGHTS_OFF),
  addAction: async () => notConnected(INSIGHTS_OFF),
  transitionAction: async () => notConnected(INSIGHTS_OFF),
  respondToRecommendation: async () => notConnected(INSIGHTS_OFF),
  addComment: async () => notConnected(INSIGHTS_OFF),
  actionBoard: async () => notConnected(INSIGHTS_OFF),
  annotations: async () => notConnected(INSIGHTS_OFF),
  addAnnotation: async () => notConnected(INSIGHTS_OFF),
  removeAnnotation: async () => notConnected(INSIGHTS_OFF),
}

const mentions: MentionsProvider = {
  list: async () => notConnected('Mențiunile nu sunt încă colectate pentru acest brand.'),
  sentiment: async () => notConnected('Mențiunile nu sunt încă colectate pentru acest brand.'),
  overview: async () => notConnected('Mențiunile nu sunt încă colectate pentru acest brand.'),
  sources: async () => notConnected('Mențiunile nu sunt încă colectate pentru acest brand.'),
  sourceTypes: async () => notConnected('Mențiunile nu sunt încă colectate pentru acest brand.'),
  reviewSummary: async () => notConnected('Mențiunile nu sunt încă colectate pentru acest brand.'),
  review: async () => notConnected('Revizuirea sentimentului nu este încă disponibilă.'),
  pvLog: async () => notConnected('Jurnalul de farmacovigilență nu este încă disponibil.'),
  pvPreview: async () => notConnected('Marcarea pentru farmacovigilență nu este încă disponibilă.'),
  pvFlag: async () => notConnected('Marcarea pentru farmacovigilență nu este încă disponibilă.'),
}

const sources: SourcesProvider = {
  statuses: async () => notConnected('Starea surselor nu este încă disponibilă pentru acest brand.'),
  freshness: async () => notConnected('Actualitatea surselor nu este încă disponibilă pentru acest brand.'),
  dataStatus: async () => notConnected('Starea datelor nu este încă disponibilă pentru acest brand.'),
  setupGaps: async () => notConnected('Lista „De configurat” nu este încă disponibilă pentru acest brand.'),
  connections: async () => notConnected('Conexiunile surselor nu sunt încă disponibile pentru acest brand.'),
  syncRuns: async () => notConnected('Istoricul sincronizărilor nu este încă disponibil pentru acest brand.'),
  createConnection: async () => notConnected('Conexiunile surselor nu sunt încă disponibile.'),
  setToken: async () => notConnected('Setarea tokenului nu este încă disponibilă.'),
  validate: async () => notConnected('Testarea conexiunii nu este încă disponibilă.'),
  listAccounts: async () => notConnected('Lista conturilor nu este încă disponibilă.'),
  inspectAirbyte: async () => notConnected('Inspecția Airbyte nu este încă disponibilă.'),
  tenantConnections: async () => notConnected('Conturile la nivel de client nu sunt încă disponibile.'),
  createTenantConnection: async () => notConnected('Conexiunile surselor nu sunt încă disponibile.'),
  startOAuth: async () => notConnected('Conectarea conturilor nu este încă disponibilă.'),
}

const brands: BrandsProvider = {
  list: async () => notConnected('Lista spațiilor de brand nu este încă disponibilă.'),
  competitorSet: async () => notConnected('Setul de competitori nu este încă disponibil pentru acest brand.'),
  portfolioStatus: async () => notConnected('Starea brandurilor nu este încă disponibilă.'),
}

const AI_UNAVAILABLE = 'Datele pentru Vizibilitate în AI nu sunt încă disponibile pentru acest brand.'
const SEARCH_UNAVAILABLE = 'Datele din căutări nu sunt încă disponibile pentru acest brand.'

const ai: AiVisibilityProvider = {
  groups: async () => notConnected(AI_UNAVAILABLE),
  engines: async () => notConnected(AI_UNAVAILABLE),
  trends: async () => notConnected(AI_UNAVAILABLE),
  topicMatrix: async () => notConnected(AI_UNAVAILABLE),
  citedSources: async () => notConnected(AI_UNAVAILABLE),
  domainTypes: async () => notConnected(AI_UNAVAILABLE),
  setDomainType: async () => notConnected(AI_UNAVAILABLE),
  answers: async () => notConnected(AI_UNAVAILABLE),
  answer: async () => notConnected(AI_UNAVAILABLE),
}

const search: SearchProvider = {
  keywords: async () => notConnected(SEARCH_UNAVAILABLE),
  landingPages: async () => notConnected(SEARCH_UNAVAILABLE),
  contentGaps: async () => notConnected(SEARCH_UNAVAILABLE),
  queries: async () => notConnected(SEARCH_UNAVAILABLE),
  rankDistribution: async () => notConnected(SEARCH_UNAVAILABLE),
  shareOfSearch: async () => notConnected(SEARCH_UNAVAILABLE),
  brandSplit: async () => notConnected(SEARCH_UNAVAILABLE),
  indexStatus: async () => notConnected(SEARCH_UNAVAILABLE),
  addIndexUrl: async () => notConnected(SEARCH_UNAVAILABLE),
  removeIndexUrl: async () => notConnected(SEARCH_UNAVAILABLE),
  aiCrawlerAccess: async () => notConnected(SEARCH_UNAVAILABLE),
}

const TRAFFIC_UNAVAILABLE = 'Datele de trafic nu sunt încă disponibile pentru acest brand.'
const NO_PAID_IMPORT = 'Nu există date de Paid media importate pentru acest brand.'
const NO_SOCIAL_IMPORT = 'Nu există date sociale importate pentru acest brand.'

const traffic: TrafficProvider = {
  channels: async () => notConnected(TRAFFIC_UNAVAILABLE),
  aiReferrals: async () => notConnected(TRAFFIC_UNAVAILABLE),
  aiReferralWeeks: async () => notConnected(TRAFFIC_UNAVAILABLE),
  devices: async () => notConnected(TRAFFIC_UNAVAILABLE),
  clarityDevices: async () => notConnected('Comportamentul pe dispozitiv nu este încă disponibil pentru acest brand.'),
  uxTrend: async () => notConnected('Comportamentul pe site nu este încă disponibil pentru acest brand.'),
  uxPages: async () => notConnected('Comportamentul pe site nu este încă disponibil pentru acest brand.'),
  trackingQuality: async () => notConnected('Verificările de măsurare nu sunt încă disponibile pentru acest brand.'),
}

const paid: PaidProvider = {
  summary: async () => notConnected(NO_PAID_IMPORT),
  budget: async () => notConnected(NO_PAID_IMPORT),
  saveBudget: async () => notConnected(NO_PAID_IMPORT),
  deleteBudget: async () => notConnected(NO_PAID_IMPORT),
  series: async () => notConnected(NO_PAID_IMPORT),
  rows: async () => notConnected(NO_PAID_IMPORT),
  breakdown: async () => notConnected(NO_PAID_IMPORT),
}

const social: SocialProvider = {
  summary: async () => notConnected(NO_SOCIAL_IMPORT),
  posts: async () => notConnected(NO_SOCIAL_IMPORT),
  groups: async () => notConnected(NO_SOCIAL_IMPORT),
  calendar: async () => notConnected(NO_SOCIAL_IMPORT),
  competitors: async () => notConnected(NO_SOCIAL_IMPORT),
  followers: async () => notConnected(NO_SOCIAL_IMPORT),
  timing: async () => notConnected(NO_SOCIAL_IMPORT),
}

const users: UsersProvider = {
  people: async () => notConnected('Lista persoanelor cu acces nu este încă disponibilă.'),
  setRole: async () => notConnected('Modificarea accesului nu este încă disponibilă.'),
  setMembershipActive: async () => notConnected('Modificarea accesului nu este încă disponibilă.'),
  setBrandAccess: async () => notConnected('Modificarea accesului nu este încă disponibilă.'),
  invite: async () => notConnected('Invitarea nu este încă disponibilă.'),
  createAccount: async () => notConnected('Crearea conturilor nu este încă disponibilă.'),
  resetPassword: async () => notConnected('Resetarea conturilor nu este încă disponibilă.'),
  resetMfa: async () => notConnected('Resetarea conturilor nu este încă disponibilă.'),
}

const config: ConfigProvider = {
  competitorVersions: async () => notConnected('Setul de competitori nu este încă disponibil.'),
  createCompetitorSetVersion: async () => notConnected('Setul de competitori nu este încă disponibil.'),
  competitorSuggestions: async () => notConnected('Propunerile de competitori nu sunt încă disponibile.'),
  aliases: async () => notConnected('Aliasurile brandului nu sunt încă disponibile.'),
  brandTerms: async () => notConnected('Termenii de brand nu sunt încă disponibili.'),
  addBrandTerm: async () => notConnected('Termenii de brand nu sunt încă disponibili.'),
  removeBrandTerm: async () => notConnected('Termenii de brand nu sunt încă disponibili.'),
}

const CLIENTS_UNAVAILABLE = 'Administrarea clienților nu este încă disponibilă.'
const clients: ClientsProvider = {
  list: async () => notConnected(CLIENTS_UNAVAILABLE),
  createClient: async () => notConnected(CLIENTS_UNAVAILABLE),
  renameClient: async () => notConnected(CLIENTS_UNAVAILABLE),
  createSpace: async () => notConnected(CLIENTS_UNAVAILABLE),
  updateSpace: async () => notConnected(CLIENTS_UNAVAILABLE),
}

const competition: CompetitionProvider = {
  matrix: async () => notConnected('Datele despre competitori nu sunt încă disponibile pentru acest brand.'),
  channels: async () => notConnected('Datele despre competitori nu sunt încă disponibile pentru acest brand.'),
  gaps: async () => notConnected('Datele despre competitori nu sunt încă disponibile pentru acest brand.'),
  ads: async () => notConnected('Datele despre competitori nu sunt încă disponibile pentru acest brand.'),
}

const AI_OFF = 'AdSy AI nu este disponibil pentru acest brand.'
const assistant: AssistantProvider = {
  settings: async () => notConnected(AI_OFF),
  serverStatus: async () => notConnected(AI_OFF),
  savePolicy: async () => notConnected(AI_OFF),
  savePreference: async () => notConnected(AI_OFF),
  ask: async () => notConnected(AI_OFF),
  generateInsight: async () => notConnected(AI_OFF),
  documents: async () => notConnected(AI_OFF),
  addDocument: async () => notConnected(AI_OFF),
  setDocumentStatus: async () => notConnected(AI_OFF),
  deleteDocument: async () => notConnected(AI_OFF),
}

export interface SupabaseProvidersDeps {
  client: DataClient
  now?: () => Date
}

/**
 * Implementarea reală. Administrarea (surse, spații de brand) citește prin sesiunea utilizatorului; restul
 * modulelor rămân `not_connected` până când tabelele și conectorii livrează date, ecran cu ecran.
 * Fără `deps` (de exemplu în teste sau fără configurare Supabase) tot ce e administrativ e `not_connected`.
 */
export function createSupabaseProviders(deps?: SupabaseProvidersDeps): DataProviders {
  const now = deps?.now
  return {
    kind: 'supabase',
    metrics: deps ? createSupabaseMetrics(deps.client) : metrics,
    insights: deps ? createSupabaseInsights(deps.client) : insights,
    mentions: deps ? createSupabaseMentions(deps.client) : mentions,
    sources: deps ? createSupabaseSources(deps.client, now) : sources,
    brands: deps ? createSupabaseBrands(deps.client, now) : brands,
    ai: deps ? createSupabaseAi(deps.client) : ai,
    search: deps ? createSupabaseSearch(deps.client) : search,
    traffic: deps ? createSupabaseTraffic(deps.client) : traffic,
    paid: deps ? createSupabasePaid(deps.client) : paid,
    social: deps ? createSupabaseSocial(deps.client) : social,
    competition: deps ? createSupabaseCompetition(deps.client) : competition,
    disease: deps ? createSupabaseDisease(deps.client) : { report: async () => notConnected(NO_SOURCE) },
    assistant: deps ? createSupabaseAssistant(deps.client) : assistant,
    users: deps ? createSupabaseUsers(deps.client) : users,
    config: deps ? createSupabaseConfig(deps.client, now) : config,
    clients: deps ? createSupabaseClients(deps.client) : clients,
  }
}
