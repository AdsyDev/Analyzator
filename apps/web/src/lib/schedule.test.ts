import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { COLLECTION_SCHEDULE, NOT_YET_SCHEDULED, nextScheduledRun, nextScheduledRunFor, type Schedule } from './schedule'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

type Entry = { workflow: string; providers: string[]; kind: 'daily' | 'weekly'; weekday?: number; hour: number; minute: number }
const SCHEDULER = JSON.parse(readFileSync(resolve(ROOT, 'server/scheduler/schedule.json'), 'utf8')) as { timezone: string; entries: Entry[] }

describe('programarea colectării', () => {
  it('coincide cu programul din care programatorul extern pornește colectările (server/scheduler/schedule.json)', () => {
    expect(SCHEDULER.timezone).toBe('Europe/Bucharest')
    const fromScheduler: Record<string, Schedule> = {}
    for (const e of SCHEDULER.entries) {
      const s: Schedule = e.kind === 'weekly' ? { kind: 'weekly', weekday: e.weekday ?? -1, hour: e.hour, minute: e.minute } : { kind: 'daily', hour: e.hour, minute: e.minute }
      for (const provider of e.providers) {
        expect(fromScheduler[provider], `${provider} apare la două colectări`).toBeUndefined()
        fromScheduler[provider] = s
      }
    }
    expect(fromScheduler).toEqual(COLLECTION_SCHEDULE)
  })

  it('săptămânal (reclamele): următoarea marți la 06:00, ora României (04:00 UTC iarna); în ziua rulării, după oră, trece la săptămâna următoare', () => {
    expect(nextScheduledRun('google_ads', new Date('2026-11-10T03:59:00Z'))?.toISOString()).toBe('2026-11-10T04:00:00.000Z')
    expect(nextScheduledRun('google_ads', new Date('2026-11-10T04:00:00Z'))?.toISOString()).toBe('2026-11-17T04:00:00.000Z')
    expect(nextScheduledRun('meta_ads', new Date('2026-11-13T12:00:00Z'))?.toISOString()).toBe('2026-11-17T04:00:00.000Z')
  })

  it('Google Analytics și Search Console se colectează zilnic la 06:00, ora României (decizia BK): azi sau mâine', () => {
    for (const provider of ['ga4', 'gsc'] as const) {
      expect(COLLECTION_SCHEDULE[provider]).toEqual({ kind: 'daily', hour: 6, minute: 0 })
      expect(nextScheduledRun(provider, new Date('2026-11-13T03:59:00Z'))?.toISOString()).toBe('2026-11-13T04:00:00.000Z')
      expect(nextScheduledRun(provider, new Date('2026-11-13T04:00:00Z'))?.toISOString()).toBe('2026-11-14T04:00:00.000Z')
    }
    expect(nextScheduledRunFor(['gsc', 'ga4'], new Date('2026-11-13T12:00:00Z'))?.toISOString()).toBe('2026-11-14T04:00:00.000Z')
  })

  it('nicio sursă nu mai e fără program: SE Visible rulează zilnic la 07:00, ora României (decizia CF)', () => {
    expect(NOT_YET_SCHEDULED).toEqual([])
    expect(COLLECTION_SCHEDULE.sevisible).toEqual({ kind: 'daily', hour: 7, minute: 0 })
    expect(nextScheduledRun('sevisible', new Date('2026-12-16T04:59:00Z'))?.toISOString()).toBe('2026-12-16T05:00:00.000Z')
    expect(nextScheduledRun('sevisible', new Date('2026-12-16T05:00:00Z'))?.toISOString()).toBe('2026-12-17T05:00:00.000Z')
  })

  it('SE Ranking rulează zilnic la 06:30, ora României (decizia CF): azi sau mâine', () => {
    expect(COLLECTION_SCHEDULE.seranking).toEqual({ kind: 'daily', hour: 6, minute: 30 })
    expect(nextScheduledRun('seranking', new Date('2026-12-16T04:29:00Z'))?.toISOString()).toBe('2026-12-16T04:30:00.000Z')
    expect(nextScheduledRun('seranking', new Date('2026-12-16T04:30:00Z'))?.toISOString()).toBe('2026-12-17T04:30:00.000Z')
  })

  it('zilnic (Clarity): la 00:05, ora României (22:05 UTC iarna), azi sau mâine', () => {
    expect(nextScheduledRun('clarity', new Date('2026-11-10T12:00:00Z'))?.toISOString()).toBe('2026-11-10T22:05:00.000Z')
    expect(nextScheduledRun('clarity', new Date('2026-11-10T23:00:00Z'))?.toISOString()).toBe('2026-11-11T22:05:00.000Z')
  })

  it('Planable rulează zilnic la 05:15, ora României (deciziile BI și BJ): azi sau mâine', () => {
    expect(COLLECTION_SCHEDULE.planable).toEqual({ kind: 'daily', hour: 5, minute: 15 })
    expect(nextScheduledRun('planable', new Date('2026-12-04T03:14:00Z'))?.toISOString()).toBe('2026-12-04T03:15:00.000Z')
    expect(nextScheduledRun('planable', new Date('2026-12-04T03:15:00Z'))?.toISOString()).toBe('2026-12-05T03:15:00.000Z')
    // Un modul care citește și reclamele (marțea), și Planable: cea mai apropiată rulare e cea zilnică.
    expect(nextScheduledRunFor(['google_ads', 'planable'], new Date('2026-12-04T12:00:00Z'))?.toISOString()).toBe('2026-12-05T03:15:00.000Z')
  })

  it('ora e cea a României tot anul: vara rularea cade cu o oră mai devreme în UTC, la aceeași oră locală', () => {
    // Iarna (UTC+2): marți 06:00 = 04:00 UTC. Vara (UTC+3): marți 06:00 = 03:00 UTC.
    expect(nextScheduledRun('google_ads', new Date('2026-12-07T12:00:00Z'))?.toISOString()).toBe('2026-12-08T04:00:00.000Z')
    expect(nextScheduledRun('google_ads', new Date('2026-07-06T12:00:00Z'))?.toISOString()).toBe('2026-07-07T03:00:00.000Z')
    expect(nextScheduledRun('ga4', new Date('2026-07-06T12:00:00Z'))?.toISOString()).toBe('2026-07-07T03:00:00.000Z')
    expect(nextScheduledRun('clarity', new Date('2026-07-06T12:00:00Z'))?.toISOString()).toBe('2026-07-06T21:05:00.000Z')
    expect(nextScheduledRun('airbyte', new Date('2026-07-06T12:00:00Z'))?.toISOString()).toBe('2026-07-07T05:20:00.000Z')
  })

  it('în săptămânile cu schimbarea orei, rularea rămâne la ora locală din program', () => {
    // 29 martie 2026, 03:00 → 04:00 (ora de vară): sâmbătă seara, următorul Planable e duminică la 05:15 EEST = 02:15 UTC.
    expect(nextScheduledRun('planable', new Date('2026-03-28T20:00:00Z'))?.toISOString()).toBe('2026-03-29T02:15:00.000Z')
    expect(nextScheduledRun('clarity', new Date('2026-03-28T20:00:00Z'))?.toISOString()).toBe('2026-03-28T22:05:00.000Z')
    // 25 octombrie 2026, 04:00 → 03:00 (ora de iarnă): duminică la 05:15 EET = 03:15 UTC; Clarity de după: luni 00:05 EET.
    expect(nextScheduledRun('planable', new Date('2026-10-24T20:00:00Z'))?.toISOString()).toBe('2026-10-25T03:15:00.000Z')
    expect(nextScheduledRun('clarity', new Date('2026-10-25T12:00:00Z'))?.toISOString()).toBe('2026-10-25T22:05:00.000Z')
    // Marțea de după trecerea la ora de vară: 06:00 EEST = 03:00 UTC; zilnic, a doua zi la aceeași oră locală.
    expect(nextScheduledRun('google_ads', new Date('2026-03-29T12:00:00Z'))?.toISOString()).toBe('2026-03-31T03:00:00.000Z')
    expect(nextScheduledRun('gsc', new Date('2026-03-29T12:00:00Z'))?.toISOString()).toBe('2026-03-30T03:00:00.000Z')
  })

  it('o sursă fără programare nu are estimare; dintre mai multe surse se alege cea mai apropiată', () => {
    expect(nextScheduledRun('csv_import', new Date('2026-11-10T12:00:00Z'))).toBeNull()
    expect(nextScheduledRunFor(['csv_import'], new Date('2026-11-10T12:00:00Z'))).toBeNull()
    expect(nextScheduledRunFor(['google_ads', 'clarity'], new Date('2026-11-10T12:00:00Z'))?.toISOString()).toBe('2026-11-10T22:05:00.000Z')
  })
})
