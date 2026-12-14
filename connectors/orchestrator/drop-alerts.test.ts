// Date SINTETICE, doar în acest fișier de test.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { FakeDb as BaseFakeDb } from '../shared/test-helpers.ts'
import { DbError, type Row } from '../shared/supabase-rest.ts'
import { dropAlertMessage, enqueueDropAlerts, parseDropScan, thresholdFromEnv, type DropCandidate } from './drop-alerts.ts'
import { dispatchOpsNotifications } from './ops-notifications.ts'

class FakeDb extends BaseFakeDb {
  rows(table: string): Row[] {
    return (this.tables[table] ??= [])
  }
  override async select<T extends Row>(table: string, query: string): Promise<T[]> {
    return super.select<T>(table, query.replace(/&(order|limit|offset)=[^&]*/g, ''))
  }
}

const T1 = '10000000-0000-0000-0000-000000000001'
const T2 = '10000000-0000-0000-0000-000000000002'
const B1 = '20000000-0000-0000-0000-000000000011'
const B3 = '20000000-0000-0000-0000-000000000021'

const sessions: DropCandidate = {
  tenant_id: T1, brand_id: B1, brand_name: 'Brand A', metric_key: 'ga4_sessions', metric_name: 'Sesiuni', source: 'ga4', unit: 'count',
  value: 1361, comparison_value: 6574, relative_change: -79.297231,
  period: { start: '2026-11-30', end: '2026-12-06' }, comparison_period: { start: '2026-11-23', end: '2026-11-29' },
  driver: { dimension: 'channel', label: 'Paid Search', value: 380, comparison_value: 4900, relative_change: -92.244898 },
}
const sov: DropCandidate = {
  ...sessions, tenant_id: T2, brand_id: B3, brand_name: 'Brand C', metric_key: 'ai_sov', metric_name: 'Share of voice în AI', source: 'sevisible', unit: 'percent',
  value: 12.5, comparison_value: 25, relative_change: -50, driver: null,
}
const scan = (candidates: DropCandidate[], threshold = 30) => ({ threshold_percent: threshold, min_base: 100, period: { start: '2026-11-30', end: '2026-12-06' }, candidates })

function seed(candidates: DropCandidate[], extra: Record<string, Row[]> = {}) {
  const db = new FakeDb({
    brands: [
      { id: B1, tenant_id: T1, name: 'Brand A', status: 'active' },
      { id: B3, tenant_id: T2, name: 'Brand C', status: 'active' },
    ],
    ...extra,
  })
  const calls: Row[] = []
  db.rpcs.metric_drop_candidates = (args) => {
    calls.push(args)
    return scan(candidates, typeof args.p_threshold_percent === 'number' ? args.p_threshold_percent : 30)
  }
  return { db, calls }
}

describe('alerta la scăderi bruște: pragul', () => {
  test('fără variabilă, pragul rămâne cel al funcției SQL', () => {
    assert.equal(thresholdFromEnv({}), undefined)
    assert.equal(thresholdFromEnv({ DROP_ALERT_THRESHOLD_PERCENT: '  ' }), undefined)
  })
  test('o valoare validă, și cu virgulă', () => {
    assert.equal(thresholdFromEnv({ DROP_ALERT_THRESHOLD_PERCENT: '25' }), 25)
    assert.equal(thresholdFromEnv({ DROP_ALERT_THRESHOLD_PERCENT: '12,5' }), 12.5)
  })
  test('o valoare greșită oprește rularea, nu devine prag implicit', () => {
    for (const bad of ['abc', '0', '-5', '101', '30%']) assert.throws(() => thresholdFromEnv({ DROP_ALERT_THRESHOLD_PERCENT: bad }), /DROP_ALERT_THRESHOLD_PERCENT invalid/)
  })
})

