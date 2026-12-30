import type { DataProviders, DiseaseSection, IntelligenceType, SourceProviderId } from '../contracts'
import { AI_ENGINES, SOCIAL_FORMATS, SOCIAL_PLATFORMS } from '../contracts'
import { AI_ENGINE_LABELS } from '../lib/ai'
import type { FilterDef } from '../lib/period'
import { sourceLabel } from '../lib/platform'

/** Filtru ale cărui opțiuni depind de brand (de ex. grupurile de întrebări AI). Opțiunile se încarcă prin provider. */
export interface DynamicFilter {
  key: string
  label: string
  allLabel: string
  /** `null` când opțiunile nu sunt disponibile (sursă neconectată sau eroare): filtrul nu apare. */
  load: (providers: DataProviders, brandId: string) => Promise<string[] | null>
  /** Numele afișat al unei opțiuni, când diferă de valoarea din URL (de ex. „instagram” → „Instagram”). */
  optionLabel?: (value: string) => string
}

export interface BrandModule {
  segment: string
  title: string
  subtitle: (brandName: string) => string
  /** Sursele de care depinde modulul; când toate lipsesc, modulul afișează starea „fără sursă” (decizia AG). */
  sources: readonly SourceProviderId[]
  filters: readonly FilterDef[]
  /**
   * Filtre doar pentru `agency_admin` (de ex. limba mențiunilor, pentru farmacovigilență). Pentru celelalte roluri nu
   * apar în bară, iar parametrul din URL e ignorat (allowlist-ul din `parseQueryContext`).
   */
  adminFilters?: readonly FilterDef[]
  dynamicFilter?: DynamicFilter
  /** Textul pentru modulul fără sursă conectată, din design. */
  disconnected?: (brandName: string) => string
  /** Sursa pe care o conectează acțiunea „Conectează …" (doar agency_admin). */
  connectLabel?: string
  /** Modulul arată ultima stare cunoscută, nu o perioadă: bara de perioadă și comparație nu apare. */
  noPeriod?: boolean
  /** Titlul mare al paginii, când diferă de numele din meniu (Imagine de ansamblu: „Imaginea completă a brandului”). */
  headline?: string
  /** Pagina are, lângă titlu, legătura spre raportul perioadei („Exportă raportul”). */
  exportReport?: boolean
  /** Pagina are sidebarul AdSy AI, deschis din comutatorul „AI insights” de lângă titlu. */
  assistantPanel?: boolean
}

export const DEVICE_FILTER: FilterDef = {
  key: 'device',
  label: 'Dispozitiv',
  defaultValue: 'all',
  options: [
    { value: 'all', label: 'Toate' },
    { value: 'desktop', label: 'Desktop' },
    { value: 'mobile', label: 'Mobil' },
    { value: 'tablet', label: 'Tabletă' },
  ],
}

export const ENGINE_FILTER: FilterDef = {
  key: 'engine',
  label: 'Asistent AI',
  defaultValue: 'all',
  options: [{ value: 'all', label: 'Toți asistenții' }, ...AI_ENGINES.map((e) => ({ value: e, label: AI_ENGINE_LABELS[e] }))],
}

export const KEYWORD_TYPE_FILTER: FilterDef = {
  key: 'kw',
  label: 'Cuvinte-cheie',
  defaultValue: 'all',
  options: [
    { value: 'all', label: 'Toate' },
    { value: 'brand', label: 'Brand' },
    { value: 'nonbrand', label: 'Generice' },
  ],
}

export const PAID_PLATFORM_FILTER: FilterDef = {
  key: 'platform',
  label: 'Platformă',
  defaultValue: 'all',
  options: [
    { value: 'all', label: 'Toate platformele' },
    { value: 'google_ads', label: 'Google Ads' },
    { value: 'meta_ads', label: 'Meta Ads' },
    { value: 'tiktok_ads', label: 'TikTok Ads' },
  ],
}

