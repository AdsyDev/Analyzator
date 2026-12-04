import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { failed, notConnected, ready, type AiReferralWeeks, type DataProviders, type TrafficChannel, type TrafficDevices } from '../../contracts'
import { createSupabaseProviders } from '../../data/supabase/providers'
import { pageReady, renderApp, where } from '../../test/renderApp'
import { missingNotice, missingWith } from '../../test/missing'
import { aiSeriesColors } from './AiWeeksChart'

const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!
const ROUTE = '/brands/brand-urinal/traffic'
const open = () => pageReady('Trafic și conversii')

describe('Trafic și conversii: structura din spec cap. 16', () => {
  it('KPI, canale, AI referrals și tracking quality; comportamentul Clarity e în User experience (E-1)', async () => {
    renderApp({ route: `${ROUTE}?period=7d` })
    await open()
    // „Utilizatori activi” nu are sursă: nu apare, pagina îl numește (decizia AG).
    expect(within(screen.getByTestId('kpi-grid')).getAllByRole('article')).toHaveLength(4)
    expect(await missingNotice()).toHaveTextContent('Utilizatori activi')
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Sesiuni pe zi', 'Dispozitive', 'Sesiuni pe canale', 'De la vizită la acțiune', 'Canale', 'Vizite din asistenții AI', 'Surse AI', 'Calitatea măsurării'])
    expect(screen.queryByRole('heading', { level: 2, name: 'Comportament' })).toBeNull()
    expect(screen.getByText(/Ce se întâmplă după click/)).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('main')).getByRole('link', { name: 'Experiența pe site' }))
    await waitFor(() => expect(where()).toBe('/brands/brand-urinal/ux?period=7d'))
  })

  it('stările KPI din registru; „Rata de implicare" vine din registru, calculată de server (decizia AN)', async () => {
    renderApp({ route: ROUTE })
    await open()
    expect(screen.getByRole('article', { name: 'Sesiuni' })).toHaveAttribute('data-status', 'ok')
    expect(screen.getByRole('article', { name: 'Sesiuni cu implicare' })).toHaveAttribute('data-status', 'partial')
    expect(screen.getByRole('article', { name: 'Evenimente cheie' })).toHaveAttribute('data-status', 'stale')
    expect(screen.queryByRole('article', { name: 'Utilizatori activi' })).toBeNull()
    expect(await missingNotice()).toHaveTextContent('Utilizatori activi')
    const rate = screen.getByRole('article', { name: 'Rata de implicare' })
    expect(rate).toHaveAttribute('data-status', 'partial')
    expect(within(rate).getByText(/^\d+,\d\s%$/)).toBeInTheDocument()
    expect(within(rate).getByText('Engagement rate')).toBeInTheDocument()
    expect(screen.queryByText('Indicator nedefinit')).toBeNull()
    await userEvent.click(within(rate).getByRole('button', { name: 'Ce înseamnă indicatorul' }))
    expect(within(rate).getByRole('tooltip')).toHaveTextContent('Cât din vizite sunt cu implicare.')
  })
})

