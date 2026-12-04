import type { DataChannel, DataChannelKey, DataIssue, DataStatus, IsoDate, IsoDateTime } from '../../contracts'

/** Starea unei surse în fișierul de previzualizare (`tests/fixtures/ui/sources.json`). */
export interface FixtureSourceStatus {
  provider: string
  state: string
  data_days_ago: number | null
  imported_days_ago: number | null
}

/** Canalele, cu sursa lor din fișierul de previzualizare și toleranța din registru. */
const CATALOG: ReadonlyArray<{ key: DataChannelKey; source: string; provider: string; unit: 'day' | 'week' | null; grace: number }> = [
  { key: 'ai', source: 'seomonitor', provider: 'seomonitor', unit: 'week', grace: 7 },
  { key: 'rank', source: 'seomonitor', provider: 'seomonitor', unit: 'day', grace: 7 },
  { key: 'gsc', source: 'gsc', provider: 'gsc', unit: 'day', grace: 10 },
  { key: 'ga4', source: 'ga4', provider: 'ga4', unit: 'day', grace: 8 },
  { key: 'clarity', source: 'clarity', provider: 'clarity', unit: 'day', grace: 1 },
  { key: 'social', source: 'planable_analytics', provider: 'planable', unit: 'day', grace: 14 },
  { key: 'mentions', source: 'planable_listening', provider: 'planable', unit: null, grace: 14 },
  { key: 'google_ads', source: 'google_ads', provider: 'google_ads', unit: 'day', grace: 14 },
  { key: 'meta_ads', source: 'meta_ads', provider: 'meta_ads', unit: 'day', grace: 14 },
  { key: 'tiktok_ads', source: 'tiktok_ads', provider: 'tiktok_ads', unit: 'day', grace: 14 },
]
const DAYS = 28

interface Clock {
  today: IsoDate
  daysAgo: (n: number) => IsoDate
  instantDaysAgo: (n: number, hour?: number) => IsoDateTime
}

/**
 * Stand-in pentru `brand_data_status`, doar în previzualizare: stările vin din fișierul de previzualizare, iar acoperirea e
 * dedusă din vechimea ultimei zile cu date, ca ecranul să aibă ce desena. În staging și producție totul vine de la server.
 */
export function fixtureDataStatus(statuses: readonly FixtureSourceStatus[], clock: Clock, definitions: { total: number; draft: number }): DataStatus {
  const channels: DataChannel[] = CATALOG.map((c) => {
    const s = statuses.find((x) => x.provider === c.provider)
    const off = !s || s.state === 'not_connected'
    const state: DataChannel['state'] = off ? 'not_connected' : s.state === 'error' ? 'failing' : s.data_days_ago === null ? 'no_data' : s.state === 'stale' ? 'delayed' : 'current'
    const age = off ? null : s.data_days_ago
    const unit = off ? null : c.unit
    const covered = unit === null ? null : age === null ? 0 : unit === 'week' ? (age <= 7 ? 4 : 3) : Math.max(0, DAYS - Math.max(0, age - 1))
    const expected = unit === null ? null : unit === 'week' ? DAYS / 7 : DAYS
    const imported = off || s.imported_days_ago === null ? null : clock.instantDaysAgo(s.imported_days_ago, 6)
    const failed = state === 'failing'
    return {
      key: c.key,
      source: c.source,
      state,
      reason: off ? 'no_connection' : failed ? 'credential_invalid' : null,
      data_as_of: age === null ? null : clock.daysAgo(age),
      grace_days: c.grace,
      coverage_unit: unit,
      covered,
      expected,
      coverage: covered === null || expected === null ? null : Math.round((10_000 * covered) / expected) / 10_000,
      last_import_at: imported,
      last_import_method: imported ? 'api' : null,
      last_run_at: imported,
      last_run_status: off ? null : failed ? 'failed' : s.state === 'partial' ? 'partial' : 'succeeded',
      last_run_errors: failed ? [{ code: 'credential_invalid', dimension: null }] : s?.state === 'partial' ? [{ code: 'empty_payload', dimension: null }] : [],
      last_run_coverage: null,
      consecutive_failures: failed ? 2 : 0,
    }
  })

  const issues: DataIssue[] = [
    ...channels.filter((c) => c.state === 'failing').map<DataIssue>((c) => ({ code: 'failing', key: c.key, cause: 'credential_invalid', failures: c.consecutive_failures, data_as_of: c.data_as_of })),
    ...channels.filter((c) => c.state === 'delayed').map<DataIssue>((c) => ({ code: 'delayed', key: c.key, data_as_of: c.data_as_of, grace_days: c.grace_days, last_import_at: c.last_import_at })),
    ...channels.filter((c) => c.state !== 'failing' && c.last_run_status === 'partial').map<DataIssue>((c) => ({ code: 'last_run_partial', key: c.key, data_as_of: c.data_as_of })),
    ...channels.filter((c) => c.state === 'no_data').map<DataIssue>((c) => ({ code: 'no_data', key: c.key })),
  ]
  const off = channels.filter((c) => c.state === 'not_connected')
  if (off.length > 0) issues.push({ code: 'not_connected', items: off.map((c) => ({ key: c.key, reason: c.reason })) })

  const tracked = channels.filter((c) => c.state !== 'not_connected')
  const shares = tracked.map((c) => c.coverage).filter((v): v is number => v !== null)
  const imports = channels.map((c) => c.last_import_at).filter((v): v is string => v !== null).sort()
  return {
    as_of: clock.today,
    window: { from: clock.daysAgo(DAYS), to: clock.daysAgo(1), days: DAYS },
    summary: {
      tracked: tracked.length,
      current: channels.filter((c) => c.state === 'current').length,
      coverage_mean: shares.length === 0 ? null : Math.round((10_000 * shares.reduce((a, b) => a + b, 0)) / shares.length) / 10_000,
      last_import_at: imports[imports.length - 1] ?? null,
      definitions_total: definitions.total,
      definitions_draft: definitions.draft,
    },
    channels,
    issues,
  }
}