const SOCIAL_PLATFORM_NAMES: Record<string, string> = {
  facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', tiktok: 'TikTok', youtube: 'YouTube', x: 'X', threads: 'Threads', google_business: 'Google Business',
}
export const SOCIAL_PLATFORM_FILTER: FilterDef = {
  key: 'platform',
  label: 'Platformă',
  defaultValue: 'all',
  options: [{ value: 'all', label: 'Toate platformele' }, ...SOCIAL_PLATFORMS.map((p) => ({ value: p, label: SOCIAL_PLATFORM_NAMES[p] ?? p }))],
}

const FORMAT_LABELS: Record<string, string> = { image: 'Imagine', video: 'Video', carousel: 'Carusel', story: 'Story' }
export const SOCIAL_FORMAT_FILTER: FilterDef = {
  key: 'format',
  label: 'Format',
  defaultValue: 'all',
  options: [{ value: 'all', label: 'Toate formatele' }, ...SOCIAL_FORMATS.map((f) => ({ value: f, label: FORMAT_LABELS[f] ?? f }))],
}

/** Tip autor (spec cap. 18, D-22): conturile proprii ale brandului față de autorii externi. */
export const AUTHOR_FILTER: FilterDef = {
  key: 'author',
  label: 'Autor',
  defaultValue: 'all',
  options: [
    { value: 'all', label: 'Toți' },
    { value: 'external', label: 'Externi' },
    { value: 'owned', label: 'Cont propriu' },
  ],
}

/**
 * Limba mențiunilor (deciziile AC): Listening arată implicit doar româna. „Toate limbile” e pentru verificarea de
 * farmacovigilență (o mențiune din altă țară poate descrie un eveniment advers), doar pentru `agency_admin`.
 */
export const LANGUAGE_FILTER: FilterDef = {
  key: 'language',
  label: 'Limbă',
  defaultValue: 'ro',
  options: [
    { value: 'ro', label: 'Română' },
    { value: 'all', label: 'Toate limbile' },
  ],
}

export const SENTIMENT_FILTER: FilterDef = {
  key: 'sentiment',
  label: 'Sentiment',
  defaultValue: 'all',
  options: [
    { value: 'all', label: 'Toate' },
    { value: 'positive', label: 'Pozitiv' },
    { value: 'neutral', label: 'Neutru' },
    { value: 'negative', label: 'Negativ' },
    { value: 'unreviewed', label: 'Nerevizuit' },
  ],
}

/** Farmacovigilență: starea marcajului și tipul itemului (mențiune sau răspuns AI). */
export const PV_STATUS_FILTER: FilterDef = {
  key: 'status',
  label: 'Status',
  defaultValue: 'all',
  options: [
    { value: 'all', label: 'Toate' },
    { value: 'pending', label: 'În așteptare' },
    { value: 'notified', label: 'Notificat' },
    { value: 'acknowledged', label: 'Confirmat' },
  ],
}
export const PV_ITEM_FILTER: FilterDef = {
  key: 'item',
  label: 'Tip',
  defaultValue: 'all',
  options: [
    { value: 'all', label: 'Toate' },
    { value: 'mention', label: 'Mențiuni' },
    { value: 'ai_answer', label: 'Răspunsuri AI' },
  ],
}

const MENTION_SOURCES: DynamicFilter = {
  key: 'source',
  // Unde a apărut mențiunea (rețea, web, presă): pentru utilizator e o platformă, nu o sursă de date (decizia AJ-2). Cheia din URL
  // rămâne `source`. Aceleași valori le au butoanele cu siglă de deasupra listei de mențiuni (decizia CC).
  label: 'Platformă',
  allLabel: 'Toate platformele',
  optionLabel: sourceLabel,
  load: async (providers, brandId) => {
    const r = await providers.mentions.sources(brandId)
    return r.kind === 'ready' ? r.data : null
  },
}

const AI_GROUPS: DynamicFilter = {
  key: 'group',
  label: 'Grup',
  allLabel: 'Toate grupurile',
  load: async (providers, brandId) => {
    const r = await providers.ai.groups(brandId)
    return r.kind === 'ready' ? r.data : null
  },
}

