import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { failed, ready, type PaidBreakdown, type PaidCampaign } from '../../contracts'
import { createSupabaseProviders } from '../../data/supabase/providers'
import { pageReady, renderApp, where } from '../../test/renderApp'
import { expectNoSourceDisconnected, missingNotice, missingWith } from '../../test/missing'

const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!
const MINI = '/brands/brand-minimartieni/paid'
const open = () => pageReady('Paid media')
const tableRows = () => within(within(section('Performanță pe zi')).getByRole('table')).getAllByRole('row').slice(1)

describe('Paid Media fără import', () => {
  it('fără import (decizia AG): mesajul paginii cu motivul în tooltip (agenție), „Importă CSV" pentru agency_admin; nicio cifră', async () => {
    renderApp({ route: '/brands/brand-urinal/paid' })
    expect(await missingWith(/Pentru Urinal nu avem încă date din platformele de publicitate \(Google Ads, Meta Ads, TikTok Ads\)/)).toHaveTextContent('Paid media')
    expectNoSourceDisconnected()
    expect(screen.queryByTestId('paid-kpis')).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Importă CSV' }))
    await waitFor(() => expect(where()).toBe('/admin/clients/brand-urinal?source=csv_import'))
  })

  it.each(['strategist', 'account', 'client_viewer'] as const)('%s nu primește o acțiune care nu funcționează', async (role) => {
    renderApp({ route: '/brands/brand-urinal/paid', role })
    await missingNotice()
    expect(screen.queryByRole('button', { name: 'Importă CSV' })).toBeNull()
  })

  it('cu providerul real (neconectat) pagina arată aceeași stare', async () => {
    renderApp({ route: MINI, wrap: (b) => ({ ...b, paid: createSupabaseProviders().paid }) })
    expect(await missingWith(/Pentru Minimartieni nu avem încă date din platformele de publicitate/)).toHaveTextContent('Paid media')
  })

  it('eroare la poartă: mesaj cu „Reîncearcă", nu mesajul de date lipsă', async () => {
    let n = 0
    renderApp({ route: MINI, wrap: (b) => ({ ...b, paid: { ...b.paid, summary: async (c, f) => (++n === 1 ? failed('Timeout.') : b.paid.summary(c, f)) } }) })
    expect(await screen.findByText('Timeout.')).toBeInTheDocument()
    expect(screen.queryByText(/Pentru perioada selectată nu avem date/)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }))
    expect(await screen.findByTestId('paid-kpis')).toBeInTheDocument()
  })
})

describe('Paid Media: sursa s-a oprit înaintea perioadei', () => {
  const stale = (b: Parameters<NonNullable<Parameters<typeof renderApp>[0]['wrap']>>[0]) => ({
    ...b,
    paid: {
      ...b.paid,
      summary: async (c: Parameters<typeof b.paid.summary>[0], f: Parameters<typeof b.paid.summary>[1]) => {
        const r = await b.paid.summary(c, f)
        return r.kind === 'ready' ? { ...r, data: { ...r.data, data_as_of: '2026-09-18' } } : r
      },
    },
  })

  it('mesaj cu ultima zi înregistrată; butonul mută perioada (aceeași lungime) pe ultimele date', async () => {
    renderApp({ route: `${MINI}?period=custom&from=2026-10-01&to=2026-10-28`, wrap: stale })
    await open()
    const box = await screen.findByRole('region', { name: 'Fără date în perioada aleasă' })
    expect(within(box).getByText('Nu avem date Paid media în perioada aleasă')).toBeInTheDocument()
    expect(box).toHaveTextContent(/Ultima zi înregistrată este 18 sept?\.? 2026/i)
    await userEvent.click(within(box).getByRole('button', { name: /^Vezi ultimele date înregistrate/ }))
    await waitFor(() => expect(where()).toBe(`${MINI}?period=custom&from=2026-08-22&to=2026-09-18`))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Fără date în perioada aleasă' })).toBeNull())
  })

  it('cu date în perioadă: fără mesaj', async () => {
    renderApp({ route: MINI })
    await open()
    await screen.findByTestId('paid-kpis')
    expect(screen.queryByRole('region', { name: 'Fără date în perioada aleasă' })).toBeNull()
  })
})

