import type { DataChannel, DataChannelKey, DataStatus, SetupGaps } from '../contracts'

/** Un rând de canal pentru teste: neconectat, dacă nu se spune altfel. Valorile sunt sintetice. */
export function dataChannel(key: DataChannelKey, source: string, o: Partial<DataChannel> = {}): DataChannel {
  return {
    key,
    source,
    state: 'not_connected',
    reason: 'no_connection',
    data_as_of: null,
    grace_days: 14,
    coverage_unit: null,
    covered: null,
    expected: null,
    coverage: null,
    last_import_at: null,
    last_import_method: null,
    last_run_at: null,
    last_run_status: null,
    last_run_errors: [],
    last_run_coverage: null,
    consecutive_failures: 0,
    ...o,
  }
}

const tracked = (o: Partial<DataChannel>): Partial<DataChannel> => ({ reason: null, coverage_unit: 'day', expected: 28, last_run_status: 'succeeded', last_import_method: 'api', ...o })

/** Răspunsul `brand_data_status` folosit în teste: câte un canal în fiecare stare. */
export function dataStatusSample(): DataStatus {
  const channels: DataChannel[] = [
    dataChannel('ai', 'seomonitor', tracked({ state: 'current', data_as_of: '2026-12-01', grace_days: 7, coverage_unit: 'week', covered: 2, expected: 4, coverage: 0.5, last_import_at: '2026-12-02T06:10:00Z', last_run_at: '2026-12-02T06:10:00Z', last_run_status: 'partial', last_run_errors: [{ code: 'ai_engines_unknown', dimension: null }] })),
    dataChannel('rank', 'seomonitor', tracked({ state: 'current', data_as_of: '2026-12-02', grace_days: 7, covered: 28, coverage: 1, last_import_at: '2026-12-02T06:10:00Z', last_run_at: '2026-12-02T06:10:00Z' })),
    dataChannel('gsc', 'gsc', tracked({ state: 'delayed', data_as_of: '2026-11-18', grace_days: 10, covered: 14, coverage: 0.5, last_import_at: '2026-11-24T04:20:00Z', last_run_at: '2026-11-24T04:20:00Z' })),
    dataChannel('ga4', 'ga4', tracked({ state: 'current', data_as_of: '2026-12-02', grace_days: 8, covered: 21, coverage: 0.75, last_import_at: '2026-12-01T04:24:00Z', last_run_at: '2026-12-02T04:24:00Z', last_run_status: 'failed', last_run_errors: [{ code: 'access_denied', dimension: null }], consecutive_failures: 1 })),
    dataChannel('clarity', 'clarity', tracked({ state: 'failing', reason: 'credential_invalid', data_as_of: '2026-11-20', grace_days: 1, covered: 16, coverage: 0.5714, last_import_at: '2026-11-21T22:05:00Z', last_run_at: '2026-12-02T22:05:00Z', last_run_status: 'failed', consecutive_failures: 3 })),
    dataChannel('social', 'planable_analytics', tracked({ state: 'no_data', covered: 0, coverage: 0, last_run_status: null, last_import_method: null })),
    dataChannel('mentions', 'planable_listening', { state: 'current', reason: null, data_as_of: '2026-11-30', last_import_at: '2026-12-01T09:00:00Z', last_import_method: 'csv', last_run_status: null }),
    dataChannel('google_ads', 'google_ads', { reason: 'no_import' }),
    dataChannel('meta_ads', 'meta_ads', tracked({ state: 'current', data_as_of: '2026-11-29', covered: 7, coverage: 0.25, last_import_at: '2026-12-02T10:00:00Z', last_import_method: 'csv' })),
    dataChannel('tiktok_ads', 'tiktok_ads', { reason: 'no_import' }),
  ]
  return {
    as_of: '2026-12-03',
    window: { from: '2026-11-05', to: '2026-12-02', days: 28 },
    summary: { tracked: 8, current: 5, coverage_mean: 0.5102, last_import_at: '2026-12-02T10:00:00Z', definitions_total: 42, definitions_draft: 12 },
    channels,
    issues: [
      { code: 'failing', key: 'clarity', cause: 'credential_invalid', failures: 3, data_as_of: '2026-11-20' },
      { code: 'delayed', key: 'gsc', data_as_of: '2026-11-18', grace_days: 10, last_import_at: '2026-11-24T04:20:00Z' },
      { code: 'last_run_failed', key: 'ga4', data_as_of: '2026-12-02' },
      { code: 'last_run_partial', key: 'ai', data_as_of: '2026-12-01' },
      { code: 'no_data', key: 'social' },
      { code: 'ai_engines_missing', key: 'ai', engines: ['perplexity', 'google_ai_overview'] },
      { code: 'not_connected', items: [{ key: 'google_ads', reason: 'no_import' }, { key: 'tiktok_ads', reason: 'no_import' }] },
    ],
  }
}

/** Răspunsul `brand_setup_gaps` folosit în teste: câte un element din fiecare fel care poate sta lângă un set. Valori sintetice. */
export function setupGapsSample(): SetupGaps {
  return {
    as_of: '2026-12-03',
    window: { from: '2026-11-05', to: '2026-12-02', days: 28 },
    competitor_set: { version: 2, effective_from: '2026-11-01', members: 3 },
    items: [
      { code: 'competitor_tracking_missing', dimension: 'social' },
      { code: 'tracker_unmatched', dimension: 'listening', label: 'alt brand', display_name: null, platform: null },
      { code: 'tracker_unmatched', dimension: 'social', label: 'altcineva', display_name: 'Alt Brand', platform: 'instagram' },
      { code: 'competitor_untracked', dimension: 'listening', member: { label: 'C2', name: 'Competitor 2' }, looked_for: ['comp2', 'Comp Doi'] },
      { code: 'competitor_untracked', dimension: 'social', member: { label: 'C3', name: 'Competitor 3' }, looked_for: ['Competitor 3'] },
      { code: 'no_key_events', sessions_days: 27 },
    ],
  }
}
