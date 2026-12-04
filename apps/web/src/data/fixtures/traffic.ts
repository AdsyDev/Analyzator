import brandsFile from '../../../../../tests/fixtures/ui/brands.json'
import searchFile from '../../../../../tests/fixtures/ui/search.json'
import trafficFile from '../../../../../tests/fixtures/ui/traffic.json'
import { DEVICES, failed, notConnected, ready, type AiReferralWeek, type ClarityDeviceRow, type Device, type DeviceGroup, type QueryContext, type TrafficProvider, type TrafficChannel, type UxPageRow, type UxTrendWeek } from '../../contracts'
import { addDays, daysBetween, weekStart } from '../../lib/period'
import { fixtureMetrics } from './metrics'
import { unit } from './rng'

interface Check {
  id: string
  title: string
  note: string
  status: 'ok' | 'warning' | 'problem' | 'unknown'
}
const checks = trafficFile.checks as unknown as Record<string, Check[]>
const factors = trafficFile.clarity_device_factors as Record<string, Record<Device, number>>
const deviceShare = trafficFile.device_share as Record<Device, number>

const NO_SESSIONS = 'Traficul pe site nu este încă colectat pentru acest brand. Nu afișăm valori estimate.'
const NO_BEHAVIOR = 'Comportamentul pe site nu este încă colectat pentru acest brand. Nu afișăm valori estimate.'
/** Pragul de sesiuni al listei de pagini, ca valoarea implicită a serverului (`brand_ux_pages`). */
const UX_MIN_SESSIONS = 50
const pagesOf = (brandId: string) => (searchFile.brands as unknown as Record<string, { pages?: Array<{ url: string; base_clicks: number }> }>)[brandId]?.pages ?? []
const domainOf = (brandId: string) => (brandsFile.brands as Array<{ id: string; domain: string }>).find((b) => b.id === brandId)?.domain ?? 'exemplu.test'
const round1 = (v: number) => Math.round(v * 10) / 10