/** Titlurile și subtitlurile din design (`PAGES`). Filtrele sunt allowlist-ul cheilor din URL pentru fiecare modul. */
export const BRAND_MODULES: Record<string, BrandModule> = {
  overview: {
    segment: 'overview',
    title: 'Imagine de ansamblu',
    headline: 'Imaginea completă a brandului',
    subtitle: () => 'Vizibilitate, reputație și oportunități într-un singur loc. Apasă pe orice indicator ca să vezi înregistrările din spatele lui.',
    sources: ['seranking', 'sevisible', 'gsc', 'ga4', 'planable'],
    filters: [],
    exportReport: true,
    assistantPanel: true,
  },
  ai: { segment: 'ai', title: 'Vizibilitate în AI', headline: 'Ce spun asistenții AI despre brand', subtitle: () => 'Aceleași întrebări, puse în fiecare săptămână în ChatGPT, Gemini, Perplexity și AI Overviews.', sources: ['sevisible'], filters: [ENGINE_FILTER], dynamicFilter: AI_GROUPS },
  seo: { segment: 'seo', title: 'Căutări și SEO', subtitle: () => 'Prezența în Google: cât de căutat este brandul, pe ce poziții apare și ce subiecte acoperă competitorii înaintea lui.', sources: ['seranking', 'gsc'], filters: [KEYWORD_TYPE_FILTER] },
  // Fără `sources`: fâșia „Starea datelor” ar arăta actualitatea Search Analytics, nu ziua inspecției (pe care pagina o spune singură).
  indexing: { segment: 'indexing', title: 'Indexare și crawling', subtitle: () => 'Ce pagini poate citi și arăta Google, după ultima inspecție.', sources: [], filters: [], noPeriod: true },
  traffic: { segment: 'traffic', title: 'Trafic și conversii', subtitle: () => 'Ce se întâmplă după click: vizite, acțiuni importante și calitatea măsurării.', sources: ['ga4'], filters: [DEVICE_FILTER] },
  ux: { segment: 'ux', title: 'Experiența pe site', subtitle: () => 'Cum folosesc vizitatorii site-ul: unde se blochează, unde renunță și cât citesc.', sources: ['clarity'], filters: [] },
  paid: {
    segment: 'paid',
    title: 'Paid media',
    subtitle: () => 'Cât s-a cheltuit, ce a adus și cum stă bugetul față de plan.',
    sources: ['google_ads', 'meta_ads'],
    filters: [PAID_PLATFORM_FILTER],
    disconnected: (b) => `Pentru ${b} nu avem încă date din platformele de publicitate (Google Ads, Meta Ads, TikTok Ads). Până atunci nu afișăm cifre, nici estimate.`,
  },
  social: {
    segment: 'social',
    title: 'Social media',
    subtitle: () => 'Ce publică brandul pe conturile proprii, cum reacționează publicul și cum arată față de competitori.',
    sources: ['planable'],
    // Fără filtru de format: sursa nu trimite formatul postărilor (D-23).
    filters: [SOCIAL_PLATFORM_FILTER],
    disconnected: (b) => `Postările ${b} nu sunt încă colectate. Pentru comparația publică cu competitorii, vezi Competiție.`,
  },
  listening: { segment: 'listening', title: 'Social listening', subtitle: () => 'Mențiunile publice despre brand, cu sentimentul verificat de echipa Analyzator.', sources: [], filters: [SENTIMENT_FILTER, AUTHOR_FILTER], adminFilters: [LANGUAGE_FILTER], dynamicFilter: MENTION_SOURCES },
  pharmacovigilance: {
    segment: 'pharmacovigilance',
    title: 'Farmacovigilență',
    subtitle: () => 'Mențiunile și răspunsurile AI marcate pentru farmacovigilență, cu starea notificării. Vizibil doar administratorilor agenției.',
    sources: [],
    filters: [PV_STATUS_FILTER, PV_ITEM_FILTER],
  },
  competition: { segment: 'competition', title: 'Competiție', subtitle: () => 'Brandul față de setul de competitori, pe aceleași canale, aceleași definiții și aceeași perioadă.', sources: [], filters: [] },
  insights: { segment: 'insights', title: 'Analize și acțiuni', headline: 'Ce am aflat și ce e de făcut', subtitle: () => 'În fiecare lună, echipa scrie concluzia, atașează dovezile și propune acțiuni. Tu accepți recomandarea sau ceri o ajustare.', sources: [], filters: [] },
  assistant: { segment: 'assistant', title: 'AdSy AI', subtitle: () => 'Întrebări despre datele brandului, cu răspunsuri verificate față de dovezi. Un răspuns este o ipoteză pentru echipă, nu o analiză validată.', sources: [], filters: [] },
  // Starea datelor arată ultima stare cunoscută pe o fereastră fixă de 28 de zile: fără perioadă și fără fâșia de actualitate (pagina e detaliul ei).
  sources: { segment: 'sources', title: 'Starea datelor', subtitle: () => 'Cât de proaspete și cât de complete sunt datele, pe fiecare canal. Aici vezi dacă te poți baza pe un indicator.', sources: [], filters: [], noPeriod: true },
  domains: { segment: 'domains', title: 'Domenii citate', subtitle: () => 'Ce fel de sursă este fiecare domeniu citat în răspunsurile AI. Clasificarea hrănește blocul „Cine este citat în răspunsuri”.', sources: [], filters: [], noPeriod: true },
  reports: { segment: 'reports', title: 'Rapoarte', subtitle: () => 'Raportul perioadei alese: indicatorii și analizele publicate, gata de tipărit, de salvat ca PDF sau de exportat în CSV.', sources: ['seranking', 'sevisible', 'gsc', 'ga4', 'planable'], filters: [] },
}

