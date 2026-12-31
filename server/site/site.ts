// Cererile site-ului de prezentare (decizia CI). Site-ul e static; Worker-ul se ocupă doar de adrese.

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

export const SITE_HOST = 'analyzator.ro'
const APP = 'https://app.analyzator.ro'

/** Adrese vechi ale aplicației, de pe vremea când stătea pe analyzator.ro. Linkurile din emailuri trebuie să ducă undeva. */
const TO_APP: Readonly<Record<string, string>> = {
  '/auth/login': `${APP}/login`,
  '/login': `${APP}/login`,
}

export async function handleSite(request: Request, assets: Env['ASSETS']): Promise<Response> {
  const url = new URL(request.url)
  const path = url.pathname.replace(/\/+$/, '')
  // Vechiul dashboard avea subpagini care nu există în aplicație: toate duc la prima ei pagină.
  if (path === '/dashboard' || path.startsWith('/dashboard/')) return Response.redirect(`${APP}/`, 301)
  const target = TO_APP[path]
  if (target) return Response.redirect(target + url.search, 301)
  // O singură adresă pentru motoarele de căutare: fără www și cu https.
  if (url.hostname === `www.${SITE_HOST}` || (url.hostname === SITE_HOST && url.protocol === 'http:')) {
    return Response.redirect(`https://${SITE_HOST}${url.pathname}${url.search}`, 301)
  }

  const found = await assets.fetch(request)
  if (url.hostname === SITE_HOST) return found
  // Adresa de probă (workers.dev) arată același site: motoarele de căutare nu trebuie să o indexeze.
  const out = new Response(found.body, found)
  out.headers.set('X-Robots-Tag', 'noindex')
  return out
}
