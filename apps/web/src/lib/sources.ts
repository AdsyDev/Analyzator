import type { SourceProviderId } from '../contracts'

/** Numele și monograma surselor. Cheile sunt `provider` din conexiuni și `primary_source` din registru. */
export const PROVIDER_LABELS: Record<SourceProviderId, { name: string; mono: string }> = {
  seranking: { name: 'SE Ranking', mono: 'SR' },
  sevisible: { name: 'SE Visible', mono: 'SV' },
  ga4: { name: 'Google Analytics 4', mono: 'GA' },
  gsc: { name: 'Search Console', mono: 'SC' },
  clarity: { name: 'Microsoft Clarity', mono: 'CL' },
  planable: { name: 'Planable', mono: 'PL' },
  google_ads: { name: 'Google Ads', mono: 'GAd' },
  meta_ads: { name: 'Meta Ads', mono: 'MA' },
  tiktok_ads: { name: 'TikTok Ads', mono: 'TT' },
  airbyte: { name: 'Airbyte (Paid Ads)', mono: 'AB' },
  csv_import: { name: 'Import CSV', mono: 'CSV' },
}

/** `primary_source` din registru care nu e un card de conexiune: Planable scrie separat Analytics și Listening. */
const REGISTRY_SOURCE_NAMES: Record<string, string> = {
  // Arhivă (decizia CF): rulările vechi și versiunile vechi din registru păstrează cheia sursei oprite pe 14 dec. 2026.
  seomonitor: 'SEOmonitor (sursă oprită)',
  planable_listening: 'Planable Listening',
  planable_analytics: 'Planable Analytics',
  planable_listening_competitors: 'Planable Listening (competitori)',
  planable_listening_topics: 'Planable Listening (topicuri)',
  planable_competitors: 'Planable Competitors',
  ads_transparency: 'Google Ads Transparency',
}

/** Numele afișat pentru o cheie de sursă; o cheie necunoscută se afișează ca atare, nu se ghicește. */
export function sourceName(key: string): string {
  return (PROVIDER_LABELS as Record<string, { name: string } | undefined>)[key]?.name ?? REGISTRY_SOURCE_NAMES[key] ?? key
}

/**
 * Canalul afișat utilizatorului pentru o cheie de sursă (decizia AJ-2, `dashboard/spec/02-surse-de-date.md` din pachet):
 * în modulele de brand interfața numește canale, nu instrumente. Numele instrumentului (`sourceName`) rămâne pentru paginile
 * de administrare și pentru fâșia de actualitate, vizibile doar rolurilor de agenție.
 */
const CHANNELS: Record<string, string> = {
  seranking: 'Poziții în căutări',
  sevisible: 'Răspunsuri AI',
  // Arhivă: analizele și dovezile înghețate înainte de 14 dec. 2026 poartă cheia sursei vechi.
  seomonitor: 'Poziții în căutări',
  gsc: 'Căutări Google',
  ga4: 'Trafic pe site',
  clarity: 'Comportament pe site',
  planable: 'Social media',
  planable_analytics: 'Social media',
  planable_competitors: 'Social media',
  planable_listening: 'Mențiuni',
  planable_listening_competitors: 'Mențiuni',
  planable_listening_topics: 'Mențiuni',
  google_ads: 'Publicitate',
  meta_ads: 'Publicitate',
  tiktok_ads: 'Publicitate',
  airbyte: 'Publicitate',
  ads_transparency: 'Reclame publice',
}

/**
 * Canalul unei surse. În arhivă, metricile AI poartă aceeași cheie de sursă ca pozițiile, dar sunt alt canal: de aceea contează și cheia metricii.
 * O cheie necunoscută nu are canal (`null`): nu afișăm identificatorul intern și nu ghicim.
 */
export function channelName(sourceKey: string, metricKey?: string): string | null {
  if (sourceKey === 'seomonitor' && metricKey?.startsWith('ai_')) return 'Răspunsuri AI'
  return CHANNELS[sourceKey] ?? null
}

/** Ce aduce fiecare sursă, în română; folosit în pagina de status și în sursele fiecărui site. */
export const PROVIDER_DESCRIPTIONS: Record<SourceProviderId, string> = {
  seranking: 'Vizibilitate SEO și poziții în Google.',
  sevisible: 'Prezența brandului în răspunsurile asistenților AI.',
  ga4: 'Sesiuni, utilizatori și evenimente cheie din site.',
  gsc: 'Clickuri, afișări, CTR și poziție medie din Google Search.',
  clarity: 'Comportament pe site: rage clicks, dead clicks, quick backs, scroll depth.',
  planable: 'Postările sociale ale brandului și performanța lor.',
  google_ads: 'Cheltuieli și performanță din Google Ads.',
  meta_ads: 'Cheltuieli și performanță din Meta Ads.',
  tiktok_ads: 'Cheltuieli și performanță din TikTok Ads.',
  airbyte: 'Conturile Meta, Google Ads și TikTok sincronizate de Airbyte-ul agenției, citite din destinația lui Postgres.',
  csv_import: 'Date importate din fișiere CSV (Paid Media și Social).',
}


/** Sursele din `sync_runs` care aparțin fiecărui card (Planable scrie separat Analytics și Listening). */
const RUN_SOURCES: Partial<Record<SourceProviderId, readonly string[]>> = {
  planable: ['planable', 'planable_analytics', 'planable_listening', 'planable_listening_competitors', 'planable_listening_topics', 'planable_competitors'],
}
export const runSourcesFor = (provider: SourceProviderId): readonly string[] => RUN_SOURCES[provider] ?? [provider]

/**
 * O rulare aparține cardului conexiunii care a produs-o: Airbyte scrie rulări cu sursa platformei (meta_ads, google_ads,
 * tiktok_ads), dar ele sunt ale cardului Airbyte, nu ale conectorului API. Fără conexiune cunoscută, după sursă.
 */
export function runBelongsTo(provider: SourceProviderId, source: string, connectionId: string | null | undefined, providerOf: ReadonlyMap<string, string>): boolean {
  const owner = connectionId ? providerOf.get(connectionId) : undefined
  return owner !== undefined ? owner === provider : runSourcesFor(provider).includes(source)
}
