import { describe, expect, it } from 'vitest'
import { DATA_CHANNEL_KEYS, DATA_CHANNEL_STATES, type DataIssue } from '../contracts'
import { dataChannel, dataStatusSample } from '../test/dataStatus'
import { BRAND_NAV } from './navigation'
import { DATA_CHANNEL_FEEDS, DATA_STATE, ISSUE_KIND, coverageDetail, dataChannelFrequency, dataChannelLabel, dataChannelName, disconnectedReason, formatShare, issueText, lastRunNote } from './dataStatus'

const sample = dataStatusSample()
const byKey = (key: string) => sample.channels.find((c) => c.key === key)!
const issue = (code: DataIssue['code'], key?: string) => sample.issues.find((i) => i.code === code && (key === undefined || ('key' in i && i.key === key)))!

describe('cuvintele ecranului „Starea datelor”', () => {
  it('fiecare canal are numele din dicționarul aplicației; la Publicitate se adaugă platforma', () => {
    expect(sample.channels.map(dataChannelLabel)).toEqual([
      'Răspunsuri AI',
      'Poziții în căutări',
      'Căutări Google',
      'Trafic pe site',
      'Comportament pe site',
      'Social media',
      'Mențiuni',
      'Publicitate (Google Ads)',
      'Publicitate (Meta Ads)',
      'Publicitate (TikTok Ads)',
    ])
    expect(dataChannelName(byKey('meta_ads'))).toBe('Publicitate')
  })

  it('fiecare stare are etichetă și explicație; fiecare canal duce doar la ecrane care există', () => {
    for (const s of DATA_CHANNEL_STATES) {
      expect(DATA_STATE[s].label).not.toBe('')
      expect(DATA_STATE[s].help).toMatch(/\.$/)
    }
    expect(DATA_CHANNEL_STATES.map((s) => DATA_STATE[s].label)).toEqual(['La zi', 'Întârziată', 'Nu răspunde', 'Fără date', 'Neconectată'])
    const segments = BRAND_NAV.map((i) => i.segment)
    for (const key of DATA_CHANNEL_KEYS) {
      expect(DATA_CHANNEL_FEEDS[key].length).toBeGreaterThan(0)
      for (const segment of DATA_CHANNEL_FEEDS[key]) expect(segments).toContain(segment)
    }
  })

  it('frecvența vine din programul colectărilor; un canal încărcat din fișier nu are program', () => {
    // SE Visible se colectează zilnic din etapa 3 a deciziei CF; ritmul paginii rămâne săptămânal (BK-3, CF-24).
    expect(dataChannelFrequency(byKey('ai'))).toBe('Zilnic (măsurare săptămânală)')
    // SE Ranking se colectează zilnic din etapa 2 a deciziei CF.
    expect(dataChannelFrequency(byKey('rank'))).toBe('Zilnic')
    expect(dataChannelFrequency(byKey('ga4'))).toBe('Zilnic')
    expect(dataChannelFrequency(byKey('gsc'))).toBe('Zilnic')
    expect(dataChannelFrequency({ source: 'google_ads', last_import_method: 'api' })).toBe('Săptămânal, marțea')
    expect(dataChannelFrequency(byKey('clarity'))).toBe('Zilnic')
    expect(dataChannelFrequency(byKey('social'))).toBe('Zilnic')
    expect(dataChannelFrequency({ source: 'planable_listening', last_import_method: 'api' })).toBe('Zilnic')
    expect(dataChannelFrequency(byKey('meta_ads'))).toBe('La încărcare')
    expect(dataChannelFrequency(dataChannel('ga4', 'sursa_necunoscuta'))).toBe('La încărcare')
  })

  it('acoperirea: procent rotunjit, din ce e făcut, iar lipsa rămâne lipsă (nu zero)', () => {
    expect(formatShare(0.5714)).toBe('57 %')
    expect(formatShare(0)).toBe('0 %')
    expect(formatShare(1)).toBe('100 %')
    expect(formatShare(null)).toBeNull()
    expect(coverageDetail(byKey('ga4'))).toBe('21 din 28 de zile cu date')
    expect(coverageDetail(byKey('ai'))).toBe('2 din 4 săptămâni cu măsurare')
    expect(coverageDetail(byKey('mentions'))).toBeNull()
  })

  it('nota ultimei colectări apare doar la eșec sau la date parțiale, cu motivul din pagina site-ului', () => {
    expect(lastRunNote(byKey('rank'))).toBeNull()
    expect(lastRunNote(byKey('ga4'))).toBe('Ultima colectare a eșuat: accesul a fost refuzat de furnizor.')
    expect(lastRunNote(byKey('clarity'))).toBe('Ultima colectare a eșuat.')
    expect(lastRunNote(byKey('ai'))).toMatch(/^Ultima colectare a adus date parțiale: .+\.$/)
  })

  it('motivul neconectării: codurile cunoscute au cuvinte, unul necunoscut nu se ghicește', () => {
    expect(disconnectedReason('no_import')).toBe('niciun import încă')
    expect(disconnectedReason('credential_missing')).toBe('cheia de acces lipsește')
    expect(disconnectedReason('altceva')).toBeNull()
    expect(disconnectedReason(null)).toBeNull()
  })
})