describe('Trafic: dispozitive și trepte (decizia BD)', () => {
  const DATA: TrafficDevices = {
    device: null,
    sessions: 1000,
    devices: [
      { device: 'mobile', sessions: 610, share_pct: 61 },
      { device: 'desktop', sessions: 340, share_pct: 34 },
      { device: 'tablet', sessions: 45, share_pct: 4.5 },
      { device: 'other', sessions: 5, share_pct: 0.5 },
    ],
    funnel: { sessions: 1000, engaged_sessions: 640, key_event_sessions: 52, engaged_pct: 64, key_event_pct: 5.2 },
    data_as_of: '2026-11-30',
  }
  const withDevices = (devices: DataProviders['traffic']['devices']) => (b: DataProviders) => ({ ...b, traffic: { ...b.traffic, devices } })
  const step = (name: string) => within(section('De la vizită la acțiune')).getAllByTestId('funnel-step').find((li) => li.getAttribute('data-step') === name)!

  it('„Dispozitive”: inelul și lista arată sesiunile și ponderile trimise de server', async () => {
    renderApp({ route: ROUTE, wrap: withDevices(async () => ready(DATA)) })
    await open()
    const s = section('Dispozitive')
    const rows = await within(s).findAllByTestId('device-row')
    expect(rows.map((r) => r.textContent)).toEqual(['Mobil610 sesiuni61 %', 'Desktop340 de sesiuni34 %', 'Tabletă45 de sesiuni4,5 %', 'Alte dispozitive5 sesiuni0,5 %'].map((t) => t.replace(' %', '\u00a0%')))
    expect(within(s).getByRole('img', { name: /^61\s% din sesiuni vin de pe mobil$/ })).toBeInTheDocument()
    expect(within(s).getAllByTestId('device-arc').map((a) => a.getAttribute('data-part'))).toEqual(['mobile', 'desktop', 'tablet', 'other'])
    expect(within(s).getByText(/„Alte dispozitive” adună ce nu e telefon, calculator sau tabletă/)).toBeInTheDocument()
    // Culoarea ține de dispozitiv, nu de loc: desktopul are aceeași culoare și când e primul.
    const color = (part: string) => within(section('Dispozitive')).getAllByTestId('device-arc').find((a) => a.getAttribute('data-part') === part)!.getAttribute('stroke')
    const before = color('desktop')
    cleanup()
    renderApp({ route: ROUTE, wrap: withDevices(async () => ready({ ...DATA, devices: [{ device: 'desktop', sessions: 700, share_pct: 70 }, { device: 'mobile', sessions: 300, share_pct: 30 }] })) })
    await open()
    await within(section('Dispozitive')).findAllByTestId('device-row')
    expect(color('desktop')).toBe(before)
    expect(within(section('Dispozitive')).queryByText(/Alte dispozitive/)).toBeNull()
  })

  it('„De la vizită la acțiune”: trei trepte, cu numărul și procentul din sesiuni; bara e procentul serverului', async () => {
    renderApp({ route: ROUTE, wrap: withDevices(async () => ready(DATA)) })
    await open()
    await within(section('De la vizită la acțiune')).findAllByTestId('funnel-step')
    const bar = (name: string) => step(name).querySelector<HTMLElement>('[aria-hidden="true"].h-2\\.5 > span')?.style.width
    expect(step('sessions')).toHaveTextContent('Sesiuni1.000')
    expect(step('sessions')).not.toHaveTextContent('din sesiuni')
    expect(step('engaged')).toHaveTextContent('Sesiuni cu implicare640')
    expect(step('engaged')).toHaveTextContent(/64\s% din sesiuni/)
    expect(step('key_event')).toHaveTextContent('Sesiuni cu eveniment cheie52')
    expect(step('key_event')).toHaveTextContent(/5,2\s% din sesiuni/)
    expect([bar('sessions'), bar('engaged'), bar('key_event')]).toEqual(['100%', '64%', '5.2%'])
    // Fiecare treaptă e explicată în cuvinte (regula 7).
    expect(step('engaged')).toHaveTextContent('Vizite de peste 10 secunde')
    expect(step('key_event')).toHaveTextContent('cel puțin o acțiune importantă')
    expect(within(section('De la vizită la acțiune')).getByText(/O sesiune cu mai multe evenimente cheie se numără o singură dată/)).toBeInTheDocument()
  })

  it('zero e zero, lipsa e „Fără date”: treapta a treia fără valoare nu devine 0', async () => {
    renderApp({ route: ROUTE, wrap: withDevices(async () => ready({ ...DATA, funnel: { ...DATA.funnel, key_event_sessions: null, key_event_pct: null } })) })
    await open()
    await within(section('De la vizită la acțiune')).findAllByTestId('funnel-step')
    expect(step('key_event')).toHaveTextContent('Fără date')
    expect(step('key_event').querySelector('.bg-accent')).toBeNull()
    expect(within(section('De la vizită la acțiune')).getByText(/nu a venit complet pentru toată perioada, așa că nu îl afișăm parțial/)).toBeInTheDocument()
    cleanup()
    renderApp({ route: ROUTE, wrap: withDevices(async () => ready({ ...DATA, funnel: { ...DATA.funnel, key_event_sessions: 0, key_event_pct: 0 } })) })
    await open()
    await within(section('De la vizită la acțiune')).findAllByTestId('funnel-step')
    expect(step('key_event')).toHaveTextContent('Sesiuni cu eveniment cheie0')
    expect(step('key_event')).toHaveTextContent(/0\s% din sesiuni/)
    expect(step('key_event').querySelector('.bg-accent')).toBeNull()
  })

  it('perioadă neacoperită complet: blocurile nu se desenează, pagina le numește, cu motivul doar pentru agenție', async () => {
    const reason = 'Împărțirea traficului pe dispozitive e colectată din 29 oct. 2026.'
    renderApp({ route: ROUTE, wrap: withDevices(async () => notConnected(reason)) })
    await open()
    const notice = await missingNotice()
    await waitFor(() => expect(notice).toHaveTextContent('Dispozitive și De la vizită la acțiune'))
    expect(within(notice).getByText('Dispozitive')).toHaveAttribute('title', reason)
    expect((await missingWith(reason)).textContent).toBe('Dispozitive')
    expect(screen.getByRole('heading', { level: 2, name: 'Dispozitive', hidden: true }).closest('section')).toHaveAttribute('hidden')
    expect(screen.getByRole('heading', { level: 2, name: 'De la vizită la acțiune', hidden: true }).closest('section')).toHaveAttribute('hidden')
    expect(section('Sesiuni pe canale')).not.toHaveAttribute('hidden')
    cleanup()
    renderApp({ route: ROUTE, role: 'client_viewer', wrap: withDevices(async () => notConnected(reason)) })
    await open()
    const forClient = await missingNotice()
    await waitFor(() => expect(forClient).toHaveTextContent('Dispozitive'))
    expect(within(forClient).getByText('Dispozitive')).not.toHaveAttribute('title')
  })

  it('eroarea de citire rămâne vizibilă, cu „Reîncearcă”, în ambele blocuri', async () => {
    let fail = true
    renderApp({ route: ROUTE, wrap: withDevices(async () => (fail ? failed('Nu am putut citi dispozitivele.') : ready(DATA))) })
    await open()
    expect(await within(section('Dispozitive')).findByText('Nu am putut citi dispozitivele.')).toBeInTheDocument()
    expect(within(section('De la vizită la acțiune')).getByText('Nu am putut citi dispozitivele.')).toBeInTheDocument()
    fail = false
    await userEvent.click(within(section('Dispozitive')).getByRole('button', { name: 'Reîncearcă' }))
    expect(await within(section('Dispozitive')).findAllByTestId('device-row')).toHaveLength(4)
    expect(within(section('De la vizită la acțiune')).getAllByTestId('funnel-step')).toHaveLength(3)
  })

  it('filtrul de dispozitiv: treptele se cer pe dispozitivul ales; împărțirea rămâne întreagă și o spune', async () => {
    const asked: Array<string | null> = []
    renderApp({
      route: `${ROUTE}?device=mobile`,
      wrap: withDevices(async (_c, d) => (asked.push(d), ready({ ...DATA, device: d, funnel: { sessions: 610, engaged_sessions: 366, key_event_sessions: 20, engaged_pct: 60, key_event_pct: 3.3 } }))),
    })
    await open()
    await within(section('De la vizită la acțiune')).findAllByTestId('funnel-step')
    expect(asked).toEqual(['mobile'])
    expect(step('sessions')).toHaveTextContent('Sesiuni610')
    expect(within(section('De la vizită la acțiune')).getByText(/Treptele sunt doar pentru dispozitivul ales: Mobil\./)).toBeInTheDocument()
    expect(within(section('Dispozitive')).getAllByTestId('device-row')).toHaveLength(4)
    expect(within(section('Dispozitive')).getByText(/Împărțirea rămâne pe toate dispozitivele, chiar dacă pagina e filtrată pe Mobil\./)).toBeInTheDocument()
  })

  it('dispozitivul ales nu are sesiuni: treptele dispar, dispozitivele rămân', async () => {
    renderApp({ route: `${ROUTE}?device=tablet`, wrap: withDevices(async (_c, d) => ready({ ...DATA, device: d, funnel: { sessions: null, engaged_sessions: null, key_event_sessions: null, engaged_pct: null, key_event_pct: null } })) })
    await open()
    expect((await missingWith(/Nicio sesiune raportată pe dispozitivul ales \(Tabletă\)/)).textContent).toBe('De la vizită la acțiune')
    expect(screen.getByRole('heading', { level: 2, name: 'De la vizită la acțiune', hidden: true }).closest('section')).toHaveAttribute('hidden')
    expect(within(section('Dispozitive')).getAllByTestId('device-row')).toHaveLength(4)
  })

  it('previzualizarea: dispozitivele se adună la sesiunile din prima treaptă', async () => {
    const { providers } = renderApp({ route: ROUTE })
    await open()
    await within(section('Dispozitive')).findAllByTestId('device-row')
    const r = await providers.traffic.devices({ brandId: 'brand-urinal', period: { from: '2026-11-01', to: '2026-11-28', preset: '28d' }, comparison: 'previous', filters: {} } as never, null)
    if (r.kind !== 'ready') throw new Error('așteptam date')
    expect(r.data.devices.reduce((n, d) => n + (d.sessions ?? 0), 0)).toBe(r.data.funnel.sessions)
    expect(r.data.funnel.engaged_sessions ?? 0).toBeLessThanOrEqual(r.data.funnel.sessions ?? 0)
  })
})

