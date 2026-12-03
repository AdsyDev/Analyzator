import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { failed, notConnected, ready, type DataProviders, type SocialFollowers, type SocialTiming } from '../../contracts'
import { createSupabaseProviders } from '../../data/supabase/providers'
import { pageReady, renderApp, where } from '../../test/renderApp'
import { expectNoSourceDisconnected, missingNotice, missingWith } from '../../test/missing'

const MINI = '/brands/brand-minimartieni/social'
const open = () => pageReady('Social media')
const section = async (name: string) => (await screen.findByRole('heading', { level: 2, name })).closest('section')!

describe('Social fără import', () => {
  it('fără import (decizia AG): mesajul paginii, motivul fără numele instrumentului și „Importă CSV" pentru agency_admin', async () => {
    renderApp({ route: '/brands/brand-urinal/social' })
    const name = await missingWith(/Postările Urinal nu sunt încă colectate/)
    expect(name).toHaveTextContent('Social media')
    expect(name.getAttribute('title')).not.toMatch(/Planable/)
    expectNoSourceDisconnected()
    expect(screen.queryByTestId('social-kpis')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Importă CSV' }))
    await waitFor(() => expect(where()).toBe('/admin/clients/brand-urinal?source=csv_import'))
  })

  it('clientul nu primește acțiunea și nici motivul tehnic în tooltip (decizia AJ-2)', async () => {
    renderApp({ route: '/brands/brand-urinal/social', role: 'client_viewer' })
    const notice = await missingNotice()
    expect(notice).toHaveTextContent('Pentru perioada selectată nu avem date pentru Social media.')
    expect(notice.querySelectorAll('[title]')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Importă CSV' })).toBeNull()
  })

  it('cu providerul real: aceeași stare', async () => {
    renderApp({ route: MINI, wrap: (b) => ({ ...b, social: createSupabaseProviders().social }) })
    expect(await missingNotice()).toHaveTextContent('Social')
  })
})

describe('Social cu import', () => {
  it('structura din spec cap. 17', async () => {
    renderApp({ route: MINI })
    await open()
    expect(await screen.findByTestId('social-kpis')).toBeInTheDocument()
    for (const h of ['Performanța conținutului', 'Topic și format', 'Calendar', 'Competiție publică']) expect(await screen.findByRole('heading', { level: 2, name: h })).toBeInTheDocument()
    // Secțiunile nu numesc instrumentul de colectare (decizia AJ-2); pentru agenție el rămâne doar în banda de prospețime.
    expect(screen.queryByText(/Sursă/)).toBeNull()
    const sections = [...document.querySelectorAll('main section:not([aria-label="Starea datelor"])')]
    expect(sections.length).toBeGreaterThan(3)
    for (const s of sections) expect(s).not.toHaveTextContent(/Planable/)
  })

  it('șase KPI cu definiție; creșterea netă cu semn; interacțiuni parțiale cu nota despre postările fără date', async () => {
    renderApp({ route: MINI })
    await open()
    const grid = await screen.findByTestId('social-kpis')
    expect(within(grid).getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Postări publicate', 'Followers', 'Creștere netă', 'Interacțiuni', 'Interacțiuni pe postare', 'Reach valid'])
    expect(within(within(grid).getByRole('article', { name: 'Creștere netă' })).getByText('+310')).toBeInTheDocument()
    const inter = within(grid).getByRole('article', { name: 'Interacțiuni' })
    expect(inter).toHaveAttribute('data-status', 'partial')
    expect(within(inter).getByText(/1 postări fără date de performanță nu sunt incluse/)).toBeInTheDocument()
    await userEvent.click(within(within(grid).getByRole('article', { name: 'Followers' })).getByRole('button', { name: 'Ce înseamnă indicatorul' }))
    expect(screen.getByRole('tooltip')).toHaveTextContent(/ultima observație validă\), nu o sumă pe zile/)
  })

  it('postările ca pe rețea (E-3): carduri implicit, linkuri validate, „Indisponibil", nemature marcate, „Mai multe postări"', async () => {
    renderApp({ route: MINI })
    await open()
    const s = await section('Performanța conținutului')
    expect(within(s).getByRole('tab', { name: 'Carduri' })).toHaveAttribute('aria-selected', 'true')
    const cards = await within(s).findAllByTestId('post')
    expect(cards).toHaveLength(8)
    for (const c of cards) {
      const a = within(c).getByRole('link', { name: /^Vezi pe / })
      expect(a.getAttribute('href')).toMatch(/^https:\/\//)
      expect(a).toHaveAttribute('rel', expect.stringContaining('noopener'))
      expect(within(c).getByRole('article')).toHaveAccessibleName(/^Postare .+, Minimartieni$/)
    }
    expect(within(s).getAllByText(/date incomplete/).length).toBeGreaterThan(0)
    await userEvent.click(within(s).getByRole('button', { name: 'Mai multe postări' }))
    const all = within(s).getAllByTestId('post')
    expect(all.length).toBeGreaterThan(8)
    // Postarea fără analytics: afișări, reach și interacțiuni „Indisponibil”, nu zero.
    expect(all.filter((c) => within(c).queryAllByText('Indisponibil').length === 3)).toHaveLength(1)
  })

  it('postările în tabel: linkuri validate, lipsa performanței = „Indisponibil", nemature marcate', async () => {
    renderApp({ route: MINI })
    await open()
    const s = await section('Performanța conținutului')
    await userEvent.click(within(s).getByRole('tab', { name: 'Tabel' }))
    const table = await within(s).findByRole('table')
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(8)
    const links = within(table).getAllByRole('link', { name: 'Deschide postarea' })
    for (const a of links) {
      expect(a.getAttribute('href')).toMatch(/^https:\/\//)
      expect(a).toHaveAttribute('rel', expect.stringContaining('noopener'))
    }
    expect(within(table).getAllByText(/date incomplete/).length).toBeGreaterThan(0) // postările de sub 7 zile
    await userEvent.click(within(s).getByRole('button', { name: 'Înainte' }))
    expect(await within(s).findAllByText('Indisponibil')).toHaveLength(3) // afișări + reach + interacțiuni pentru postarea fără analytics
  })

  it('un permalink nesigur nu devine link', async () => {
    renderApp({ route: MINI, wrap: (b) => ({ ...b, social: { ...b.social, posts: async (c, f) => { const r = await b.social.posts(c, f); return r.kind === 'ready' ? ready(r.data.map((p, i) => ({ ...p, permalink: i === 0 ? 'javascript:alert(1)' : p.permalink }))) : r } } }) })
    await open()
    const s = await section('Performanța conținutului')
    await within(s).findAllByTestId('post')
    expect(within(s).getByText('Link indisponibil')).toBeInTheDocument()
    expect(s.querySelector('a[href^="javascript"]')).toBeNull()
    await userEvent.click(within(s).getByRole('tab', { name: 'Tabel' }))
    await within(s).findByRole('table')
    expect(within(s).getByText('Link indisponibil')).toBeInTheDocument()
    expect(s.querySelector('a[href^="javascript"]')).toBeNull()
  })

  it('filtrul de platformă din URL; formatul nu e filtru (Planable nu îl trimite, D-23)', async () => {
    renderApp({ route: `${MINI}?platform=instagram&format=video` })
    await open()
    const chips = await screen.findByRole('group', { name: 'Filtre active' })
    expect(within(chips).getByText('Platformă: Instagram')).toBeInTheDocument()
    expect(within(chips).queryByText(/Format:/)).toBeNull()
    const s = await section('Performanța conținutului')
    const cards = await within(s).findAllByTestId('post')
    expect(cards.length).toBeGreaterThan(0)
    for (const c of cards) expect(within(c).getByRole('article')).toHaveAccessibleName(/^Postare Instagram,/)
  })

  it('valori necunoscute ale filtrelor sunt ignorate', async () => {
    renderApp({ route: `${MINI}?platform=myspace&format=gif` })
    await open()
    await screen.findByTestId('social-kpis')
    expect(screen.queryByRole('group', { name: 'Filtre active' })).toBeNull()
  })

  it('topic și format: n, postări pe săptămână, mediana doar din postările mature; „Fără topic" separat', async () => {
    renderApp({ route: MINI })
    await open()
    const s = await section('Topic și format')
    const topic = await within(s).findByRole('table', { name: 'Topic' })
    const row = (name: string) => within(topic).getByRole('rowheader', { name }).closest('tr')!
    expect(within(row('Poftă de mâncare')).getAllByRole('cell').map((c) => c.textContent)).toEqual(['0,5', '1', '170']) // doar postarea de acum 19 zile e matură; cea de acum 6 zile nu intră în mediană
    expect(within(row('Fără topic')).getAllByRole('cell')[1]).toHaveTextContent('1')
    expect(within(s).getByText(/Mediana include doar postările mature/)).toBeInTheDocument()
    expect(within(s).getByText(/Perioada de observare/)).toBeInTheDocument()
    expect(within(s).getByRole('table', { name: 'Format' })).toBeInTheDocument()
  })

  it('calendar: publicări pe zile, cu etichete și marcajul pentru postările fără performanță', async () => {
    renderApp({ route: MINI })
    await open()
    const s = await section('Calendar')
    const days = await within(s).findAllByRole('listitem', {}, { timeout: 3000 })
    expect(days.length).toBeGreaterThan(10)
    expect(within(s).getAllByText('Date de performanță indisponibile')).toHaveLength(1)
    expect(within(s).getAllByText('Sezon rece').length).toBeGreaterThan(0)
  })

  it('competiția publică: valorile lipsă sunt „Fără date", nu zero; fără reach privat', async () => {
    renderApp({ route: MINI })
    await open()
    const s = await section('Competiție publică')
    const table = await within(s).findByRole('table')
    const c3 = within(table).getByRole('rowheader', { name: /Multikinder/ }).closest('tr')!
    expect(within(c3).getAllByText('Fără date')).toHaveLength(3)
    expect(within(c3).queryByText(/^0$/)).toBeNull()
    expect(within(s).getByText(/Reach-ul competitorilor nu este public și nu se estimează/)).toBeInTheDocument()
  })

  it('secțiunea căzută nu blochează restul', async () => {
    let n = 0
    renderApp({ route: MINI, wrap: (b) => ({ ...b, social: { ...b.social, groups: async (c, f) => (++n === 1 ? failed('Calcul indisponibil.') : b.social.groups(c, f)) } }) })
    await open()
    expect(await screen.findByText('Calcul indisponibil.')).toBeInTheDocument()
    expect(screen.getByTestId('social-kpis')).toBeInTheDocument()
    await userEvent.click(within(await section('Topic și format')).getByRole('button', { name: 'Reîncearcă' }))
    expect(await within(await section('Topic și format')).findByRole('table', { name: 'Topic' })).toBeInTheDocument()
  })

  it('o singură cerere pe secțiune; brand nepermis fără cereri', async () => {
    const calls = { s: 0, p: 0, g: 0, c: 0, k: 0, fo: 0, ti: 0 }
    renderApp({ route: MINI, wrap: (b) => ({ ...b, social: { followers: async (c, f) => (calls.fo++, b.social.followers(c, f)), timing: async (c, f) => (calls.ti++, b.social.timing(c, f)), summary: async (c, f) => (calls.s++, b.social.summary(c, f)), posts: async (c, f) => (calls.p++, b.social.posts(c, f)), groups: async (c, f) => (calls.g++, b.social.groups(c, f)), calendar: async (c, f) => (calls.c++, b.social.calendar(c, f)), competitors: async (c) => (calls.k++, b.social.competitors(c)) } }) })
    await open()
    await screen.findByTestId('social-kpis')
    await new Promise((r) => setTimeout(r, 300))
    expect(calls).toEqual({ s: 1, p: 1, g: 1, c: 1, k: 1, fo: 1, ti: 1 })
    const { providers } = renderApp({ route: '/brands/brand-strain/social' })
    const spy = vi.spyOn(providers.social, 'summary')
    expect(await screen.findByRole('heading', { name: 'Spațiu de brand indisponibil' })).toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('Social media: blocurile din macheta din decembrie 2026 (decizia AQ)', () => {
  const FOLLOWERS = 'Evoluția urmăritorilor'
  const TIMING = 'Când reacționează publicul'
  const text = (e: Element) => (e.textContent ?? '').replace(/[  ]/g, ' ')
  const WEEKS = [{ week_start: '2026-11-04', week_end: '2026-11-08' }, { week_start: '2026-11-09', week_end: '2026-11-15' }, { week_start: '2026-11-16', week_end: '2026-11-22' }]
  const withFollowers = (data: SocialFollowers) => (b: DataProviders): DataProviders => ({ ...b, social: { ...b.social, followers: async () => ready(data) } })
  const withTiming = (data: Partial<SocialTiming>) => (b: DataProviders): DataProviders => ({
    ...b,
    social: { ...b.social, timing: async () => ready({ window: { from: '2026-08-25', to: '2026-11-22' }, min_posts: 2, maturity_days: 7, posts: 0, outside_posts: 0, cells: [], ...data }) },
  })

  it('ordinea în pagină: carduri, urmăritori, momente, apoi secțiunile existente', async () => {
    renderApp({ route: MINI })
    await open()
    await section(TIMING)
    await waitFor(() => expect(screen.queryAllByRole('status', { name: /Se încarcă/ })).toHaveLength(0))
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent).slice(0, 3)).toEqual([FOLLOWERS, TIMING, 'Performanța conținutului'])
    expect(await section(FOLLOWERS)).toHaveTextContent('Pe fiecare platformă, pe săptămâni.')
    expect(await section(TIMING)).toHaveTextContent('Interacțiunile medii pe postare, după ziua și intervalul orar al publicării.')
  })

  it('cardul „Interacțiuni pe postare”: o zecimală, nota cu numărul de postări, definiția în tooltip', async () => {
    renderApp({ route: MINI })
    await open()
    const card = within(await screen.findByTestId('social-kpis')).getByRole('article', { name: 'Interacțiuni pe postare' })
    expect(card).toHaveAttribute('data-status', 'ok')
    expect(within(card).getByText(/^\d+(,\d)?$/)).toBeInTheDocument()
    expect(within(card).getByText(/^Din \d+ postări mai vechi de 7 zile\.$/)).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: 'Ce înseamnă indicatorul' }))
    expect(within(card).getByRole('tooltip')).toHaveTextContent(/Postările prea noi și cele fără interacțiuni raportate nu intră în medie/)
  })

  const panels = async (s: HTMLElement) => (await within(s).findAllByTestId('followers-panel')) as HTMLElement[]

  it('urmăritorii: un panou pe platformă, în ordinea serverului, cu ultima valoare și tabel alternativ; golul rămâne gol', async () => {
    const data: SocialFollowers = {
      weeks: WEEKS, data_as_of: '2026-11-20',
      series: [{ platform: 'facebook', accounts: 1, latest: 5005, values: [5000, 5005, null] }, { platform: 'instagram', accounts: 2, latest: 1170, values: [1120, null, 1170] }],
    }
    renderApp({ route: MINI, wrap: withFollowers(data) })
    await open()
    const s = await section(FOLLOWERS)
    const [fb, ig] = await panels(s)
    expect((await panels(s)).map((p) => within(p).getByRole('heading', { level: 3 }).textContent)).toEqual(['Facebook', 'Instagram'])
    expect(text(fb!)).toContain('5.005 urmăritori')
    expect(text(fb!)).not.toContain('conturi')
    expect(text(ig!)).toContain('1.170 urmăritori, pe 2 conturi')
    // Platforma e numită de titlul panoului: o singură serie nu are butoane de comutat.
    expect(within(s).queryByRole('group', { name: 'Serii afișate' })).toBeNull()
    expect(within(fb!).getByRole('group', { name: /Facebook: urmăritori pe săptămâni\. Folosește săgețile pentru a parcurge săptămânile\./ })).toBeInTheDocument()
    const rowsOf = async (p: HTMLElement) => {
      await userEvent.click(within(p).getByRole('button', { name: 'Vezi ca tabel' }))
      const table = within(p).getByRole('table')
      expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Săptămână', 'Urmăritori'])
      return within(table).getAllByRole('row').slice(1).map((r) => text(within(r).getByRole('cell')))
    }
    const f = await rowsOf(fb!)
    expect(f.slice(0, 2)).toEqual(['5.000', '5.005'])
    expect(f[2]).not.toMatch(/\d/)
    const i = await rowsOf(ig!)
    expect(i[0]).toBe('1.120')
    expect(i[1]).not.toMatch(/\d/)
    expect(i[2]).toBe('1.170')
    expect(s).toHaveTextContent('Fiecare platformă are scara ei: panourile arată direcția, nu se compară între ele ca înălțime.')
    expect(s).toHaveTextContent('Săptămâna în care lipsește observația unui cont rămâne goală, nu se estimează.')
    expect(s).toHaveTextContent('Săptămânile de la capetele perioadei pot fi incomplete.')
    expect(s).toHaveTextContent(/Date până la 20 nov\.?\s2026/)
  })

  it('urmăritorii: toate platformele au panou, oricâte ar fi; fără goluri, notele despre goluri lipsesc', async () => {
    const one = (platform: SocialFollowers['series'][number]['platform'], latest: number | null) => ({ platform, accounts: 1, latest, values: [latest, latest, latest] })
    const full = [{ week_start: '2026-11-02', week_end: '2026-11-08' }, { week_start: '2026-11-09', week_end: '2026-11-15' }, { week_start: '2026-11-16', week_end: '2026-11-22' }]
    renderApp({ route: MINI, wrap: withFollowers({ weeks: full, data_as_of: null, series: [one('facebook', 9000), one('instagram', 4000), one('tiktok', 2000), one('linkedin', 1240), one('youtube', 310)] }) })
    await open()
    const s = await section(FOLLOWERS)
    expect((await panels(s)).map((p) => within(p).getByRole('heading', { level: 3 }).textContent)).toEqual(['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube'])
    expect(text((await panels(s))[3]!)).toContain('1.240 urmăritori')
    expect(s).not.toHaveTextContent(/rămâne goală|capetele perioadei|Date până la/)
  })

  it('urmăritorii: o singură platformă nu primește nota despre scări diferite', async () => {
    renderApp({ route: MINI, wrap: withFollowers({ weeks: WEEKS, data_as_of: null, series: [{ platform: 'instagram', accounts: 1, latest: 1170, values: [1120, 1150, 1170] }] }) })
    await open()
    const s = await section(FOLLOWERS)
    expect(await panels(s)).toHaveLength(1)
    expect(s).not.toHaveTextContent('Fiecare platformă are scara ei')
  })

  it('urmăritorii: fără nicio observație în perioadă, un mesaj, nu un grafic gol', async () => {
    renderApp({ route: MINI, wrap: withFollowers({ weeks: WEEKS, series: [], data_as_of: null }) })
    await open()
    const s = await section(FOLLOWERS)
    expect(await within(s).findByText('Niciun număr de urmăritori înregistrat în perioada aleasă.')).toBeInTheDocument()
    expect(within(s).queryByTestId('followers-panel')).toBeNull()
  })

  it('momentele: șapte zile pe cinci intervale; media serverului în celulă; sub prag sau fără postări e „Fără date”, cu motivul', async () => {
    const cells = [
      { weekday: 1, slot: 0, posts: 4, interactions_per_post: 15.25 },
      { weekday: 1, slot: 1, posts: 1, interactions_per_post: null },
      { weekday: 7, slot: 4, posts: 2, interactions_per_post: 0 },
      { weekday: 3, slot: 2, posts: 21, interactions_per_post: 61 },
    ]
    renderApp({ route: MINI, wrap: withTiming({ cells, posts: 30, outside_posts: 2 }) })
    await open()
    const s = await section(TIMING)
    const table = await within(s).findByRole('table', { name: 'Interacțiuni medii pe postare, pe zi și interval orar de publicare' })
    expect(within(table).getAllByRole('columnheader').slice(1).map((h) => h.textContent)).toEqual(['08-11', '11-14', '14-17', '17-20', '20-23'])
    expect(within(table).getAllByRole('rowheader').map((h) => h.textContent)).toEqual(['LuniLu', 'MarțiMa', 'MiercuriMi', 'JoiJo', 'VineriVi', 'SâmbătăSâ', 'DuminicăDu'])
    const all = within(table).getAllByTestId('timing-cell')
    expect(all).toHaveLength(35)
    expect(all.filter((c) => c.getAttribute('data-state') === 'value')).toHaveLength(3)
    const monday = all[0]!
    expect(text(monday)).toBe('15,3 interacțiuni pe postare, din 4 postări')
    expect(monday).toHaveAttribute('title', 'Luni, 08-11: 15,3 interacțiuni pe postare, din 4 postări.')
    // O singură postare: fără medie, cu motivul; zero măsurat rămâne zero; celula fără postări are alt motiv.
    expect(all[1]).toHaveTextContent('Fără date')
    expect(all[1]).toHaveAttribute('title', 'Luni, 11-14: o postare, prea puțin pentru o medie.')
    expect(text(all[34]!)).toBe('0 interacțiuni pe postare, din 2 postări')
    expect(all[2]).toHaveAttribute('title', 'Luni, 14-17: nicio postare luată în calcul.')
    expect(within(table).getByTitle('Miercuri, 14-17: 61 interacțiuni pe postare, din 21 de postări.')).toBeInTheDocument()
    // Intensitatea: cea mai mare medie e la capătul scalei, zero la început.
    expect(within(table).getByTitle(/^Miercuri, 14-17/).getAttribute('style')).toContain('var(--accent) 100%')
    expect(all[34]!.getAttribute('style')).toContain('var(--accent) 14%')
    expect(text(s)).toContain('Calculat pe ultimele 90 de zile (25 aug. - 22 nov. 2026), nu pe perioada aleasă')
    expect(text(s)).toContain('Intră 30 de postări mai vechi de 7 zile; „Fără date” înseamnă mai puțin de 2 postări în acel interval.')
    expect(text(s)).toContain('2 postări publicate între 23:00 și 08:00 nu apar în hartă.')
  })

  it('momentele: fără postări mature și fără niciun interval peste prag sunt două mesaje diferite, fără hartă', async () => {
    renderApp({ route: MINI, wrap: withTiming({}) })
    await open()
    expect(await within(await section(TIMING)).findByText('Nicio postare mai veche de 7 zile, cu interacțiuni raportate, în ultimele 90 de zile (25 aug. - 22 nov. 2026).')).toBeInTheDocument()
    expect(within(await section(TIMING)).queryByRole('table')).toBeNull()
    cleanup()

    renderApp({ route: MINI, wrap: withTiming({ posts: 3, cells: [{ weekday: 1, slot: 0, posts: 1, interactions_per_post: null }] }) })
    await open()
    expect(await within(await section(TIMING)).findByText(/Niciun interval nu are cel puțin 2 postări în ultimele 90 de zile .*: din 3 postări nu iese o medie pe intervale\./)).toBeInTheDocument()
    expect(within(await section(TIMING)).queryByRole('table')).toBeNull()
  })

  it('harta nu se recere la schimbarea perioadei (fereastra ei e fixă); urmăritorii, da', async () => {
    const calls = { fo: 0, ti: 0 }
    renderApp({ route: MINI, wrap: (b) => ({ ...b, social: { ...b.social, followers: async (c, f) => (calls.fo++, b.social.followers(c, f)), timing: async (c, f) => (calls.ti++, b.social.timing(c, f)) } }) })
    await open()
    await within(await section(TIMING)).findByRole('table')
    expect(calls).toEqual({ fo: 1, ti: 1 })
    await userEvent.click(screen.getByRole('button', { name: 'Perioadă' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Ultimele 7 zile/ }))
    await waitFor(() => expect(calls.fo).toBe(2))
    await within(await section(TIMING)).findByRole('table')
    expect(calls).toEqual({ fo: 2, ti: 1 })
  })

  it('filtrul de platformă ajunge la ambele secțiuni', async () => {
    const seen: Array<string | null> = []
    renderApp({ route: `${MINI}?platform=instagram`, wrap: (b) => ({ ...b, social: { ...b.social, followers: async (c, f) => (seen.push(f.platform), b.social.followers(c, f)), timing: async (c, f) => (seen.push(f.platform), b.social.timing(c, f)) } }) })
    await open()
    const s = await section(FOLLOWERS)
    expect((await panels(s)).map((p) => within(p).getByRole('heading', { level: 3 }).textContent)).toEqual(['Instagram'])
    expect(seen).toEqual(['instagram', 'instagram'])
  })

  it('eroarea unei secțiuni noi nu le ascunde pe celelalte și se poate reîncerca; fără sursă, pagina o numește', async () => {
    let fail = true
    renderApp({ route: MINI, wrap: (b) => ({ ...b, social: { ...b.social, followers: async (c, f) => (fail ? failed('Urmăritorii nu au putut fi citiți.') : b.social.followers(c, f)), timing: async () => notConnected('Momentele de publicare nu sunt încă disponibile.') } }) })
    await open()
    const s = await section(FOLLOWERS)
    expect(await within(s).findByText('Urmăritorii nu au putut fi citiți.')).toBeInTheDocument()
    expect(await screen.findByTestId('social-kpis')).toBeInTheDocument()
    expect(await missingWith('Momentele de publicare nu sunt încă disponibile.')).toHaveTextContent(TIMING)
    expect(screen.queryByRole('heading', { level: 2, name: TIMING })).toBeNull()
    fail = false
    await userEvent.click(within(s).getByRole('button', { name: 'Reîncearcă' }))
    expect((await panels(await section(FOLLOWERS))).length).toBeGreaterThan(0)
  })
})
