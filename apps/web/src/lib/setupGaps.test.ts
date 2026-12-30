import { describe, expect, it } from 'vitest'
import type { SetupGap, SetupGaps } from '../contracts'
import { setupGapsSample } from '../test/dataStatus'
import { needsCompetitorSet, setupGapText } from './setupGaps'

const sample = setupGapsSample()
const text = (g: SetupGap, gaps: SetupGaps = sample) => setupGapText(g, gaps, 0)

describe('lista „De configurat”, în cuvinte (decizia BV)', () => {
  it('fără set: spune ce se urmărește deja; fără nimic urmărit, doar ce lipsește', () => {
    expect(text({ code: 'no_competitor_set', tracked_keywords: 3, tracked_profiles: 1 }).text).toBe(
      'Se urmăresc deja 3 cuvinte și 1 profil social ale competitorilor, dar fără set datele lor nu apar în Competiție. Definește setul de competitori.',
    )
    expect(text({ code: 'no_competitor_set', tracked_keywords: 0, tracked_profiles: 0 }).text).toBe('Pagina Competiție nu are ce arăta până când definești setul de competitori.')
  })

  it('cuvânt și profil nelegate: numele lor, cu handle și rețea când le știm', () => {
    expect(text({ code: 'tracker_unmatched', dimension: 'listening', label: ' Fleximobil Aktiv ', display_name: null, platform: null }).title).toBe('Cuvântul „Fleximobil Aktiv” nu e legat de niciun competitor')
    expect(text({ code: 'tracker_unmatched', dimension: 'social', label: '@canephron.ro', display_name: 'Canephron Romania', platform: 'instagram' }).title).toBe(
      'Profilul „Canephron Romania (@canephron.ro), Instagram” nu e legat de niciun competitor',
    )
    expect(text({ code: 'tracker_unmatched', dimension: 'social', label: 'uractiv_control', display_name: null, platform: null }).title).toBe('Profilul „@uractiv_control” nu e legat de niciun competitor')
    expect(text({ code: 'tracker_unmatched', dimension: 'social', label: null, display_name: 'Uractiv', platform: 'retea_noua' }).title).toBe('Profilul „Uractiv, retea_noua” nu e legat de niciun competitor')
  })

  it('competitor fără nimic urmărit: eticheta din Competiție, efectul și ce s-a căutat', () => {
    const t = text({ code: 'competitor_untracked', dimension: 'listening', member: { label: 'C3', name: 'Secom' }, looked_for: ['Secom', 'secom.ro'] })
    expect(t.title).toBe('C3 Secom: niciun cuvânt urmărit')
    expect(t.text).toContain('mențiunile lui apar ca „fără date”. S-a căutat: „Secom”, „secom.ro”.')
    expect(text({ code: 'competitor_untracked', dimension: 'social', member: { label: 'C1', name: 'Uractiv' }, looked_for: [] }).text).toBe(
      'În Competiție, social media apare ca „fără date”. Urmărește profilul în Planable Competitors sau trece în set profilul urmărit deja.',
    )
  })

  it('competitor fără domeniu (BW): spune ce se pierde și unde se repară, fără nume de instrumente', () => {
    const t = text({ code: 'competitor_no_domain', member: { label: 'C2', name: 'Doppelherz' } })
    expect(t.area).toBe('Competitori')
    expect(t.title).toBe('C2 Doppelherz: fără domeniu în set')
    expect(t.text).toBe('Fără domeniu, competitorul nu poate fi găsit în răspunsurile AI: în Competiție, vizibilitatea lui în AI apare ca „fără date”, iar poziția competitivă a brandului se calculează fără el. Adaugă domeniul site-ului său într-o versiune nouă a setului.')
    expect(needsCompetitorSet({ ...sample, items: [{ code: 'competitor_no_domain', member: { label: 'C2', name: 'Doppelherz' } }] })).toBe(true)
  })

  it('evenimente cheie: numărul zilelor vine de la server, fereastra la fel', () => {
    const t = text({ code: 'no_key_events', sessions_days: 1 })
    expect(t.area).toBe('Trafic pe site')
    expect(t.text).toBe('În ultimele 28 de zile, site-ul are sesiuni în 1 zi și niciun eveniment cheie. Conversiile și ratele lor rămân fără date până când marchezi evenimentele cheie în GA4.')
  })

  it('numerele de la 20 în sus cer „de”', () => {
    expect(text({ code: 'no_key_events', sessions_days: 27 }).text).toContain('site-ul are sesiuni în 27 de zile și niciun eveniment cheie')
    expect(text({ code: 'no_key_events', sessions_days: 19 }).text).toContain('site-ul are sesiuni în 19 zile și niciun eveniment cheie')
  })

  it('fiecare element are un id diferit și o zonă', () => {
    const all = sample.items.map((g, i) => setupGapText(g, sample, i))
    expect(new Set(all.map((t) => t.id)).size).toBe(all.length)
    expect(all.map((t) => t.area)).toEqual(['Competitori', 'Competitori', 'Competitori', 'Competitori', 'Competitori', 'Trafic pe site'])
  })

  it('legătura spre setul de competitori apare doar când un element se rezolvă acolo', () => {
    expect(needsCompetitorSet(sample)).toBe(true)
    expect(needsCompetitorSet({ ...sample, items: [{ code: 'no_key_events', sessions_days: 5 }] })).toBe(false)
    expect(needsCompetitorSet({ ...sample, items: [] })).toBe(false)
  })
})