describe('Trafic: canale', () => {
  it('șapte canale cu sesiuni, pondere, variație, implicare și evenimente cheie', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Canale')
    const rows = within(await within(s).findByRole('table')).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(7)
    const ai = rows.find((r) => within(r).queryByText('AI referrals'))!
    expect(within(ai).getByText(/\+31,2/)).toBeInTheDocument()
    expect(within(ai).getByText('creștere', { exact: false })).toBeInTheDocument()
    const direct = rows.find((r) => within(r).queryByText('Direct'))!
    expect(within(direct).getByText('scădere', { exact: false })).toBeInTheDocument()
  })

  it('se sortează după sesiuni', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Canale')
    await userEvent.click(within(within(await within(s).findByRole('table')).getByRole('columnheader', { name: /Sesiuni/ })).getByRole('button'))
    const vals = within(within(s).getByRole('table')).getAllByRole('row').slice(1).map((r) => Number(within(r).getAllByRole('cell')[1]!.textContent!.replace(/\./g, '')))
    expect(vals).toEqual([...vals].sort((a, b) => a - b))
  })

  it('filtrul Device din URL: etichetă în secțiune, chip activ, sesiuni mai mici; KPI-urile rămân pe toate device-urile', async () => {
    renderApp({ route: ROUTE })
    await open()
    const total = (rows: HTMLElement[]) => rows.reduce((a, r) => a + Number(within(r).getAllByRole('cell')[1]!.textContent!.replace(/\./g, '')), 0)
    const all = total(within(await within(section('Canale')).findByRole('table')).getAllByRole('row').slice(1))
    await userEvent.click(screen.getByRole('button', { name: 'Dispozitiv' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Mobil' }))
    await waitFor(() => expect(where()).toBe('/brands/brand-urinal/traffic?device=mobile'))
    expect(await screen.findByText('Filtrat pe dispozitiv: Mobil. Indicatorii de sus rămân pe toate dispozitivele.')).toBeInTheDocument()
    await waitFor(() => expect(total(within(within(section('Canale')).getByRole('table')).getAllByRole('row').slice(1))).toBeLessThan(all))
    expect(within(screen.getByRole('group', { name: 'Filtre active' })).getByText('Dispozitiv: Mobil')).toBeInTheDocument()
  })

  it('un device necunoscut din URL e ignorat', async () => {
    renderApp({ route: `${ROUTE}?device=smart-tv` })
    await open()
    expect(screen.queryByRole('group', { name: 'Filtre active' })).toBeNull()
  })
})

describe('Trafic: AI referrals', () => {
  it('surse cu sesiuni, key events și rată; regulile versionate și nota despre Direct', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Surse AI')
    expect(s).toHaveTextContent('Pe perioada aleasă.')
    const rows = within(await within(s).findByRole('table')).getAllByRole('row').slice(1)
    expect(rows.map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual(['chatgpt.com', 'perplexity.ai', 'gemini.google.com', 'copilot.microsoft.com'])
    expect(within(s).getByText(/Reguli de clasificare/)).toHaveTextContent(/v3.*în vigoare din 1 sept\.?\s2026/)
    // Nota despre partea identificabilă stă o singură dată, sub graficul pe săptămâni.
    expect(await within(section('Vizite din asistenții AI')).findByText(/Arătăm doar partea identificabilă\. Traficul fără referrer ajunge în Direct/)).toBeInTheDocument()
    expect(within(s).queryByText(/Traficul fără referrer/)).toBeNull()
  })
})

describe('Trafic: tracking quality', () => {
  it('verificări cu stare în text (Problemă, Avertisment, În regulă) și momentul verificării', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Calitatea măsurării')
    const items = await within(s).findAllByRole('listitem')
    expect(items).toHaveLength(4)
    expect(items.map((i) => i.getAttribute('data-status'))).toEqual(['problem', 'ok', 'warning', 'ok'])
    expect(within(items[0]!).getByText('Problemă')).toBeInTheDocument()
    expect(within(items[2]!).getByText('Avertisment')).toBeInTheDocument()
    expect(within(s).getByText(/Pe datele colectate la/)).toBeInTheDocument()
    expect(within(s).getByText(/Cifrele de mai sus sunt la fel de bune ca măsurarea/)).toBeInTheDocument()
  })

  it('Proenzi: key events nemapate (problemă) și sampling necunoscut', async () => {
    renderApp({ route: '/brands/brand-proenzi/traffic' })
    await open()
    const s = section('Calitatea măsurării')
    expect(await within(s).findByText('Key events nemapate')).toBeInTheDocument()
    expect(within(s).getByText('Necunoscut')).toBeInTheDocument()
    expect(within(s).getByText(/nu produce retroactiv evenimente/)).toBeInTheDocument()
  })
})

