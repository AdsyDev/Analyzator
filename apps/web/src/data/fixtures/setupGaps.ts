import type { IsoDate, SetupGaps } from '../../contracts'

/**
 * Lista „De configurat” pentru previzualizare (date SINTETICE, doar în modul cu fixtures): câte un element din fiecare
 * fel care poate apărea alături de un set de competitori. Regulile reale sunt în `brand_setup_gaps`.
 */
export function fixtureSetupGaps(clock: { today: IsoDate; daysAgo: (n: number) => IsoDate }): SetupGaps {
  return {
    as_of: clock.today,
    window: { from: clock.daysAgo(28), to: clock.daysAgo(1), days: 28 },
    competitor_set: { version: 1, effective_from: clock.daysAgo(60), members: 3 },
    items: [
      { code: 'tracker_unmatched', dimension: 'listening', label: 'cuvânt exemplu', display_name: null, platform: null },
      { code: 'tracker_unmatched', dimension: 'social', label: 'profil.exemplu', display_name: 'Profil Exemplu', platform: 'instagram' },
      { code: 'competitor_untracked', dimension: 'social', member: { label: 'C3', name: 'Competitor 3' }, looked_for: ['Competitor 3'] },
      { code: 'competitor_no_domain', member: { label: 'C2', name: 'Competitor 2' } },
      { code: 'no_key_events', sessions_days: 27 },
    ],
  }
}
