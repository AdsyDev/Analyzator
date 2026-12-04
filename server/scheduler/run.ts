// O tură a programatorului: ce face Worker-ul de fiecare dată când e trezit. Fără ceas propriu și fără stare păstrată.
//
//   1. Reverificare: colectările programate la tura trecută trebuie să aibă deja o rulare în GitHub. Dacă una lipsește,
//      se mai pornește o dată (o pornire acceptată de GitHub poate, rar, să nu creeze rularea).
//   2. Pornire: colectările programate la tura aceasta.
//   3. O dată pe oră, verificarea tokenului, ca expirarea lui să apară în jurnal înaintea primei colectări ratate.

import { dispatchWorkflow, hasRunSince, tokenProblem, type GithubDeps } from './github.ts'
import { dueEntries, tickStart, type ScheduleConfig } from './schedule.ts'

export type TickReport = {
  tick: string
  started: string[]
  restarted: string[]
  failed: Array<{ workflow: string; reason: string }>
  token_problem: string | null
}

/** Marja pentru ceasul GitHub la reverificare. */
const CLOCK_SLACK_MS = 60_000

export async function runTick(config: ScheduleConfig, deps: GithubDeps, scheduledAt: Date): Promise<TickReport> {
  const tick = tickStart(scheduledAt, config.tick_minutes)
  const previous = new Date(tick.getTime() - config.tick_minutes * 60_000)
  const report: TickReport = { tick: tick.toISOString(), started: [], restarted: [], failed: [], token_problem: null }

  const start = async (workflow: string, into: string[]) => {
    const r = await dispatchWorkflow(deps, workflow)
    if (r.ok) into.push(workflow)
    else report.failed.push({ workflow, reason: `${r.reason} (după ${r.attempts} ${r.attempts === 1 ? 'încercare' : 'încercări'})` })
  }

  for (const e of dueEntries(config, previous)) {
    const seen = await hasRunSince(deps, e.workflow, new Date(previous.getTime() - CLOCK_SLACK_MS))
    // `null` = nu s-a putut citi: nu se repornește pe nevăzute, ca o colectare să nu ruleze de două ori.
    if (seen === false) await start(e.workflow, report.restarted)
  }
  for (const e of dueEntries(config, tick)) await start(e.workflow, report.started)

  if (tick.getUTCMinutes() === 0) report.token_problem = await tokenProblem(deps)
  return report
}

/** `true` dacă tura a avut o problemă care trebuie să apară ca eroare a Worker-ului. */
export const tickFailed = (r: TickReport): boolean => r.failed.length > 0 || r.token_problem !== null