describe('Trafic: izolarea secțiunilor și providerul real', () => {
  it('canale căzute: mesaj cu „Reîncearcă", restul rămân', async () => {
    let n = 0
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, traffic: { ...b.traffic, channels: async (c, d) => (++n === 1 ? failed('GA4 nu răspunde.') : b.traffic.channels(c, d)) } }) })
    await screen.findByRole('heading', { level: 1, name: 'Trafic și conversii' })
    // Barele și tabelul citesc aceeași cerere: amândouă spun eroarea, iar „Reîncearcă” le readuce pe amândouă.
    expect(await within(section('Canale')).findByText('GA4 nu răspunde.')).toBeInTheDocument()
    expect(within(section('Sesiuni pe canale')).getByText('GA4 nu răspunde.')).toBeInTheDocument()
    expect(await within(section('Surse AI')).findByRole('table')).toBeInTheDocument()
    await userEvent.click(within(section('Canale')).getByRole('button', { name: 'Reîncearcă' }))
    expect(await within(section('Canale')).findByRole('table')).toBeInTheDocument()
    expect(within(section('Sesiuni pe canale')).getAllByTestId('channel-bar').length).toBeGreaterThan(0)
  })

  it('cu providerul real: fiecare secțiune explică lipsa sursei, fără date inventate', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, traffic: createSupabaseProviders().traffic }) })
    await open()
    expect(await missingWith(/nu sunt încă disponibile pentru acest brand/)).toBeInTheDocument()
    expect(screen.queryByText(/supabase|stack/i)).toBeNull()
  })

  it('o singură cerere pe secțiune', async () => {
    const calls = { ch: 0, ai: 0, aw: 0, dv: 0, cl: 0, tq: 0, ut: 0, up: 0 }
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, traffic: { uxTrend: async (c) => (calls.ut++, b.traffic.uxTrend(c)), uxPages: async (c) => (calls.up++, b.traffic.uxPages(c)), channels: async (c, d) => (calls.ch++, b.traffic.channels(c, d)), devices: async (c, d) => (calls.dv++, b.traffic.devices(c, d)), aiReferrals: async (c) => (calls.ai++, b.traffic.aiReferrals(c)), aiReferralWeeks: async (c) => (calls.aw++, b.traffic.aiReferralWeeks(c)), clarityDevices: async (c) => (calls.cl++, b.traffic.clarityDevices(c)), trackingQuality: async (c) => (calls.tq++, b.traffic.trackingQuality(c)) } }) })
    await open()
    await new Promise((r) => setTimeout(r, 300))
    // Comportamentul pe site nu se cere aici: are pagina lui (Experiența pe site).
    // Barele și tabelul de canale împart o singură cerere; la fel dispozitivele și treptele.
    expect(calls).toEqual({ ch: 1, ai: 1, aw: 1, dv: 1, cl: 0, tq: 1, ut: 0, up: 0 })
  })

  it('un brand nepermis nu declanșează nicio cerere de trafic', async () => {
    const { providers } = renderApp({ route: '/brands/brand-strain/traffic' })
    const spy = vi.spyOn(providers.traffic, 'channels')
    expect(await screen.findByRole('heading', { name: 'Spațiu de brand indisponibil' })).toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('Trafic și conversii: blocurile din macheta din decembrie 2026 (decizia AN)', () => {
  const channel = (name: string, sessions: number | null, share: number | null): TrafficChannel => ({ channel: name, sessions, share_pct: share, change_pct: null, engagement_rate: null, key_events: null })
  const withChannels = (channels: TrafficChannel[]) => (b: DataProviders): DataProviders => ({ ...b, traffic: { ...b.traffic, channels: async () => ready({ channels, device: null, data_as_of: '2026-11-22' }) } })
  const withWeeks = (data: AiReferralWeeks) => (b: DataProviders): DataProviders => ({ ...b, traffic: { ...b.traffic, aiReferralWeeks: async () => ready(data) } })
  const WEEKS = [
    { week_start: '2026-11-04', week_end: '2026-11-08', collected_days: 5 },
    { week_start: '2026-11-09', week_end: '2026-11-15', collected_days: 0 },
    { week_start: '2026-11-16', week_end: '2026-11-22', collected_days: 7 },
  ]
  const text = (e: Element) => (e.textContent ?? '').replace(/ /g, ' ')

  it('„Sesiuni pe zi”: perioada aleasă și perioada anterioară, cu tabel alternativ', async () => {
    renderApp({ route: ROUTE })
    await open()
    const s = section('Sesiuni pe zi')
    const series = await within(s).findByRole('group', { name: 'Serii afișate' })
    expect(within(series).getAllByRole('button').map((b) => b.textContent)).toEqual(['Perioada aleasă', 'Perioada anterioară'])
    expect(s).toHaveTextContent(/Pe zi, față de perioada anterioară \(.+, linia punctată\)\./)
    expect(s).not.toHaveTextContent(/toate dispozitivele/)
    await userEvent.click(within(s).getByRole('button', { name: 'Vezi ca tabel' }))
    expect(within(within(s).getByRole('table')).getAllByRole('row').length).toBeGreaterThan(20)
  })

  it('„Sesiuni pe zi”: comparația cu anul trecut își spune numele; fără date de comparație nu apare a doua linie', async () => {
    renderApp({ route: `${ROUTE}?compare=year_ago` })
    await open()
    expect(await within(section('Sesiuni pe zi')).findByRole('button', { name: 'Aceeași perioadă, anul trecut' })).toBeInTheDocument()
    expect(section('Sesiuni pe zi')).toHaveTextContent(/față de aceeași perioadă de anul trecut/)
    cleanup()

    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, metrics: { ...b.metrics, trends: async (c, k, o) => (await b.metrics.trends(c, k, o)).map((t) => ({ ...t, comparison_points: null })) } }) })
    await open()
    const series = await within(section('Sesiuni pe zi')).findByRole('group', { name: 'Serii afișate' })
    expect(within(series).getAllByRole('button').map((b) => b.textContent)).toEqual(['Perioada aleasă'])
    expect(section('Sesiuni pe zi')).not.toHaveTextContent(/linia punctată/)
  })

  it('cu filtrul de dispozitiv, graficul de sesiuni spune că rămâne pe toate dispozitivele, iar barele spun filtrul', async () => {
    renderApp({ route: `${ROUTE}?device=mobile` })
    await open()
    expect(section('Sesiuni pe zi')).toHaveTextContent('Graficul rămâne pe toate dispozitivele.')
    expect(section('Sesiuni pe canale')).toHaveTextContent('Pe grupuri de canale, filtrat pe dispozitiv: Mobil.')
  })

  it('„Sesiuni pe canale”: bare în ordinea sesiunilor, cu numărul și ponderea trimise de server', async () => {
    renderApp({ route: ROUTE, wrap: withChannels([channel('Direct', 50, 12.5), channel('Paid Search', 200, 50), channel('Fără sesiuni', null, null), channel('Referral', 0, 0), channel('Organic Search', 150, 37.5)]) })
    await open()
    const bars = await within(section('Sesiuni pe canale')).findAllByTestId('channel-bar')
    expect(bars.map(text)).toEqual(['Paid Search20050 %', 'Organic Search15037,5 %', 'Direct5012,5 %', 'Referral00 %'])
    // Lungimea e scara graficului: cel mai mare canal umple lățimea, zero nu are bară, lipsa nu se desenează ca zero.
    const width = (li: HTMLElement) => (li.querySelector('span[aria-hidden] > span') as HTMLElement | null)?.style.width ?? null
    expect(bars.map(width)).toEqual(['100%', '75%', '25%', null])
    expect(section('Sesiuni pe canale')).not.toHaveTextContent('Fără sesiuni')
    expect(section('Sesiuni pe canale')).not.toHaveTextContent(/Primele/)
  })

  it('„Sesiuni pe canale”: peste șapte canale, cardul arată primele șapte și trimite la tabel; fără canale spune asta', async () => {
    renderApp({ route: ROUTE, wrap: withChannels(Array.from({ length: 9 }, (_, i) => channel(`Canal ${i + 1}`, 90 - i * 10, 10))) })
    await open()
    expect(await within(section('Sesiuni pe canale')).findAllByTestId('channel-bar')).toHaveLength(7)
    expect(section('Sesiuni pe canale')).toHaveTextContent('Primele 7 canale după sesiuni. Toate cele 9 sunt în tabelul „Canale”.')
    cleanup()

    renderApp({ route: ROUTE, wrap: withChannels([]) })
    await open()
    expect(await within(section('Sesiuni pe canale')).findByText('Niciun canal cu date în perioada aleasă.')).toBeInTheDocument()
  })

  it('tabelul „Canale”: coloana „Implicare” și bara de pondere, de lungimea ponderii trimise de server', async () => {
    renderApp({ route: ROUTE, wrap: withChannels([channel('Paid Search', 200, 60.4), channel('Direct', 50, null)]) })
    await open()
    const table = await within(section('Canale')).findByRole('table')
    expect(within(table).getAllByRole('columnheader').map((h) => (h.textContent ?? '').replace('↕', ''))).toEqual(['Canal', 'Sesiuni', 'Pondere', 'Variație', 'Implicare', 'Evenimente cheie'])
    const rows = within(table).getAllByRole('row').slice(1)
    expect((within(rows[0]!).getByTestId('share-bar').firstElementChild as HTMLElement).style.width).toBe('60.4%')
    expect(text(within(rows[0]!).getAllByRole('cell')[2]!)).toBe('60,4 %')
    // Fără pondere: „Fără date”, nu o bară goală care ar arăta ca zero.
    expect(within(rows[1]!).queryByTestId('share-bar')).toBeNull()
    expect(within(rows[1]!).getAllByRole('cell')[2]).toHaveTextContent('Fără date')
  })

  it('„Vizite din asistenții AI”: trei surse pe săptămâni, restul spus în text, aceleași totaluri ca în „Surse AI”', async () => {
    const { providers } = renderApp({ route: ROUTE })
    await open()
    const s = section('Vizite din asistenții AI')
    const series = await within(s).findByRole('group', { name: 'Serii afișate' })
    expect(within(series).getAllByRole('button').map((b) => b.textContent)).toEqual(['chatgpt.com', 'perplexity.ai', 'gemini.google.com'])
    expect(s).toHaveTextContent(/Încă o sursă a adus \d+ sesiun(e|i); o găsești în tabelul „Surse AI”\./)
    expect(s).toHaveTextContent('Sesiunile venite din linkurile asistenților AI, pe săptămâni.')

    const ctx = { brandId: 'brand-urinal', period: { preset: '28d' as const, from: '2026-10-01', to: '2026-10-28' }, comparison: 'previous' as const, filters: {} }
    const [weeks, table] = await Promise.all([providers.traffic.aiReferralWeeks(ctx), providers.traffic.aiReferrals(ctx)])
    if (weeks.kind !== 'ready' || table.kind !== 'ready') throw new Error('previzualizarea nu a răspuns')
    const bySource = new Map(table.data.sources.map((r) => [r.domain, r.sessions]))
    for (const line of weeks.data.series) {
      expect(line.values.reduce((a: number, v) => a + (v ?? 0), 0)).toBe(line.sessions)
      expect(line.sessions).toBe(bySource.get(line.domain))
    }
    expect(weeks.data.weeks[0]!.week_start).toBe('2026-10-01')
    expect(weeks.data.weeks.at(-1)!.week_end).toBe('2026-10-28')
    expect(weeks.data.other).toEqual({ domains: 1, sessions: bySource.get('copilot.microsoft.com'), values: expect.any(Array) })
  })

  it('„Vizite din asistenții AI”: săptămâna fără colectare e „Fără date”, cea colectată fără vizite e 0', async () => {
    renderApp({ route: ROUTE, wrap: withWeeks({ weeks: WEEKS, rules_version: 'v3', other: { domains: 2, sessions: 3, values: [1, null, 2] }, series: [{ domain: 'perplexity.ai', sessions: 4, values: [4, null, 0] }, { domain: 'chatgpt.com', sessions: 3, values: [0, null, 3] }] }) })
    await open()
    const s = section('Vizite din asistenții AI')
    await userEvent.click(await within(s).findByRole('button', { name: 'Vezi ca tabel' }))
    const table = within(s).getByRole('table')
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Săptămână', 'perplexity.ai', 'chatgpt.com'])
    const rows = within(table).getAllByRole('row').slice(1).map((r) => [...r.children].map((c) => c.textContent))
    expect(rows).toEqual([
      [expect.stringMatching(/^4 nov\.? - 8 nov\.? 2026$/), '4', '0'],
      [expect.stringMatching(/^9 nov\.? - 15 nov\.? 2026$/), 'Fără date', 'Fără date'],
      [expect.stringMatching(/^16 nov\.? - 22 nov\.? 2026$/), '0', '3'],
    ])
    expect(s).toHaveTextContent('Alte 2 surse au adus 3 sesiuni; le găsești în tabelul „Surse AI”.')
    await userEvent.click(within(s).getByRole('button', { name: 'Vezi graficul' }))
    expect(within(s).getByTestId('chart-gap')).toBeInTheDocument()
    expect(within(s).getByRole('group', { name: /Folosește săgețile pentru a parcurge săptămânile/ })).toBeInTheDocument()
  })

  it('„Vizite din asistenții AI”: fără vizite și fără zile colectate sunt două mesaje diferite', async () => {
    renderApp({ route: ROUTE, wrap: withWeeks({ weeks: WEEKS, rules_version: 'v3', other: null, series: [] }) })
    await open()
    expect(await within(section('Vizite din asistenții AI')).findByText('Nicio vizită din asistenții AI în perioada aleasă.')).toBeInTheDocument()
    expect(section('Vizite din asistenții AI')).toHaveTextContent(/Arătăm doar partea identificabilă/)
    cleanup()

    renderApp({ route: ROUTE, wrap: withWeeks({ weeks: WEEKS.map((w) => ({ ...w, collected_days: 0 })), rules_version: 'v3', other: null, series: [] }) })
    await open()
    expect(await within(section('Vizite din asistenții AI')).findByText('Traficul pe site nu are zile colectate în perioada aleasă.')).toBeInTheDocument()
  })

  it('culoarea nu ține de locul în clasament: aceleași surse, în altă ordine, au aceleași culori', () => {
    const a = aiSeriesColors(['perplexity.ai', 'chatgpt.com', 'sursa-noua.example'])
    const b = aiSeriesColors(['chatgpt.com', 'sursa-noua.example', 'perplexity.ai'])
    expect([...a.entries()].sort()).toEqual([...b.entries()].sort())
    expect(a.get('chatgpt.com')).toBe('var(--accent)')
    expect(new Set(a.values()).size).toBe(3)
  })

  it('cu providerul real fără sursă, blocurile noi dispar și pagina le numește', async () => {
    renderApp({ route: ROUTE, wrap: (b) => ({ ...b, traffic: createSupabaseProviders().traffic }) })
    await open()
    const notice = await missingNotice()
    for (const name of ['Sesiuni pe canale', 'Canale', 'Vizite din asistenții AI', 'Surse AI']) expect(notice).toHaveTextContent(name)
    expect(screen.getByRole('heading', { level: 2, name: 'Sesiuni pe zi' })).toBeVisible()
  })
})