const disease = (segment: DiseaseSection, title: string, subtitle: string, headline?: string): BrandModule => ({ segment, title, headline, subtitle: () => subtitle, sources: [], filters: [], noPeriod: true })

/** Paginile spațiilor Disease intelligence (decizia CJ). Fără perioadă și filtre: pagina arată raportul încărcat, cu perioada lui. */
export const DISEASE_MODULES: Record<DiseaseSection, BrandModule> = {
  overview: disease('overview', 'Imagine de ansamblu', 'Ce caută, ce întreabă și ce află pacienții și familiile lor despre boală și despre etapa următoare de tratament.', 'Imaginea completă a bolii'),
  searches: disease('searches', 'Căutări în Google', 'Ce caută publicul despre boală și tratament și cum se schimbă interesul.'),
  'ai-answers': disease('ai-answers', 'Răspunsurile Google și AI', 'Ce răspund Google și asistenții AI la întrebările familiilor și cine ocupă prima pagină.'),
  conversations: disease('conversations', 'Pacienți și aparținători', 'Ce discută pacienții și familiile în comunitățile publice și ce îi oprește de la o decizie.'),
  journey: disease('journey', 'Traseul pacientului', 'Etapele bolii, ce caută familia în fiecare dintre ele și unde se întrerupe informația.'),
  language: disease('language', 'Harta semantică', 'Cuvintele pacienților, lângă termenii medicali.'),
  press: disease('press', 'Ce s-a publicat', 'Subiectele din presă și locul terapiilor avansate între ele.'),
  proposal: disease('proposal', 'Propunerea', 'Ce recomandăm pe baza raportului și unde ar trebui să apară mesajul.'),
}

/** Modulul unui segment, după tipul spațiului; `undefined` dacă tipul nu are pagina. */
export const moduleFor = (type: IntelligenceType, segment: string): BrandModule | undefined => {
  const map: Record<string, BrandModule> = type === 'disease' ? DISEASE_MODULES : BRAND_MODULES
  return Object.hasOwn(map, segment) ? map[segment] : undefined
}

export interface AdminModule {
  segment: string
  title: string
  subtitle: (brandName: string | null) => string
}

export const ADMIN_MODULES: Record<string, AdminModule> = {
  clients: { segment: 'clients', title: 'Clienți și site-uri', subtitle: () => 'Fiecare client are unul sau mai multe spații de brand. Un spațiu înseamnă un site, setul lui de competitori și sursele de date; sursele se conectează din pagina site-ului.' },
  users: { segment: 'users', title: 'Utilizatori', subtitle: () => 'Persoanele cu acces la spațiile de brand.' },
  config: { segment: 'config', title: 'Configurare', subtitle: () => 'Competitori cu versiune și dată efectivă, termeni de brand și aliasuri.' },
}
