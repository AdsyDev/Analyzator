import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { fakeFetch, noSleep, type FakeResponse } from '../../connectors/shared/test-helpers.ts'
import { dispatchWorkflow, hasRunSince, RETRY_DELAYS_MS, tokenProblem, type GithubDeps } from './github.ts'
import { runTick, tickFailed } from './run.ts'
import { dueEntries, localTime, parseSchedule, tickStart, type ScheduleConfig } from './schedule.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../..')
const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8')
const config = parseSchedule(JSON.parse(read('server/scheduler/schedule.json')))
const TOKEN = 'ghp_test_token_care_nu_trebuie_sa_apara'

function deps(responses: FakeResponse[] | ((url: string, i: number) => FakeResponse)) {
  const f = fakeFetch(responses)
  const s = noSleep()
  const d: GithubDeps = { fetch: f.fetch, sleep: s.sleep, token: TOKEN, repo: 'AdsyDev/Analyzator', ref: 'main' }
  return { d, calls: f.calls, delays: s.delays }
}
const names = (c: ScheduleConfig, iso: string) => dueEntries(c, new Date(iso)).map((e) => e.workflow)
const runs = (...created: string[]): FakeResponse => ({ status: 200, body: JSON.stringify({ workflow_runs: created.map((created_at) => ({ created_at })) }) })

