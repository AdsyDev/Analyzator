// Worker-ul `analyzator-scheduler` (Cloudflare, Cron Triggers): pornește colectările din GitHub Actions la ora României.
// Fără rută publică: are doar handlerul `scheduled`. Configurare: `wrangler.jsonc` din acest director; pași în
// docs/runbook.md, „Programatorul colectărilor”. Secret: GITHUB_TOKEN (token fine-grained, Actions: Read and write).

import raw from './schedule.json' with { type: 'json' }
import { runTick, tickFailed } from './run.ts'
import { parseSchedule } from './schedule.ts'

type Env = { GITHUB_TOKEN?: string; GITHUB_REPO?: string; GITHUB_REF?: string }
type ScheduledController = { scheduledTime: number; cron: string }

const REPO = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/
const REF = /^[A-Za-z0-9_./-]{1,100}$/

export default {
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    const config = parseSchedule(raw)
    const token = env.GITHUB_TOKEN?.trim() ?? ''
    if (token === '') throw new Error('Lipsește secretul GITHUB_TOKEN al Worker-ului; nicio colectare nu poate fi pornită.')
    const repo = env.GITHUB_REPO ?? ''
    const ref = env.GITHUB_REF ?? 'main'
    if (!REPO.test(repo) || !REF.test(ref)) throw new Error('GITHUB_REPO sau GITHUB_REF are o valoare invalidă în configurarea Worker-ului.')

    const report = await runTick(
      config,
      { fetch: (url, init) => fetch(url, init), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), token, repo, ref },
      new Date(controller.scheduledTime),
    )
    const quiet = report.started.length === 0 && report.restarted.length === 0 && !tickFailed(report)
    if (!quiet) console.log(JSON.stringify(report))
    // O eroare aruncată marchează tura ca eșuată în Cloudflare, unde se vede fără a citi jurnalul.
    if (tickFailed(report)) {
      const parts = report.failed.map((f) => `${f.workflow}: ${f.reason}`)
      if (report.token_problem) parts.push(`verificarea tokenului: ${report.token_problem}`)
      throw new Error(`Programatorul nu a putut porni tot: ${parts.join('; ')}`)
    }
  },
}
