// Worker-ul aplicației web: primește doar cererile din /assets/ (`run_worker_first` din wrangler.jsonc). Restul rutelor
// le servește direct Cloudflare, cu index.html pentru orice cale fără fișier. De aici se exportă doar handlerul: Cloudflare
// refuză la pornire un modul principal care exportă și constante.
import { serveAsset, type Env } from './assets.ts'

export default {
  fetch: (request: Request, env: Env): Promise<Response> => serveAsset(request, env.ASSETS),
}