export function createTrafficFixtures({ allowed, now }: { allowed: Set<string>; now: () => Date }): TrafficProvider {
  const denied = failed<never>('Acces refuzat la acest spațiu de brand.')
  const sessions = (ctx: QueryContext) => fixtureMetrics(ctx, ['ga4_sessions'], now()).items[0]

  return {
    channels: async (ctx, device) => {
      if (!allowed.has(ctx.brandId)) return denied
      const s = sessions(ctx)
      if (!s || s.value === null) return notConnected(NO_SESSIONS)
      const total = s.value
      const factor = device ? deviceShare[device] : 1
      const channels = trafficFile.channels.map<TrafficChannel>((c) => {
        const n = Math.round(total * c.share * factor)
        return {
          channel: c.channel,
          sessions: n,
          // Cota și variația sunt stand-in pentru calculul serverului (doar fixtures).
          share_pct: Math.round(c.share * 1000) / 10,
          change_pct: c.change_pct,
          engagement_rate: c.engagement,
          key_events: Math.round(n * c.ke_rate),
        }
      })
      return ready({ channels, device, data_as_of: s.data_as_of })
    },

    aiReferrals: async (ctx) => {
      if (!allowed.has(ctx.brandId)) return denied
      const s = sessions(ctx)
      if (!s || s.value === null) return notConnected(NO_SESSIONS)
      const ai = trafficFile.channels.find((c) => c.channel === 'AI referrals')?.share ?? 0
      return ready({
        sources: trafficFile.ai_referrals.domains.map((d) => {
          const n = Math.round((s.value ?? 0) * ai * d.share)
          const ke = Math.round(n * d.ke_rate)
          return { domain: d.domain, sessions: n, key_events: ke, conversion_rate: n > 0 ? Math.round((1000 * ke) / n) / 10 : null }
        }),
        rules_version: trafficFile.ai_referrals.rules_version,
        rules_effective_from: trafficFile.ai_referrals.rules_effective_from,
        data_as_of: s.data_as_of,
      })
    },

    // Dispozitive și trepte fictive (doar pentru previzualizare): aceleași sesiuni ca la carduri, împărțite cu ponderi fixe.
    devices: async (ctx, device) => {
      if (!allowed.has(ctx.brandId)) return denied
      const [s, e] = fixtureMetrics(ctx, ['ga4_sessions', 'ga4_engaged_sessions'], now()).items
      if (!s || s.value === null) return notConnected(NO_SESSIONS)
      const total = s.value
      const mobile = Math.round(total * deviceShare.mobile)
      const tablet = Math.round(total * deviceShare.tablet)
      const split: Array<[DeviceGroup, number]> = [['mobile', mobile], ['desktop', total - mobile - tablet], ['tablet', tablet]]
      const devices = split.filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([d, n]) => ({ device: d, sessions: n, share_pct: total > 0 ? round1((100 * n) / total) : null }))
      // Treptele: pe toate dispozitivele sau doar pe cel ales (aceeași proporție de implicare, stand-in pentru server).
      const base = device ? (split.find(([d]) => d === device)?.[1] ?? 0) : total
      const engagedAll = e?.value ?? null
      const engaged = engagedAll === null || total === 0 ? null : Math.min(base, Math.round((engagedAll * base) / total))
      const withKey = engaged === null ? null : Math.round(engaged * (0.06 + 0.04 * unit(`${ctx.brandId}:funnel`)))
      return ready({
        device,
        sessions: total,
        devices,
        funnel: {
          sessions: base,
          engaged_sessions: engaged,
          key_event_sessions: withKey,
          engaged_pct: engaged === null || base === 0 ? null : round1((100 * engaged) / base),
          key_event_pct: withKey === null || base === 0 ? null : round1((100 * withKey) / base),
        },
        data_as_of: s.data_as_of,
      })
    },

    // Săptămâni fictive, deterministe (doar pentru previzualizare): totalul sursei din tabel, împărțit pe săptămâni.
    aiReferralWeeks: async (ctx) => {
      if (!allowed.has(ctx.brandId)) return denied
      const s = sessions(ctx)
      if (!s || s.value === null) return notConnected(NO_SESSIONS)
      const ai = trafficFile.channels.find((c) => c.channel === 'AI referrals')?.share ?? 0
      const weeks: AiReferralWeek[] = []
      const last = weekStart(ctx.period.to)
      for (let start = weekStart(ctx.period.from); start <= last; start = addDays(start, 7)) {
        const from = start < ctx.period.from ? ctx.period.from : start
        const end = addDays(start, 6)
        const to = end > ctx.period.to ? ctx.period.to : end
        weeks.push({ week_start: from, week_end: to, collected_days: daysBetween(from, to) + 1 })
      }
      const all = trafficFile.ai_referrals.domains.map((d) => {
        // Același total ca în tabelul „Surse AI”, împărțit pe săptămâni cu rest la cele mai mari fracții: suma se păstrează.
        const total = Math.round((s.value ?? 0) * ai * d.share)
        const weights = weeks.map((w) => w.collected_days * (0.7 + 0.6 * unit(`${ctx.brandId}:${d.domain}:${w.week_start}`)))
        const sum = weights.reduce((a, b) => a + b, 0) || 1
        const exact = weights.map((w) => (total * w) / sum)
        const values = exact.map(Math.floor)
        const byRemainder = exact.map((e, i) => ({ i, r: e - Math.floor(e) })).sort((a, b) => b.r - a.r || a.i - b.i)
        const missing = total - values.reduce((a, b) => a + b, 0)
        for (let k = 0; k < missing; k++) values[byRemainder[k % byRemainder.length]!.i]! += 1
        return { domain: d.domain, sessions: total, values }
      })
      all.sort((a, b) => b.sessions - a.sessions || a.domain.localeCompare(b.domain))
      const rest = all.slice(3)
      return ready({
        weeks,
        series: all.slice(0, 3),
        other: rest.length ? { domains: rest.length, sessions: rest.reduce((a, r) => a + r.sessions, 0), values: weeks.map((_, i) => rest.reduce((a, r) => a + (r.values[i] ?? 0), 0)) } : null,
        rules_version: trafficFile.ai_referrals.rules_version,
      })
    },

    clarityDevices: async (ctx) => {
      if (!allowed.has(ctx.brandId)) return denied
      const keys = Object.keys(factors)
      const { items } = fixtureMetrics(ctx, keys, now())
      if (items.every((i) => i.status === 'not_connected')) return notConnected('Comportamentul pe site nu este încă colectat pentru acest brand. Nu afișăm valori estimate.')
      const rows = items.map<ClarityDeviceRow>((i) => ({
        metric_key: i.metric_key,
        cells: Object.fromEntries(
          DEVICES.map((d) => {
            const f = factors[i.metric_key]?.[d] ?? 0
            // Defalcarea pe device: stand-in determinist (doar fixtures). Fără valoare în registru, fără valoare pe device.
            const value = i.value === null ? null : i.unit === 'count' ? Math.round(i.value * f) : Math.round(i.value * f * 10) / 10
            return [d, { value, status: i.status }]
          }),
        ) as ClarityDeviceRow['cells'],
      }))
      const dates = items.map((i) => i.data_as_of).filter((d): d is string => !!d).sort()
      return ready({ rows, data_as_of: dates[0] ?? null })
    },

    // Ponderi fictive, deterministe (doar pentru previzualizare). Un indicator fără valoare în registru rămâne fără valoare și aici.
    uxTrend: async (ctx) => {
      if (!allowed.has(ctx.brandId)) return denied
      const [dead, rage] = fixtureMetrics(ctx, ['clarity_dead_click_sessions', 'clarity_rage_click_sessions'], now()).items
      if (!dead || !rage || (dead.status === 'not_connected' && rage.status === 'not_connected')) return notConnected(NO_BEHAVIOR)
      const weeks: UxTrendWeek[] = []
      const last = weekStart(ctx.period.to)
      for (let start = weekStart(ctx.period.from); start <= last; start = addDays(start, 7)) {
        const from = start < ctx.period.from ? ctx.period.from : start
        const end = addDays(start, 6)
        const to = end > ctx.period.to ? ctx.period.to : end
        const days = daysBetween(from, to) + 1
        weeks.push({
          week_start: from,
          week_end: to,
          collected_days: days,
          sessions: Math.round(days * (380 + 120 * unit(`${ctx.brandId}:ux-sessions:${start}`))),
          dead_click_pct: dead.value === null ? null : round1(5.5 + 3 * unit(`${ctx.brandId}:ux-dead:${start}`)),
          rage_click_pct: rage.value === null ? null : round1(1.4 + 1.6 * unit(`${ctx.brandId}:ux-rage:${start}`)),
        })
      }
      return ready({ weeks })
    },

    // Paginile brandului din fixture, cu valori fictive și deterministe (doar pentru previzualizare).
    uxPages: async (ctx) => {
      if (!allowed.has(ctx.brandId)) return denied
      const [dead, rage] = fixtureMetrics(ctx, ['clarity_dead_click_sessions', 'clarity_rage_click_sessions'], now()).items
      if (!dead || !rage || (dead.status === 'not_connected' && rage.status === 'not_connected')) return notConnected(NO_BEHAVIOR)
      const days = daysBetween(ctx.period.from, ctx.period.to) + 1
      const all = pagesOf(ctx.brandId).map<UxPageRow>((p) => ({
        url: /^https?:\/\//.test(p.url) ? p.url : `https://${domainOf(ctx.brandId)}${p.url.startsWith('/') ? p.url : `/${p.url}`}`,
        sessions: Math.round(((p.base_clicks * days) / 28) * (1.3 + 0.6 * unit(`${ctx.brandId}:ux-page-sessions:${p.url}`))),
        dead_click_pct: dead.value === null ? null : round1(2 + 11 * unit(`${ctx.brandId}:ux-page-dead:${p.url}`)),
        rage_click_pct: rage.value === null ? null : round1(0.4 + 3.4 * unit(`${ctx.brandId}:ux-page-rage:${p.url}`)),
        scroll_depth: round1(32 + 40 * unit(`${ctx.brandId}:ux-page-scroll:${p.url}`)),
      })).filter((p) => p.sessions > 0)
      // Aceeași ordine ca pe server: clickurile fără efect descrescător, paginile fără valoare la urmă.
      const pages = all.filter((p) => p.sessions >= UX_MIN_SESSIONS).sort((a, b) => (b.dead_click_pct ?? -1) - (a.dead_click_pct ?? -1) || b.sessions - a.sessions || a.url.localeCompare(b.url))
      return ready({ min_sessions: UX_MIN_SESSIONS, total_pages: all.length, eligible_pages: pages.length, pages, data_as_of: dead.data_as_of ?? rage.data_as_of ?? null })
    },

    trackingQuality: async (ctx) => {
      if (!allowed.has(ctx.brandId)) return denied
      const list = checks[ctx.brandId]
      return list ? ready({ checks: list, checked_at: now().toISOString() }) : notConnected('Verificările de măsurare nu sunt configurate pentru acest brand.')
    },
  }
}