describe('alerta la scăderi bruște: textul', () => {
  test('brandul, indicatorul, cele două săptămâni, canalul și pragul', () => {
    const m = dropAlertMessage(sessions, 30, 'https://app.exemplu.ro/')
    assert.equal(m.subject, '[Analyzator] Scădere bruscă: Sesiuni, Brand A, cu 79,3 % mai puțin')
    assert.deepEqual(m.body.split('\n'), [
      'Indicatorul „Sesiuni” al brandului Brand A a scăzut cu 79,3 % față de săptămâna dinainte.',
      '',
      'Săptămâna 30.11.2026 - 06.12.2026: 1.361',
      'Săptămâna 23.11.2026 - 29.11.2026: 6.574',
      'Cea mai mare scădere: canalul Paid Search, de la 4.900 la 380 (cu 92,2 % mai puțin).',
      '',
      'Este un semnal automat, calculat pe date complete în ambele săptămâni. Cauza nu e verificată: poate fi o campanie oprită, o schimbare de măsurare sau o scădere reală.',
      'Pragul alertei: 30 %.',
      `Brandul în aplicație: https://app.exemplu.ro/brands/${B1}`,
    ])
  })
  test('fără defalcare și fără adresa aplicației, rândurile lor lipsesc; procentele își păstrează unitatea', () => {
    const m = dropAlertMessage(sov, 30)
    assert.ok(!m.body.includes('Cea mai mare scădere'))
    assert.ok(!m.body.includes('Brandul în aplicație'))
    assert.ok(m.body.includes('Săptămâna 30.11.2026 - 06.12.2026: 12,5 %'))
    assert.ok(m.body.includes('Săptămâna 23.11.2026 - 29.11.2026: 25 %'))
  })
  test('textul nu numește instrumentul de colectare', () => {
    const m = dropAlertMessage(sessions, 30, 'https://app.exemplu.ro')
    assert.doesNotMatch(`${m.subject}\n${m.body}`, /ga4|GA4|Google Analytics|sevisible|SE Visible|seranking|SE Ranking/i)
  })
})

describe('alerta la scăderi bruște: răspunsul serverului', () => {
  test('un răspuns valid trece neschimbat', () => {
    assert.deepEqual(parseDropScan(scan([sessions, sov])).candidates, [sessions, sov])
  })
  test('un câmp lipsă sau de alt tip e refuzat, nu completat', () => {
    assert.throws(() => parseDropScan(null), /răspuns invalid/)
    assert.throws(() => parseDropScan({ ...scan([]), candidates: 'x' }), /răspuns invalid/)
    assert.throws(() => parseDropScan(scan([{ ...sessions, value: null as unknown as number }])), /value invalid/)
    assert.throws(() => parseDropScan(scan([{ ...sessions, relative_change: '−79' as unknown as number }])), /relative_change invalid/)
    assert.throws(() => parseDropScan(scan([{ ...sessions, tenant_id: 'x' }])), /tenant_id/)
    assert.throws(() => parseDropScan(scan([{ ...sessions, metric_key: 'ga4_sessions&kind=eq.x' }])), /metric_key/)
    assert.throws(() => parseDropScan(scan([{ ...sessions, period: { start: '2026-11-30&x', end: '2026-12-06' } }])), /period invalid/)
  })
})