describe('issueText: o problemă deschisă, în cuvinte simple', () => {
  it('„Nu răspunde”: cheia refuzată sau colectări eșuate la rând, cu ziua până la care avem date', () => {
    expect(issueText(issue('failing'), sample)).toEqual({
      id: 'failing:clarity',
      kind: 'failing',
      title: 'Comportament pe site: colectarea nu răspunde',
      text: 'Cheia de acces a fost refuzată de furnizor. Datele de după 20 nov. 2026 nu sunt încă în aplicație.',
    })
    const runs = issueText({ code: 'failing', key: 'ga4', cause: 'runs_failed', failures: 2, data_as_of: null }, sample)
    expect(runs.text).toBe('Ultimele 2 colectări au eșuat. Nu există încă date pe acest canal.')
  })

  it('„Întârziată”: ultima zi cu date și toleranța canalului; la mențiuni, ultimul import', () => {
    expect(issueText(issue('delayed'), sample)).toEqual({
      id: 'delayed:gsc',
      kind: 'watch',
      title: 'Căutări Google: date până la 18 nov. 2026',
      text: 'Ultima zi cu date e mai veche decât toleranța canalului, de 10 zile.',
    })
    expect(issueText({ code: 'delayed', key: 'clarity', data_as_of: '2026-11-20', grace_days: 1, last_import_at: null }, sample).text).toBe('Ultima zi cu date e mai veche decât toleranța canalului, de 1 zi.')
    const mentions = issueText({ code: 'delayed', key: 'mentions', data_as_of: '2026-10-30', grace_days: 14, last_import_at: '2026-11-01T09:00:00Z' }, sample)
    expect(mentions.title).toBe('Mențiuni: ultimul import pe 1 nov. 2026, 11:00')
    expect(mentions.text).toBe('Ultimul import e mai vechi decât toleranța canalului, de 14 zile.')
  })

  it('un singur eșec e de urmărit, nu „Nu răspunde”; datele parțiale își spun motivul o singură dată', () => {
    expect(issueText(issue('last_run_failed'), sample)).toEqual({
      id: 'last_run_failed:ga4',
      kind: 'watch',
      title: 'Trafic pe site: ultima colectare a eșuat',
      text: 'Afișăm datele de până la 2 dec. 2026. La al doilea eșec la rând, canalul apare ca „Nu răspunde”.',
    })
    const partial = issueText(issue('last_run_partial'), sample)
    expect(partial.title).toBe('Răspunsuri AI: ultima colectare a adus date parțiale')
    expect(partial.text).not.toMatch(/date parțiale/)
    expect(partial.text).toMatch(/^[A-ZĂÂÎȘȚ].+\.$/)
    // Fără motiv cunoscut, textul rămâne general; nu se inventează unul.
    expect(issueText({ code: 'last_run_partial', key: 'rank', data_as_of: null }, sample).text).toBe('O parte din date lipsește din ultima colectare.')
  })

  it('conectat fără date: se spune, nu se afișează zero', () => {
    expect(issueText(issue('no_data'), sample).text).toBe('Sursa e conectată, dar nu a adus nicio zi cu date. Nu afișăm zero în locul lor.')
  })

  it('platformele AI lipsă poartă numele din aplicație; o cheie necunoscută rămâne cum a venit', () => {
    expect(issueText(issue('ai_engines_missing'), sample)).toEqual({
      id: 'ai_engines_missing:ai',
      kind: 'setup',
      title: '2 platforme AI nu sunt colectate',
      text: 'Perplexity și AI Overviews: niciun răspuns valid în ultimele 28 de zile.',
    })
    const one = issueText({ code: 'ai_engines_missing', key: 'ai', engines: ['openai'] }, sample)
    expect(one.title).toBe('O platformă AI nu este colectată')
    expect(one.text).toMatch(/^ChatGPT: /)
    expect(issueText({ code: 'ai_engines_missing', key: 'ai', engines: ['motor_nou'] }, sample).text).toMatch(/^motor_nou: /)
  })

  it('canalele neconectate vin într-o singură problemă, cu numele lor', () => {
    expect(issueText(issue('not_connected'), sample)).toEqual({
      id: 'not_connected',
      kind: 'setup',
      title: '2 canale nu sunt conectate',
      text: 'Publicitate (Google Ads) și Publicitate (TikTok Ads). Ecranele care depind de ele nu au date.',
    })
    const one = issueText({ code: 'not_connected', items: [{ key: 'google_ads', reason: 'no_import' }] }, sample)
    expect(one).toMatchObject({ title: 'Publicitate (Google Ads): canal neconectat', text: 'Ecranele care depind de el nu au date.' })
  })

  it('regulile de text ale pachetului: fără linie lungă și fiecare problemă are un tip cu etichetă', () => {
    const all = sample.issues.map((i) => issueText(i, sample))
    for (const t of all) {
      expect(`${t.title} ${t.text}`).not.toMatch(/[—–]/)
      expect(ISSUE_KIND[t.kind].label).not.toBe('')
    }
    expect(new Set(all.map((t) => t.id)).size).toBe(all.length)
    for (const s of DATA_CHANNEL_STATES) expect(`${DATA_STATE[s].label} ${DATA_STATE[s].help}`).not.toMatch(/[—–]/)
  })
})