describe('programul colectărilor (schedule.json)', () => {
  it('e valid: minute pe pasul turei, fără ora 3, fiecare workflow o singură dată', () => {
    assert.equal(config.timezone, 'Europe/Bucharest')
    assert.equal(config.tick_minutes, 5)
    assert.equal(new Set(config.entries.map((e) => e.workflow)).size, config.entries.length)
    for (const e of config.entries) {
      assert.equal(e.minute % config.tick_minutes, 0, e.workflow)
      assert.notEqual(e.hour, 3, e.workflow)
    }
  })

  it('pasul turei coincide cu cron-ul Worker-ului, care nu are adresă publică și nu conține secrete', () => {
    const wrangler = read('server/scheduler/wrangler.jsonc')
    assert.match(wrangler, new RegExp(`"crons": \\["\\*/${config.tick_minutes} \\* \\* \\* \\*"\\]`))
    assert.match(wrangler, /"workers_dev": false/)
    assert.doesNotMatch(wrangler, /GITHUB_TOKEN"\s*:/)
  })

  it('fiecare workflow programat există, primește „scheduled” și respectă comutatorul sursei și SCHEDULER_EXTERNAL', () => {
    // Colectorii pornesc doar cu sursa activată. Singura abatere: datele demonstrative (decizia CA-9), care nu apelează
    // niciun furnizor; fluxul lor e pornit implicit și se oprește cu DEMO_REFRESH_ENABLED = "false".
    const OPT_OUT: Record<string, string> = { 'demo-refresh-daily.yml': String.raw`vars\.DEMO_REFRESH_ENABLED != 'false'` }
    for (const e of config.entries) {
      const yml = read(`.github/workflows/${e.workflow}`)
      const on = OPT_OUT[e.workflow] ?? String.raw`vars\.CONNECTOR_[A-Z_]+_ENABLED == 'true'`
      assert.match(yml, /\n  workflow_dispatch:\n    inputs:\n/, e.workflow)
      assert.match(yml, /\n      scheduled:\n        description: [^\n]+\n        type: boolean\n        default: false\n/, e.workflow)
      // Pornirea de către programator cere comutatorul; cron-ul de rezervă tace când programatorul extern e pornit.
      assert.match(yml, new RegExp(String.raw`github\.event_name == 'workflow_dispatch' && \(format\('\{0\}', inputs\.scheduled\) != 'true' \|\| ${on}\)`), e.workflow)
      assert.match(yml, new RegExp(String.raw`github\.event_name == 'schedule' && vars\.SCHEDULER_EXTERNAL != 'true' && ${on}`), e.workflow)
      if (e.workflow in OPT_OUT) assert.doesNotMatch(yml, /CONNECTOR_[A-Z_]+_ENABLED/, e.workflow)
      assert.doesNotMatch(yml, /\n    if: github\.event_name == 'workflow_dispatch' \|\|/, e.workflow)
    }
  })

  it('respinge un program greșit, cu numele intrării', () => {
    const base = { timezone: 'Europe/Bucharest', tick_minutes: 5 }
    const entry = { workflow: 'a.yml', providers: [], kind: 'daily', hour: 5, minute: 15 }
    const bad = (entries: unknown[], extra: object = {}) => () => parseSchedule({ ...base, ...extra, entries })
    assert.throws(bad([{ ...entry, minute: 17 }]), /a\.yml: minutul trebuie să fie multiplu de 5/)
    assert.throws(bad([{ ...entry, hour: 3 }]), /a\.yml: ora 3 e interzisă/)
    assert.throws(bad([{ ...entry, kind: 'weekly' }]), /a\.yml: weekday între 0 și 6/)
    assert.throws(bad([{ ...entry, weekday: 2 }]), /a\.yml: o colectare zilnică nu are weekday/)
    assert.throws(bad([entry, entry]), /a\.yml: apare de două ori/)
    assert.throws(bad([{ ...entry, workflow: '../secret.yml' }]), /nume de workflow invalid/)
    assert.throws(bad([{ ...entry, hour: 24 }]), /a\.yml: oră invalidă/)
    assert.throws(bad([]), /lipsesc intrările/)
    assert.throws(bad([entry], { tick_minutes: 7 }), /tick_minutes/)
    assert.throws(bad([entry], { timezone: 'Marte/Olympus' }), /timezone necunoscut/)
    assert.throws(() => parseSchedule(null), /nu e un obiect/)
  })
})

describe('ora României', () => {
  it('iarna e UTC+2, vara UTC+3; ziua săptămânii e cea locală', () => {
    assert.deepEqual(localTime(new Date('2026-12-04T22:05:00Z'), 'Europe/Bucharest'), { weekday: 6, hour: 0, minute: 5 })
    assert.deepEqual(localTime(new Date('2026-07-07T03:00:00Z'), 'Europe/Bucharest'), { weekday: 2, hour: 6, minute: 0 })
    assert.deepEqual(localTime(new Date('2026-12-08T04:00:00Z'), 'Europe/Bucharest'), { weekday: 2, hour: 6, minute: 0 })
  })

  it('tura se rotunjește în jos la pas', () => {
    assert.equal(tickStart(new Date('2026-12-04T22:07:41Z'), 5).toISOString(), '2026-12-04T22:05:00.000Z')
    assert.equal(tickStart(new Date('2026-12-04T22:05:00Z'), 5).toISOString(), '2026-12-04T22:05:00.000Z')
  })

  it('colectările zilnice cad la aceeași oră locală iarna și vara', () => {
    assert.deepEqual(names(config, '2026-12-04T22:05:00Z'), ['clarity-daily.yml']) // 00:05, ora de iarnă
    assert.deepEqual(names(config, '2026-07-06T21:05:00Z'), ['clarity-daily.yml']) // 00:05, ora de vară
    assert.deepEqual(names(config, '2026-07-06T22:05:00Z'), []) // 01:05 vara: nimic
    assert.deepEqual(names(config, '2026-12-05T03:15:00Z'), ['planable-daily.yml'])
    assert.deepEqual(names(config, '2026-07-07T02:15:00Z'), ['planable-daily.yml'])
    assert.deepEqual(names(config, '2026-12-05T06:20:00Z'), ['airbyte-daily.yml'])
  })

  it('de la decizia BK, Google și inspecția de indexare se colectează în fiecare zi, la aceeași oră locală', () => {
    // sâmbătă 5 dec. (iarnă) și luni 6 iul. (vară): 06:00 și 07:30, ora României
    assert.deepEqual(names(config, '2026-12-05T04:00:00Z'), ['google-daily.yml'])
    assert.deepEqual(names(config, '2026-07-06T03:00:00Z'), ['google-daily.yml'])
    assert.deepEqual(names(config, '2026-12-05T05:30:00Z'), ['gsc-index-daily.yml'])
    assert.deepEqual(names(config, '2026-07-06T04:30:00Z'), ['gsc-index-daily.yml'])
  })

  it('colectările săptămânale pornesc doar în ziua lor: marți reclamele, reclamele concurenților și accesul roboților', () => {
    const DAILY = ['google-daily.yml']
    assert.deepEqual(names(config, '2026-12-08T04:00:00Z'), [...DAILY, 'google-ads-weekly.yml', 'meta-weekly.yml', 'tiktok-weekly.yml'])
    assert.deepEqual(names(config, '2026-12-09T04:00:00Z'), DAILY)
    assert.deepEqual(names(config, '2026-12-10T04:00:00Z'), DAILY)
    assert.deepEqual(names(config, '2026-12-08T05:45:00Z'), ['robots-weekly.yml'])
    assert.deepEqual(names(config, '2026-12-09T05:45:00Z'), [])
    // 07:00: răspunsurile AI din SE Visible în fiecare zi (decizia CF-24), iar marțea și reclamele concurenților.
    assert.deepEqual(names(config, '2026-12-08T05:00:00Z'), ['sevisible-daily.yml', 'ads-transparency-weekly.yml'])
    assert.deepEqual(names(config, '2026-12-09T05:00:00Z'), ['sevisible-daily.yml'])
  })

  it('într-o săptămână, fiecare colectare pornește exact de câte ori spune programul, și în săptămânile cu schimbarea orei', () => {
    // 29 martie 2026: trecerea la ora de vară; 25 octombrie 2026: trecerea la ora de iarnă.
    for (const start of ['2026-12-07T00:00:00Z', '2026-03-23T00:00:00Z', '2026-10-19T00:00:00Z']) {
      const count = new Map<string, number>()
      const t0 = Date.parse(start)
      for (let i = 0; i < 7 * 24 * 12; i++) for (const e of dueEntries(config, new Date(t0 + i * 300_000))) count.set(e.workflow, (count.get(e.workflow) ?? 0) + 1)
      for (const e of config.entries) assert.equal(count.get(e.workflow), e.kind === 'daily' ? 7 : 1, `${e.workflow} în săptămâna ${start}`)
    }
  })
})

describe('apelurile către GitHub', () => {
  it('pornirea trimite ramura și scheduled = true, cu tokenul doar în antet', async () => {
    const { d, calls } = deps([{ status: 204 }])
    assert.deepEqual(await dispatchWorkflow(d, 'planable-daily.yml'), { ok: true, attempts: 1 })
    assert.equal(calls[0]?.url, 'https://api.github.com/repos/AdsyDev/Analyzator/actions/workflows/planable-daily.yml/dispatches')
    assert.equal(calls[0]?.init?.method, 'POST')
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { ref: 'main', inputs: { scheduled: 'true' } })
    const headers = calls[0]?.init?.headers as Record<string, string>
    assert.equal(headers.authorization, `Bearer ${TOKEN}`)
    assert.equal(headers['user-agent'], 'analyzator-scheduler')
    assert.ok(!calls[0]?.url.includes(TOKEN) && !String(calls[0]?.init?.body).includes(TOKEN))
  })

  it('5xx, 429 și erorile de rețea se reîncearcă cu pauze; a treia reușită ajunge', async () => {
    const { d, calls, delays } = deps([{ status: 502 }, new Error('ECONNRESET'), { status: 204 }])
    assert.deepEqual(await dispatchWorkflow(d, 'clarity-daily.yml'), { ok: true, attempts: 3 })
    assert.equal(calls.length, 3)
    assert.deepEqual(delays, RETRY_DELAYS_MS)
  })

  it('după trei eșecuri tranzitorii: eșuat, cu motivul, fără token în mesaj', async () => {
    const { d, calls } = deps([{ status: 503 }, { status: 429 }, new Error(`fetch failed ${TOKEN}`)])
    const r = await dispatchWorkflow(d, 'clarity-daily.yml')
    assert.deepEqual(r, { ok: false, attempts: 3, status: null, reason: 'GitHub nu a putut fi contactat' })
    assert.equal(calls.length, 3)
    assert.ok(!JSON.stringify(r).includes(TOKEN))
  })

  it('401, 403, 404 și 422 sunt definitive: o singură încercare, cu un motiv pe înțeles', async () => {
    for (const [status, text] of [[401, /expirat sau șters/], [403, /Actions: Read and write/], [404, /nu e vizibil tokenului/], [422, /a respins cererea/]] as const) {
      const { d, calls, delays } = deps([{ status }])
      const r = await dispatchWorkflow(d, 'clarity-daily.yml')
      assert.equal(r.ok, false)
      assert.equal(calls.length, 1)
      assert.deepEqual(delays, [])
      assert.match(r.ok ? '' : r.reason, text)
    }
  })

  it('rularea recentă: găsită doar dacă e pornită de la momentul cerut încoace; necitit = null, nu „lipsește”', async () => {
    const since = new Date('2026-12-04T22:04:00Z')
    assert.equal(await hasRunSince(deps([runs('2026-12-04T22:05:03Z', '2026-12-03T22:05:02Z')]).d, 'clarity-daily.yml', since), true)
    assert.equal(await hasRunSince(deps([runs('2026-12-03T22:05:02Z')]).d, 'clarity-daily.yml', since), false)
    assert.equal(await hasRunSince(deps([runs()]).d, 'clarity-daily.yml', since), false)
    assert.equal(await hasRunSince(deps([{ status: 500 }]).d, 'clarity-daily.yml', since), null)
    assert.equal(await hasRunSince(deps([{ status: 200, body: 'nu e json' }]).d, 'clarity-daily.yml', since), null)
    assert.equal(await hasRunSince(deps([new Error('rețea')]).d, 'clarity-daily.yml', since), null)
    const { d, calls } = deps([runs()])
    await hasRunSince(d, 'clarity-daily.yml', since)
    assert.match(calls[0]?.url ?? '', /\/actions\/workflows\/clarity-daily\.yml\/runs\?event=workflow_dispatch&per_page=10$/)
  })

  it('verificarea tokenului: valid = null; refuzat = motivul; o pană GitHub nu e o problemă a tokenului', async () => {
    assert.equal(await tokenProblem(deps([{ status: 200, body: '{}' }]).d), null)
    assert.match((await tokenProblem(deps([{ status: 401 }]).d)) ?? '', /expirat sau șters/)
    assert.match((await tokenProblem(deps([{ status: 403 }]).d)) ?? '', /Actions: Read and write/)
    assert.equal(await tokenProblem(deps([{ status: 503 }]).d), null)
    assert.equal(await tokenProblem(deps([new Error('rețea')]).d), null)
  })
})

