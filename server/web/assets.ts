// Răspunsul pentru un fișier din /assets/ (decizia CH). Cât se propagă o publicare, un server poate primi cererea unui fișier pe care încă nu îl are.
// Fallback-ul de SPA ar răspunde cu index.html și status 200, iar regula „immutable” l-ar păstra un an în locul fișierului.

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

/** Numele fișierelor din /assets/ conțin amprenta conținutului: un fișier găsit nu se mai schimbă niciodată. */
export const FOUND_CACHE = 'public, max-age=31536000, immutable'

export async function serveAsset(request: Request, assets: Env['ASSETS']): Promise<Response> {
  // Fără cereri condiționate: un browser care a păstrat index.html în locul fișierului ar primi „304, neschimbat”.
  const headers = new Headers(request.headers)
  headers.delete('if-none-match')
  headers.delete('if-modified-since')
  const found = await assets.fetch(new Request(request, { headers }))

  // În /assets/ nu există nicio pagină HTML, deci HTML înseamnă fallback-ul de SPA: fișierul lipsește.
  const isPage = (found.headers.get('content-type') ?? '').includes('text/html')
  const out = found.status === 200 && isPage
    ? new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    : new Response(found.body, found)
  out.headers.set('Cache-Control', out.status === 200 ? FOUND_CACHE : 'no-store')
  out.headers.set('X-Content-Type-Options', 'nosniff')
  return out
}
