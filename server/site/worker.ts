// Worker-ul site-ului de prezentare. De aici se exportă doar handlerul: Cloudflare refuză la pornire un modul principal
// care exportă și constante.
import { handleSite, type Env } from './site.ts'

export default {
  fetch: (request: Request, env: Env): Promise<Response> => handleSite(request, env.ASSETS),
}
