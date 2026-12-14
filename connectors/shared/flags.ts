// Flag-urile de activare ale conectorilor: SINGURUL loc din cod care le citește.
// În GitHub se setează ca Variables (Settings → Secrets and variables → Actions → Variables); workflow-urile le pasează ca
// variabile de mediu. Doar valoarea „true” (fără diferență de majuscule) activează; orice altceva = dezactivat.

export type ConnectorSource = 'ga4' | 'gsc' | 'clarity' | 'planable' | 'seranking' | 'sevisible' | 'meta_ads' | 'google_ads' | 'tiktok_ads' | 'airbyte' | 'ads_transparency'

/** ga4 și gsc împart un singur flag (B5): aceeași conexiune de service account, același workflow. */
export const CONNECTOR_FLAGS: Record<ConnectorSource, string> = {
  ga4: 'CONNECTOR_GOOGLE_ENABLED',
  gsc: 'CONNECTOR_GOOGLE_ENABLED',
  clarity: 'CONNECTOR_CLARITY_ENABLED',
  planable: 'CONNECTOR_PLANABLE_ENABLED',
  // Pozițiile în Google (decizia CF): workflow-ul seranking-daily citește variabila direct, ca planable-daily.
  seranking: 'CONNECTOR_SERANKING_ENABLED',
  // Răspunsurile asistenților AI (decizia CF): workflow-ul sevisible-daily citește variabila direct.
  sevisible: 'CONNECTOR_SEVISIBLE_ENABLED',
  meta_ads: 'CONNECTOR_META_ENABLED',
  google_ads: 'CONNECTOR_GOOGLE_ADS_ENABLED',
  tiktok_ads: 'CONNECTOR_TIKTOK_ENABLED',
  airbyte: 'CONNECTOR_AIRBYTE_ENABLED',
  // Reclamele competitorilor (deciziile Y): workflow-ul ads-transparency-weekly citește variabila direct, ca planable-daily.
  ads_transparency: 'CONNECTOR_ADS_TRANSPARENCY_ENABLED',
}

export const REFRESH_FLAG = 'REFRESH_ENABLED'

export function flagEnabled(env: Record<string, string | undefined>, name: string): boolean {
  return (env[name] ?? '').trim().toLowerCase() === 'true'
}

export function connectorEnabled(env: Record<string, string | undefined>, source: ConnectorSource): boolean {
  return flagEnabled(env, CONNECTOR_FLAGS[source])
}