describe('alerta la scăderi bruște: coada', () => {
  test('o alertă nouă per candidat, cu clientul, brandul, metrica și săptămâna lui', async () => {
    const { db, calls } = seed([sessions, sov])
    const r = await enqueueDropAlerts({ db, env: { APP_BASE_URL: 'https://app.exemplu.ro' } })
    assert.deepEqual(r, { period: { start: '2026-11-30', end: '2026-12-06' }, threshold_percent: 30, candidates: 2, enqueued: 2, already_queued: 0 })
    assert.deepEqual(calls, [{}], 'fără variabilă, funcția e chemată fără prag')
    assert.deepEqual(
      db.rows('ops_notifications').map((n) => [n.tenant_id, n.brand_id, n.kind, n.source, n.metric_key, n.period_start, n.sync_run_id]),
      [[T1, B1, 'metric_drop', 'ga4', 'ga4_sessions', '2026-11-30', undefined], [T2, B3, 'metric_drop', 'sevisible', 'ai_sov', '2026-11-30', undefined]],
    )
    assert.ok(String(db.rows('ops_notifications')[0]!.body).includes(`/brands/${B1}`))
  })
  test('a doua rulare nu repetă alertele, nici pe cele deja trimise', async () => {
    const { db } = seed([sessions])
    await enqueueDropAlerts({ db, env: {} })
    Object.assign(db.rows('ops_notifications')[0]!, { status: 'sent' })
    const again = await enqueueDropAlerts({ db, env: {} })
    assert.deepEqual([again.enqueued, again.already_queued], [0, 1])
    assert.equal(db.rows('ops_notifications').length, 1)
  })
  test('aceeași metrică la alt client e altă alertă', async () => {
    const other = { ...sessions, tenant_id: T2, brand_id: B3, brand_name: 'Brand C' }
    const { db } = seed([sessions, other])
    const r = await enqueueDropAlerts({ db, env: {} })
    assert.equal(r.enqueued, 2)
    assert.deepEqual(db.rows('ops_notifications').map((n) => n.tenant_id), [T1, T2])
  })
  test('pragul din variabilă ajunge la funcția SQL', async () => {
    const { db, calls } = seed([])
    const r = await enqueueDropAlerts({ db, env: { DROP_ALERT_THRESHOLD_PERCENT: '45' } })
    assert.deepEqual(calls, [{ p_threshold_percent: 45 }])
    assert.equal(r.threshold_percent, 45)
  })
  test('un candidat cu brandul altui client oprește rularea, fără nicio scriere', async () => {
    const { db } = seed([{ ...sessions, tenant_id: T2 }])
    await assert.rejects(enqueueDropAlerts({ db, env: {} }), /nu aparține clientului/)
    assert.equal(db.rows('ops_notifications').length, 0)
  })
  test('cheia unică lovită de o rulare simultană e numărată ca alertă existentă', async () => {
    const { db } = seed([sessions])
    db.insert = async () => {
      throw new DbError('POST ops_notifications: HTTP 409 duplicate key', 409)
    }
    const r = await enqueueDropAlerts({ db, env: {} })
    assert.deepEqual([r.enqueued, r.already_queued], [0, 1])
  })
  test('altă eroare de scriere nu e înghițită', async () => {
    const { db } = seed([sessions])
    db.insert = async () => {
      throw new DbError('POST ops_notifications: HTTP 500', 500)
    }
    await assert.rejects(enqueueDropAlerts({ db, env: {} }), /HTTP 500/)
  })
  test('alerta pleacă doar la contactele interne ale clientului ei', async () => {
    const { db } = seed([sessions], { alert_contacts: [{ tenant_id: T1, email: 'ops@agentie.ro', active: true }, { tenant_id: T2, email: 'alt@agentie.ro', active: true }] })
    await enqueueDropAlerts({ db, env: {} })
    Object.assign(db.rows('ops_notifications')[0]!, { id: '80000000-0000-0000-0000-0000000000a1', status: 'pending', attempts: 0, last_error: null })
    const sent: Array<Record<string, unknown>> = []
    const fetch = async (_url: string, init: RequestInit = {}) => {
      sent.push(JSON.parse(String(init.body)))
      return new Response(JSON.stringify({ id: 'm1' }), { status: 200 })
    }
    const r = await dispatchOpsNotifications({ db, fetch, env: { RESEND_API_KEY: 're_test_KEY_DO_NOT_LOG', OPS_FROM_EMAIL: 'Analyzator <ops@exemplu.ro>' }, now: () => new Date('2026-12-10T07:00:00Z') })
    assert.equal(r.sent, 1)
    assert.deepEqual(sent[0]!.to, ['ops@agentie.ro'])
    assert.equal(sent[0]!.subject, '[Analyzator] Scădere bruscă: Sesiuni, Brand A, cu 79,3 % mai puțin')
  })
})
