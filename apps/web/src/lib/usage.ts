/**
 * Statisticile de utilizare a aplicației, prin Google Tag Manager, doar după acord (decizia CL). Alegerea stă într-un cookie
 * comun cu analyzator.ro (`apps/site/public/consent.js`), deci se face o singură dată.
 *
 * Spre Google pleacă doar ce pagină s-a deschis. Containerul GTM e comun cu site-ul și știe să citească emailuri și telefoane
 * din pagină, formulare și linkuri externe; în aplicație acestea sunt date ale clienților, deci modulele sunt blocate aici.
 */
const HOST = 'app.analyzator.ro'
const GTM = 'GTM-TMJBTJGW'
const COOKIE_SCOPE = '; domain=analyzator.ro; path=/; secure; samesite=lax'
const ASK = 'az-usage-ask'

export type UsageChoice = 'da' | 'nu'

/** Modulele containerului oprite în aplicație: date personale din pagină, formulare, linkuri, descărcări, căutări, istoric, video. */
export const BLOCKED_TAGS = [
  'ogt_1p_data_v2',
  'ogt_auto_events',
  'ccd_em_form',
  'ccd_em_outbound_click',
  'ccd_em_download',
  'ccd_em_site_search',
  'ccd_em_page_view',
  'ccd_em_scroll',
  'ccd_em_video',
]

declare global {
  interface Window {
    dataLayer?: unknown[]
  }
}

/** Doar aplicația publicată se măsoară: nu staging, nu previzualizarea, nu testele. */
export const usageMeasured = (): boolean => !__DESIGN_PREVIEW__ && window.location.hostname === HOST

export function readUsageChoice(cookie: string = document.cookie): UsageChoice | null {
  return (/(?:^|; )az_consent=(da|nu)(?:;|$)/.exec(cookie)?.[1] as UsageChoice | undefined) ?? null
}

/**
 * Adresa trimisă spre statistici: ruta, fără identificatorul brandului, fără filtre și fără hash (acolo stau tokenurile din
 * linkurile de invitație și de resetare). O rută necunoscută nu se trimite așa cum a fost scrisă.
 */
export function usagePath(pathname: string): string {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/' || path === '/login' || path === '/portfolio') return path
  const brand = /^\/brands\/[^/]+(?:\/([a-z-]+))?$/.exec(path)
  if (brand) return `/brands/${brand[1] ?? ''}`
  if (/^\/admin\/clients\/[^/]+$/.test(path)) return '/admin/clients/site'
  return /^\/admin(?:\/[a-z-]+)?$/.test(path) ? path : '/alta-pagina'
}

/** Adrese care doar trimit mai departe (`AppRoutes`): se măsoară pagina la care ajung, altfel intrarea s-ar număra dublu. */
const REDIRECTS = ['/', '/brands/', '/admin']

function page(pathname: string) {
  const path = usagePath(pathname)
  // Titlul paginii conține numele brandului: în locul lui se trimite tot ruta.
  return { page_location: `https://${HOST}${path}`, page_title: path, page_referrer: '' }
}

// GTM recunoaște comenzile doar ca obiect `arguments`, nu ca listă.
function gtag(..._args: unknown[]) {
  window.dataLayer!.push(arguments)
}

let loaded = false
let lastPath: string | null = null

/** Pornește măsurarea sau, dacă merge deja, notează pagina nouă. Prima vizualizare o trimite containerul la pornire. */
export function trackPage(pathname: string): void {
  const current = page(pathname)
  if (current.page_title === lastPath || REDIRECTS.includes(current.page_title)) return
  lastPath = current.page_title
  if (loaded) {
    gtag('set', current)
    gtag('event', 'page_view', current)
    return
  }
  loaded = true
  window.dataLayer = window.dataLayer ?? []
  window.dataLayer.push({ 'gtm.blocklist': BLOCKED_TAGS })
  gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' })
  gtag('set', current)
  gtag('js', new Date())
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtm.js?id=${GTM}`
  document.head.append(script)
}

export function saveUsageChoice(choice: UsageChoice): void {
  document.cookie = `az_consent=${choice}; max-age=15552000${COOKIE_SCOPE}` // 180 de zile
  if (choice === 'da') return
  for (const c of document.cookie.split('; ')) {
    const name = c.split('=')[0]!
    if (/^_ga(_|$)/.test(name)) document.cookie = `${name}=; max-age=0${COOKIE_SCOPE}`
  }
  if (loaded) window.location.reload() // scriptul deja pornit se oprește doar cu pagina
}

/** Redeschide întrebarea, din meniul contului. */
export const askUsageConsent = (): void => void window.dispatchEvent(new Event(ASK))
export function onAskUsageConsent(cb: () => void): () => void {
  window.addEventListener(ASK, cb)
  return () => window.removeEventListener(ASK, cb)
}