describe('Paid Media cu import', () => {
  it('bara de context: date până la, import, monedă și fus orar', async () => {
    renderApp({ route: MINI })
    await open()
    const bar = await screen.findByText(/Fus orar al exportului/)
    expect(bar.closest('p')).toHaveTextContent('RON')
    expect(bar.closest('p')).toHaveTextContent('Europe/Bucharest')
    expect(bar.closest('p')).toHaveTextContent(/Date până la/)
  })

  it('șapte KPI cu definiție în tooltip, bani cu moneda lângă valoare', async () => {
    renderApp({ route: MINI })
    await open()
    const grid = await screen.findByTestId('paid-kpis')
    expect(within(grid).getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Spend', 'Impressions', 'Clicks', 'CTR', 'CPC', 'Conversii', 'CPA'])
    expect(within(within(grid).getByRole('article', { name: 'Spend' })).getByText(/^[\d.]+\sRON$/)).toBeInTheDocument()
    expect(within(within(grid).getByRole('article', { name: 'CPC' })).getByText(/^\d+,\d{2}\sRON$/)).toBeInTheDocument()
    await userEvent.click(within(within(grid).getByRole('article', { name: 'Clicks' })).getByRole('button', { name: 'Ce înseamnă indicatorul' }))
    expect(screen.getByRole('tooltip')).toHaveTextContent(/tipul declarat de sursă \(aici: link clicks\)/)
  })

  it('CTR: variația în puncte procentuale; fiecare card arată comparația', async () => {
    renderApp({ route: MINI })
    await open()
    const ctr = within(await screen.findByTestId('paid-kpis')).getByRole('article', { name: 'CTR' })
    expect(within(ctr).getByText(/p\.p\./)).toBeInTheDocument()
    expect(within(ctr).getByText(/față de .* - .*\d{4}/)).toBeInTheDocument()
  })

  it('buget și pacing: două bare cu valori ARIA, planul și nota; fără verdict automat', async () => {
    renderApp({ route: MINI })
    await open()
    const s = await waitForSection('Buget și ritm de cheltuire')
    const bars = await within(s).findAllByRole('progressbar')
    expect(bars.map((b) => b.getAttribute('aria-label'))).toEqual(['Cost față de buget', 'Zile trecute din plan'])
    for (const b of bars) expect(Number(b.getAttribute('aria-valuenow'))).toBeGreaterThan(0)
    expect(within(s).getByText(/din 24\.000\sRON/)).toBeInTheDocument()
    expect(within(s).getByText(/Plan lunar cu distribuție liniară/)).toBeInTheDocument()
    expect(within(s).getByText(/Progresul liniar este un reper, nu un verdict/)).toBeInTheDocument()
    expect(s.textContent).not.toMatch(/depășit|în urmă|peste ritm|sub ritm/i)
  })

  it('agenția introduce un buget nou: planul apare imediat, cu suma și nota lui', async () => {
    renderApp({ route: MINI, role: 'account' })
    await open()
    const s = await waitForSection('Buget și ritm de cheltuire')
    await userEvent.click(await within(s).findByRole('button', { name: 'Buget nou' }))
    const dialog = await screen.findByRole('dialog', { name: 'Buget aprobat' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează bugetul' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Suma trebuie să fie un număr mai mare ca zero.')
    await userEvent.type(within(dialog).getByLabelText('Buget aprobat'), '9000')
    await userEvent.type(within(dialog).getByLabelText('Notă (opțional)'), 'plan revizuit')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează bugetul' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Buget aprobat' })).toBeNull())
    expect(await within(s).findByText(/din 9\.000\sRON/)).toBeInTheDocument()
    expect(within(s).getByText(/plan revizuit/)).toBeInTheDocument()
  })

  it('planul șters lasă „Fără buget aprobat”, nu un buget zero', async () => {
    renderApp({ route: MINI })
    await open()
    const s = await waitForSection('Buget și ritm de cheltuire')
    await userEvent.click(await within(s).findByRole('button', { name: 'Șterge planul' }))
    expect(await within(s).findByText('Fără buget aprobat')).toBeInTheDocument()
    expect(within(s).queryByRole('progressbar')).toBeNull()
    expect(within(s).getByRole('button', { name: 'Adaugă buget' })).toBeInTheDocument()
    expect(within(s).queryByRole('button', { name: 'Șterge planul' })).toBeNull()
  })

  it('refuzul serverului la salvare rămâne în dialog, cu mesajul lui', async () => {
    renderApp({ route: MINI, wrap: (b) => ({ ...b, paid: { ...b.paid, saveBudget: async () => failed('Nu ai dreptul să modifici bugetul acestui brand.') } }) })
    await open()
    const s = await waitForSection('Buget și ritm de cheltuire')
    await userEvent.click(await within(s).findByRole('button', { name: 'Buget nou' }))
    const dialog = await screen.findByRole('dialog', { name: 'Buget aprobat' })
    await userEvent.type(within(dialog).getByLabelText('Buget aprobat'), '100')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează bugetul' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Nu ai dreptul să modifici bugetul acestui brand.')
  })

  it('clientul vede bugetul aprobat, fără acțiuni de scriere', async () => {
    renderApp({ route: MINI, role: 'client_viewer' })
    await open()
    const s = await waitForSection('Buget și ritm de cheltuire')
    expect(await within(s).findAllByRole('progressbar')).toHaveLength(2)
    expect(within(s).queryByRole('button', { name: /buget/i })).toBeNull()
    expect(within(s).queryByRole('button', { name: 'Șterge planul' })).toBeNull()
  })

  it('cost în altă monedă decât bugetul: fără bară de spend și fără procent, cu explicația', async () => {
    renderApp({ route: MINI, wrap: (b) => ({ ...b, paid: { ...b.paid, budget: async (c) => { const r = await b.paid.budget(c); return r.kind === 'ready' ? { ...r, data: { ...r.data, currency: 'EUR', spent: null, spend_pct: null, currency_mismatch: true } } : r } } }) })
    await open()
    const s = await waitForSection('Buget și ritm de cheltuire')
    expect(await within(s).findByRole('note')).toHaveTextContent(/altă monedă decât bugetul \(EUR\)/)
    expect((await within(s).findAllByRole('progressbar')).map((b) => b.getAttribute('aria-label'))).toEqual(['Zile trecute din plan'])
  })

  it('evoluție: cost și conversii în grafice separate, cu gol pentru zilele neimportate', async () => {
    renderApp({ route: MINI })
    await open()
    const s = await waitForSection('Evoluție')
    const figs = await within(s).findAllByRole('figure')
    expect(figs.map((f) => f.getAttribute('aria-label'))).toEqual(['Cost (RON)', 'Conversii'])
    expect(within(s).getAllByTestId('chart-gap').length).toBeGreaterThan(0)
  })

  it('tabelul pe zi, platformă, cont, campanie; Fără date pentru awareness, nu zero; moneda în antet', async () => {
    renderApp({ route: MINI })
    await open()
    const s = await waitForSection('Performanță pe zi')
    const table = await within(s).findByRole('table')
    for (const h of ['Data', 'Platformă', 'Cont', 'Campanie', 'Obiectiv', 'Cost (RON)', 'Afișări', 'Clickuri', 'CTR', 'CPC', 'Conversii', 'CPA', 'Atribuire']) expect(within(table).getByRole('columnheader', { name: new RegExp(`^${h.replace(/[()]/g, '\\$&')}`) })).toBeInTheDocument()
    expect(tableRows()).toHaveLength(12)
    await userEvent.click(within(within(table).getByRole('columnheader', { name: /Obiectiv/ })).getByRole('button'))
    const aw = tableRows().find((r) => within(r).queryByText('Awareness'))!
    expect(within(aw).getAllByText('Fără date')).toHaveLength(2)
    expect(within(aw).getByText(/vizualizare 1 zi/)).toBeInTheDocument()
  })

  it('nu există galerie de creatives', async () => {
    renderApp({ route: MINI })
    await open()
    await screen.findByTestId('paid-kpis')
    expect(screen.queryByText(/creatives/i)).toBeNull()
    expect(within(screen.getByRole('main')).queryAllByRole('img').filter((i) => i.tagName === 'IMG')).toHaveLength(0)
  })

  it('filtrul de platformă din meniu: URL, chip și doar rândurile platformei', async () => {
    renderApp({ route: MINI })
    await open()
    await screen.findByTestId('paid-kpis')
    await userEvent.click(within(screen.getByRole('region', { name: 'Filtre' })).getByRole('button', { name: 'Platformă' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Google Ads' }))
    await waitFor(() => expect(where()).toBe('/brands/brand-minimartieni/paid?platform=google_ads'))
    await waitFor(() => expect(tableRows().every((r) => within(r).queryByText('Google Ads') !== null)).toBe(true))
    expect(within(await screen.findByRole('group', { name: 'Filtre active' })).getByText('Platformă: Google Ads')).toBeInTheDocument()
  })

  it('o platformă necunoscută din URL e ignorată', async () => {
    renderApp({ route: `${MINI}?platform=tiktok` })
    await open()
    await screen.findByTestId('paid-kpis')
    expect(screen.queryByRole('group', { name: 'Filtre active' })).toBeNull()
  })

  it('tabelul căzut: mesaj cu „Reîncearcă", iar KPI, buget și evoluție rămân', async () => {
    let n = 0
    renderApp({ route: MINI, wrap: (b) => ({ ...b, paid: { ...b.paid, rows: async (c, f) => (++n === 1 ? failed('Export indisponibil.') : b.paid.rows(c, f)) } }) })
    await screen.findByRole('heading', { level: 1, name: 'Paid media' })
    expect(await screen.findByText('Export indisponibil.')).toBeInTheDocument()
    expect(screen.getByTestId('paid-kpis')).toBeInTheDocument()
    await userEvent.click(within(section('Performanță pe zi')).getByRole('button', { name: 'Reîncearcă' }))
    expect(await within(section('Performanță pe zi')).findByRole('table')).toBeInTheDocument()
  })

  it('o singură cerere pe secțiune; un brand nepermis nu face nicio cerere', async () => {
    const calls = { s: 0, b: 0, se: 0, r: 0, br: 0 }
    renderApp({ route: MINI, wrap: (b) => ({ ...b, paid: { ...b.paid, summary: async (c, f) => (calls.s++, b.paid.summary(c, f)), budget: async (c) => (calls.b++, b.paid.budget(c)), series: async (c, f) => (calls.se++, b.paid.series(c, f)), rows: async (c, f) => (calls.r++, b.paid.rows(c, f)), breakdown: async (c, f) => (calls.br++, b.paid.breakdown(c, f)) } }) })
    await open()
    await screen.findByTestId('paid-kpis')
    await new Promise((r) => setTimeout(r, 300))
    expect(calls).toEqual({ s: 1, b: 1, se: 1, r: 1, br: 1 })
    const { providers } = renderApp({ route: '/brands/brand-strain/paid' })
    const spy = vi.spyOn(providers.paid, 'summary')
    expect(await screen.findByRole('heading', { name: 'Spațiu de brand indisponibil' })).toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('Paid media: blocurile din macheta din decembrie 2026 (decizia AR)', () => {
  const PLATFORMS = 'Cheltuială pe platformă'
  const CAMPAIGNS = 'Campanii, pe toată perioada'
  const text = (e: Element) => (e.textContent ?? '').replace(/[  ]/g, ' ')
  type Providers = Parameters<NonNullable<Parameters<typeof renderApp>[0]['wrap']>>[0]
  const withBreakdown = (data: Partial<PaidBreakdown>) => (b: Providers): Providers => ({
    ...b,
    paid: { ...b.paid, breakdown: async () => ready({ currency: 'RON', mixed_currency: false, total_spend: null, platforms: [], campaigns: [], total_campaigns: 0, ...data }) },
  })
  const headers = (table: HTMLElement) => within(table).getAllByRole('columnheader').map((h) => (h.textContent ?? '').replace('↕', '').trim())
  const campaign = (c: Partial<PaidCampaign>): PaidCampaign => ({ platform: 'meta_ads', account: 'Cont', campaign_id: 'c', campaign: 'Campanie', currency: 'RON', days: 1, spend: null, impressions: null, clicks: null, ctr: null, cpc: null, share_pct: null, ...c })

  it('ordinea în pagină: buget lângă platforme, evoluție, campanii, apoi tabelul pe zi', async () => {
    renderApp({ route: MINI })
    await open()
    await waitForSection(CAMPAIGNS)
    await waitFor(() => expect(screen.queryAllByRole('status', { name: /Se încarcă/ })).toHaveLength(0))
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Buget și ritm de cheltuire', PLATFORMS, 'Evoluție', CAMPAIGNS, 'Performanță pe zi'])
    expect(section(PLATFORMS)).toHaveTextContent('Cum se împarte costul perioadei între platforme.')
    expect(section(PLATFORMS).parentElement).toBe(section('Buget și ritm de cheltuire').parentElement)
  })

  it('platformele: în ordinea serverului, cu costul și ponderea primite; totalul și numărul de campanii în notă', async () => {
    renderApp({
      route: MINI,
      wrap: withBreakdown({ total_spend: 200, total_campaigns: 3, platforms: [{ platform: 'meta_ads', currency: 'RON', spend: 150, share_pct: 75, campaigns: 2 }, { platform: 'google_ads', currency: 'RON', spend: 50, share_pct: 25, campaigns: 1 }] }),
    })
    await open()
    const s = await waitForSection(PLATFORMS)
    const items = await within(s).findAllByTestId('platform-spend')
    expect(items.map(text)).toEqual(['Meta Ads150,00 RON75 %', 'Google Ads50,00 RON25 %'])
    expect(text(s)).toContain('Total: 200,00 RON, din 3 campanii.')
    expect(s).not.toHaveTextContent('O singură platformă')
  })

  it('platformele: una singură e spusă ca atare; platforma fără cost e numită, nu trecută cu zero', async () => {
    renderApp({
      route: MINI,
      wrap: withBreakdown({ total_spend: 150, total_campaigns: 1, platforms: [{ platform: 'meta_ads', currency: 'RON', spend: 150, share_pct: 100, campaigns: 1 }] }),
    })
    await open()
    const s = await waitForSection(PLATFORMS)
    expect((await within(s).findAllByTestId('platform-spend')).map(text)).toEqual(['Meta Ads150,00 RON100 %'])
    expect(text(s)).toContain('din o campanie. O singură platformă are date în perioada și filtrele alese.')
  })

  it('platformele: una fără cost raportat nu primește bară; e numită în notă', async () => {
    renderApp({
      route: MINI,
      wrap: withBreakdown({ total_spend: 150, total_campaigns: 2, platforms: [{ platform: 'meta_ads', currency: 'RON', spend: 150, share_pct: 100, campaigns: 1 }, { platform: 'tiktok_ads', currency: 'RON', spend: null, share_pct: null, campaigns: 1 }] }),
    })
    await open()
    const s = await waitForSection(PLATFORMS)
    expect(await within(s).findAllByTestId('platform-spend')).toHaveLength(1)
    expect(s).toHaveTextContent('Fără cost raportat: TikTok Ads.')
  })

  it('platformele: monede diferite nu se adună; costul fiecăreia rămâne, fără total și fără ponderi', async () => {
    renderApp({
      route: MINI,
      wrap: withBreakdown({ currency: null, mixed_currency: true, total_spend: null, total_campaigns: 3, platforms: [{ platform: 'meta_ads', currency: 'RON', spend: 150, share_pct: null, campaigns: 2 }, { platform: 'google_ads', currency: null, spend: null, share_pct: null, campaigns: 2 }], campaigns: [campaign({ campaign: 'În euro', currency: 'EUR', spend: 10, cpc: 2 })] }),
    })
    await open()
    const s = await waitForSection(PLATFORMS)
    expect((await within(s).findAllByTestId('platform-spend')).map(text)).toEqual(['Meta Ads150,00 RON', 'Google AdsFără total'])
    expect(s).toHaveTextContent('Costurile din perioadă sunt în monede diferite. Nu le adunăm și nu le convertim, deci nu există un total și nici ponderi.')
    expect(s).not.toHaveTextContent('%')
    const table = await within(await waitForSection(CAMPAIGNS)).findByRole('table')
    expect(headers(table)).toContain('Cost')
    expect(headers(table)).not.toContain('Cost (RON)')
    expect(text(within(table).getAllByRole('row')[1]!)).toContain('10,00 EUR')
  })

  it('fără rânduri în perioadă: un mesaj în fiecare secțiune, nu bare sau tabel gol', async () => {
    renderApp({ route: MINI, wrap: withBreakdown({}) })
    await open()
    expect(await within(await waitForSection(PLATFORMS)).findByText('Niciun rând importat pentru filtrele și perioada alese.')).toBeInTheDocument()
    expect(await within(await waitForSection(CAMPAIGNS)).findByText('Nicio campanie cu rânduri importate pentru filtrele și perioada alese.')).toBeInTheDocument()
  })

  it('platformele: cu rânduri, dar fără niciun cost raportat, mesajul o spune', async () => {
    renderApp({ route: MINI, wrap: withBreakdown({ total_campaigns: 1, platforms: [{ platform: 'meta_ads', currency: 'RON', spend: null, share_pct: null, campaigns: 1 }] }) })
    await open()
    expect(await within(await waitForSection(PLATFORMS)).findByText('Platformele nu au raportat niciun cost în perioada aleasă.')).toBeInTheDocument()
  })

  it('campaniile: coloanele, valorile serverului, Fără date cu motiv unde rata nu se poate calcula, lista tăiată e spusă', async () => {
    renderApp({
      route: MINI,
      wrap: withBreakdown({
        total_spend: 150, total_campaigns: 7,
        campaigns: [
          campaign({ campaign_id: 'm1', campaign: 'Toamna', days: 3, spend: 100, impressions: 4000, clicks: 50, ctr: 1.25, cpc: 2, share_pct: 66.67 }),
          campaign({ campaign_id: 'm2', campaign: 'Notorietate', platform: 'google_ads', days: 1, spend: 50, impressions: 5000, clicks: 0, ctr: 0, cpc: null, share_pct: 33.33 }),
        ],
      }),
    })
    await open()
    const s = await waitForSection(CAMPAIGNS)
    const table = await within(s).findByRole('table')
    expect(headers(table)).toEqual(['Campanie', 'Platformă', 'Cont', 'Zile cu date', 'Cost (RON)', 'Afișări', 'Clickuri', 'Rata de click', 'Cost pe click', 'Pondere din cost'])
    const rows = within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map(text))
    expect(rows[0]).toEqual(['Toamna', 'Meta Ads', 'Cont', '3', '100,00 RON', '4.000', '50', '1,3 %', '2,00 RON', '66,7 %'])
    expect(rows[1]).toEqual(['Notorietate', 'Google Ads', 'Cont', '1', '50,00 RON', '5.000', '0', '0 %', 'Fără date', '33,3 %'])
    expect(within(table).getByTitle('Campania nu are clickuri în perioadă')).toHaveTextContent('Fără date')
    expect(text(s)).toContain('Primele 2 campanii după cost, din 7.')
    expect(within(s).getByRole('button', { name: /Exportă CSV/ })).toBeInTheDocument()
  })

  it('filtrul de platformă ajunge la cererea nouă', async () => {
    const seen: Array<string | null> = []
    renderApp({ route: `${MINI}?platform=google_ads`, wrap: (b) => ({ ...b, paid: { ...b.paid, breakdown: async (c, f) => (seen.push(f.platform), b.paid.breakdown(c, f)) } }) })
    await open()
    const s = await waitForSection(PLATFORMS)
    expect((await within(s).findAllByTestId('platform-spend')).map((i) => text(i).replace(/\d.*$/, ''))).toEqual(['Google Ads'])
    expect(seen).toEqual(['google_ads'])
  })

  it('cererea căzută: ambele secțiuni arată eroarea cu „Reîncearcă”, restul paginii rămâne', async () => {
    let fail = true
    renderApp({ route: MINI, wrap: (b) => ({ ...b, paid: { ...b.paid, breakdown: async (c, f) => (fail ? failed('Campaniile nu au putut fi citite.') : b.paid.breakdown(c, f)) } }) })
    await open()
    expect(await screen.findAllByText('Campaniile nu au putut fi citite.')).toHaveLength(2)
    expect(screen.getByTestId('paid-kpis')).toBeInTheDocument()
    expect(await within(await waitForSection('Performanță pe zi')).findByRole('table')).toBeInTheDocument()
    fail = false
    await userEvent.click(within(section(CAMPAIGNS)).getByRole('button', { name: 'Reîncearcă' }))
    expect(await within(section(CAMPAIGNS)).findByRole('table')).toBeInTheDocument()
    expect(await within(section(PLATFORMS)).findAllByTestId('platform-spend')).not.toHaveLength(0)
  })
})

async function waitForSection(name: string) {
  await screen.findByRole('heading', { level: 2, name })
  return section(name)
}
