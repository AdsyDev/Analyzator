import type { BrandTermsStatus, SearchSplit, ShareOfSearch } from '../contracts'

/** Răspunsul `brand_share_of_search`, cum vine de la server: brandul 1.500, un competitor 2.000, doi fără volum. */
export function shareWire(): Record<string, unknown> {
  return {
    connected: true,
    has_set: true,
    set_version: 1,
    entities: [
      { id: 'b1', name: 'Brand 1A', kind: 'brand' },
      { id: 'c1', name: 'Competitor 1', kind: 'competitor' },
      { id: 'c2', name: 'Competitor 2', kind: 'competitor' },
      { id: 'c3', name: 'Competitor 3', kind: 'competitor' },
    ],
    channel: {
      key: 'search',
      status: 'partial',
      reason: 'Fără volum de căutare pentru Competitor 2, Competitor 3. Cota e calculată între brandurile cu volum.',
      data_as_of: '2026-11-21',
      total: 3500,
      min_sample: null,
      cells: {
        b1: { value: 1500, share_pct: 42.857142857142854, included: true, reason: null },
        c1: { value: 2000, share_pct: 57.142857142857146, included: true, reason: null },
        c2: { value: null, share_pct: null, included: false, reason: 'Termenii de brand ai competitorului nu au volum de căutare.' },
        c3: { value: null, share_pct: null, included: false, reason: 'Competitorul nu are termeni de brand configurați.' },
      },
      rank: { position: 2, of: 2 },
    },
  }
}

/** Același răspuns, în forma interfeței. */
export function shareSample(): ShareOfSearch {
  return {
    status: 'partial',
    reason: 'Fără volum de căutare pentru Competitor 2, Competitor 3. Cota e calculată între brandurile cu volum.',
    data_as_of: '2026-11-21',
    total: 3500,
    entities: [
      { id: 'b1', name: 'Brand 1A', kind: 'brand', volume: 1500, share_pct: 42.857142857142854, included: true, reason: null },
      { id: 'c1', name: 'Competitor 1', kind: 'competitor', volume: 2000, share_pct: 57.142857142857146, included: true, reason: null },
      { id: 'c2', name: 'Competitor 2', kind: 'competitor', volume: null, share_pct: null, included: false, reason: 'Termenii de brand ai competitorului nu au volum de căutare.' },
      { id: 'c3', name: 'Competitor 3', kind: 'competitor', volume: null, share_pct: null, included: false, reason: 'Competitorul nu are termeni de brand configurați.' },
    ],
    rank: { position: 2, of: 2 },
  }
}

/** 40 de clickuri în total: 26 de brand, 7 generice, 7 nespecificate. */
export function splitSample(over: Partial<SearchSplit> = {}): SearchSplit {
  return { terms: 3, total_clicks: 40, brand: { clicks: 26, queries: 3, share: 65 }, generic: { clicks: 7, queries: 3, share: 17.5 }, unspecified: { clicks: 7, share: 17.5 }, ...over }
}

export function termsSample(over: Partial<BrandTermsStatus> = {}): BrandTermsStatus {
  return {
    can_edit: true,
    tracking_connected: true,
    has_set: true,
    entities: [
      { key: null, name: 'Brand 1A', kind: 'brand', in_set: true, terms: [{ id: 't1', term: 'neurmarit', tracked: false, volume: null }, { id: 't2', term: 'urinal', tracked: true, volume: 1000 }] },
      { key: 'competitor 1', name: 'Competitor 1', kind: 'competitor', in_set: true, terms: [{ id: 't3', term: 'competitor unu', tracked: true, volume: null }] },
      { key: 'competitor 2', name: 'Competitor 2', kind: 'competitor', in_set: true, terms: [] },
      { key: 'fost competitor', name: 'fost competitor', kind: 'competitor', in_set: false, terms: [{ id: 't4', term: 'fostul', tracked: false, volume: null }] },
    ],
    ...over,
  }
}