describe('o tură a programatorului', () => {
  const route = (handlers: { dispatch?: (workflow: string) => FakeResponse; runs?: (workflow: string) => FakeResponse; token?: FakeResponse }) => (url: string): FakeResponse => {
    const m = /\/workflows\/([^/]+)\/(dispatches|runs)/.exec(url)
    if (m?.[2] === 'dispatches') return handlers.dispatch?.(m[1] ?? '') ?? { status: 204 }
    if (m?.[2] === 'runs') return handlers.runs?.(m[1] ?? '') ?? runs()
    return handlers.token ?? { status: 200, body: '{}' }
  }
  const posted = (calls: Array<{ url: string; init?: RequestInit }>) => calls.filter((c) => c.init?.method === 'POST').map((c) => /workflows\/([^/]+)\//.exec(c.url)?.[1])

  it('la o tură fără nimic programat nu face niciun apel', async () => {
    const { d, calls } = deps(route({}))
    const r = await runTick(config, d, new Date('2026-12-04T13:25:00Z'))
    assert.deepEqual(r, { tick: '2026-12-04T13:25:00.000Z', started: [], restarted: [], failed: [], token_problem: null })
    assert.equal(calls.length, 0)
    assert.equal(tickFailed(r), false)
  })

  it('la ora programată pornește colectarea; chiar dacă Worker-ul e trezit cu câteva secunde mai târziu', async () => {
    const { d, calls } = deps(route({}))
    const r = await runTick(config, d, new Date('2026-12-04T22:05:09Z'))
    assert.deepEqual(r.started, ['clarity-daily.yml'])
    assert.deepEqual(posted(calls), ['clarity-daily.yml'])
    assert.equal(tickFailed(r), false)
  })

  it('marți la 06:00 pornește colectarea zilnică și cele trei săptămânale, fiecare o singură dată', async () => {
    const { d, calls } = deps(route({}))
    const r = await runTick(config, d, new Date('2026-12-08T04:00:00Z'))
    assert.deepEqual(r.started, ['google-daily.yml', 'google-ads-weekly.yml', 'meta-weekly.yml', 'tiktok-weekly.yml'])
    assert.deepEqual(posted(calls), r.started)
  })

  it('tura următoare: rularea există, deci nu se repornește nimic', async () => {
    const { d, calls } = deps(route({ runs: () => runs('2026-12-04T22:05:04Z') }))
    const r = await runTick(config, d, new Date('2026-12-04T22:10:00Z'))
    assert.deepEqual(r.restarted, [])
    assert.deepEqual(posted(calls), [])
    assert.equal(calls.length, 1)
  })

  it('tura următoare: rularea lipsește, deci colectarea se mai pornește o dată; a treia tură nu mai încearcă', async () => {
    const { d, calls } = deps(route({ runs: () => runs('2026-12-03T22:05:04Z') }))
    const r = await runTick(config, d, new Date('2026-12-04T22:10:00Z'))
    assert.deepEqual(r.restarted, ['clarity-daily.yml'])
    assert.deepEqual(posted(calls), ['clarity-daily.yml'])
    const third = deps(route({}))
    await runTick(config, third.d, new Date('2026-12-04T22:15:00Z'))
    assert.equal(third.calls.length, 0)
  })

  it('tura următoare: rulările nu pot fi citite, deci nu se repornește pe nevăzute', async () => {
    const { d, calls } = deps(route({ runs: () => ({ status: 502 }) }))
    const r = await runTick(config, d, new Date('2026-12-04T22:10:00Z'))
    assert.deepEqual(r.restarted, [])
    assert.deepEqual(posted(calls), [])
    assert.equal(tickFailed(r), false)
  })

  it('o pornire refuzată nu le oprește pe celelalte și apare ca eșec al turei, cu motivul', async () => {
    const { d } = deps(route({ dispatch: (w) => ({ status: w === 'meta-weekly.yml' ? 404 : 204 }) }))
    const r = await runTick(config, d, new Date('2026-12-08T04:00:00Z'))
    assert.deepEqual(r.started, ['google-daily.yml', 'google-ads-weekly.yml', 'tiktok-weekly.yml'])
    assert.deepEqual(r.failed, [{ workflow: 'meta-weekly.yml', reason: 'workflow-ul sau repo-ul nu e vizibil tokenului (după 1 încercare)' }])
    assert.equal(tickFailed(r), true)
    assert.ok(!JSON.stringify(r).includes(TOKEN))
  })

  it('la oră fixă verifică tokenul; unul refuzat face tura eșuată chiar fără colectări de pornit', async () => {
    const ok = deps(route({}))
    assert.equal((await runTick(config, ok.d, new Date('2026-12-04T13:00:00Z'))).token_problem, null)
    assert.equal(ok.calls.length, 1)
    const bad = deps(route({ token: { status: 401 } }))
    const r = await runTick(config, bad.d, new Date('2026-12-04T13:00:00Z'))
    assert.match(r.token_problem ?? '', /expirat sau șters/)
    assert.equal(tickFailed(r), true)
  })
})
