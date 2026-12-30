import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { failed, notConnected, ready, type CompetitionChannel, type CompetitionChannels } from '../../contracts'
import { createSupabaseProviders } from '../../data/supabase/providers'
import { pageReady, renderApp } from '../../test/renderApp'
import { expectNoSourceDisconnected, missingNotice, missingWith } from '../../test/missing'

const URINAL = '/brands/brand-urinal/competition'

describe('Competiție', () => {
  it('matricea arată versiunea setului, data efectivă și grupurile', async () => {
    renderApp({ route: URINAL })
    await pageReady('Competiție')
    const s = (await screen.findByRole('heading', { level: 2, name: 'Matricea comparativă' })).closest('section')!
    const table = await within(s).findByRole('table')
    expect(table).toBeInTheDocument()
    expect(s).toHaveTextContent(/Set de competitori v\d+/)
    expect(s).toHaveTextContent(/AI/)
    expect(s).toHaveTextContent(/SEO/)
    expect(s).toHaveTextContent(/Fără date/)
  })

  it('tabelul „Unde apare competiția și noi lipsim" se încarcă', async () => {
    renderApp({ route: URINAL })
    await pageReady('Competiție')
    const s = (await screen.findByRole('heading', { level: 2, name: /Unde apare competiția/ })).closest('section')!
    expect(await within(s).findAllByRole('row')).not.toHaveLength(0)
  })

  it('cu providerul real (decizia AG): secțiunile fără sursă nu apar, pagina le numește; fără date', async () => {
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, competition: createSupabaseProviders().competition }) })
    await pageReady('Competiție')
    expect(await missingWith(/./)).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Comparație cu competitorii' })).toBeNull()
    expectNoSourceDisconnected()
  })

  it('reclamele competitorilor: fără colectare, secțiunea nu apare; pagina o numește, cu motivul în tooltip', async () => {
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, competition: { ...b.competition, ads: async () => notConnected('Reclamele competitorilor nu au fost încă colectate din Google Ads Transparency Center.') } }) })
    await pageReady('Competiție')
    expect(await missingWith(/nu au fost încă colectate/)).toHaveTextContent('Reclamele competitorilor')
    expect(screen.queryByRole('heading', { level: 2, name: 'Reclamele competitorilor' })).toBeNull()
  })

  it('reclamele competitorilor: competitorul, intervalul declarat de Google, „Nouă” și linkul spre biblioteca de reclame Google', async () => {
    const ad = {
      id: 'AR1:CR1:RO', competitor_id: 'c1', competitor_name: 'Uronova', competitor_label: 'C1', advertiser_id: 'AR11111', advertiser_name: 'Uronova SRL', ad_id: 'CR1',
      format: 'video' as const, region: 'RO', first_shown: '2026-10-01', last_shown: '2026-10-05', new_in_period: true, times_shown_lower: null, times_shown_upper: null,
      source_url: 'https://adstransparency.google.com/advertiser/AR11111/creative/CR1?region=RO',
    }
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, competition: { ...b.competition, ads: async (_ctx, p) => ready({ items: [ad], total: 1, page: p.page, page_size: p.page_size, data_as_of: '2026-10-07' }) } }) })
    await pageReady('Competiție')
    const s = (await screen.findByRole('heading', { level: 2, name: 'Reclamele competitorilor' })).closest('section')!
    const table = await within(s).findByRole('table', { name: 'Reclamele competitorilor' })
    expect(table).toHaveTextContent('Uronova')
    expect(table).toHaveTextContent('Uronova SRL')
    expect(table).toHaveTextContent('Video')
    expect(table).toHaveTextContent('Nouă în perioadă')
    expect(table).toHaveTextContent('Nepublicat')
    const link = within(table).getByRole('link', { name: 'Vezi în biblioteca de reclame Google' })
    expect(link).toHaveAttribute('href', ad.source_url)
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })
})

const text = (e: Element) => (e.textContent ?? '').replace(/[  ]/g, ' ')
const cell = (value: number | null, share_pct: number | null, reason: string | null = null) => ({ value, share_pct, included: share_pct !== null, reason })
const off = (key: CompetitionChannel['key'], reason: string): CompetitionChannel => ({ key, status: 'unavailable', reason, data_as_of: null, total: null, cells: { b: cell(null, null), c1: cell(null, null), c2: cell(null, null) }, rank: null })
const SEARCH_REASON = 'Brandul nu are încă termeni de brand configurați.'
const channels = (over: Partial<CompetitionChannels> = {}): CompetitionChannels => ({
  entities: [
    { id: 'b', name: 'Urinal', kind: 'brand', label: 'Urinal', since: '2026-03-01' },
    { id: 'c1', name: 'Uronova', kind: 'competitor', label: 'C1', since: '2026-03-01' },
    { id: 'c2', name: 'Cisticare', kind: 'competitor', label: 'C2', since: '2026-09-01' },
  ],
  set_version: 3,
  effective_from: '2026-09-01',
  set_changed_in_period: false,
  channels: [
    { key: 'ai', status: 'ok', reason: null, data_as_of: '2026-10-06', total: 200, cells: { b: cell(90, 45), c1: cell(70, 35), c2: cell(40, 20) }, rank: { position: 1, of: 3 } },
    off('search', SEARCH_REASON),
    { key: 'conversations', status: 'ok', reason: null, data_as_of: null, total: null, cells: { b: cell(30, 30), c1: cell(50, 50), c2: cell(20, 20) }, rank: { position: 2, of: 3 } },
    { key: 'social', status: 'partial', reason: 'Intră doar entitățile cu profilurile colectate pe toată perioada.', data_as_of: null, total: 1000, cells: { b: cell(400, 40), c1: cell(600, 60), c2: cell(null, null, 'Profilurile competitorului nu sunt colectate pe toată perioada.') }, rank: { position: 2, of: 2 } },
  ],
  ai_trend: { collections: ['2026-09-22', '2026-09-29', '2026-10-06'], series: [{ entity_id: 'b', values: [40, 44, 45] }, { entity_id: 'c1', values: [38, 36, 35] }, { entity_id: 'c2', values: [22, 20, null] }] },
  ...over,
})
const withChannels = (data: CompetitionChannels, role: 'agency_admin' | 'client_viewer' = 'agency_admin') => {
  const calls: string[] = []
  renderApp({ route: URINAL, role, wrap: (b) => ({ ...b, competition: { ...b.competition, channels: async (ctx) => (calls.push(ctx.brandId), ready(data)) } }) })
  return calls
}
const section = async (name: string | RegExp) => (await screen.findByRole('heading', { level: 2, name })).closest('section')!

describe('Competiție: blocurile din macheta din decembrie 2026 (decizia AS)', () => {
  it('cardurile „Locul în…” apar doar pe canalele cu loc, cu valoarea serverului; canalul fără date e numit de pagină, cu motivul', async () => {
    withChannels(channels())
    await pageReady('Competiție')
    const row = await screen.findByTestId('channel-ranks')
    const cards = within(row).getAllByRole('article')
    expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual(['Locul în AI', 'Locul în conversații', 'Locul în social media'])
    expect(text(cards[0]!)).toContain('1 din 3')
    expect(text(cards[0]!)).toContain('după share of voice')
    expect(text(cards[1]!)).toContain('2 din 3')
    expect(text(cards[2]!)).toContain('2 din 2')
    expect(screen.queryByRole('article', { name: 'Locul în căutări' })).toBeNull()
    const named = await missingWith(/nu are încă termeni de brand configurați/)
    expect(named).toHaveTextContent('Locul și share of voice în căutări')
    expectNoSourceDisconnected()
  })

  it('un eșantion mic rămâne pe card ca rezervă; locul din social media nu preia rezerva cotei', async () => {
    const d = channels()
    d.channels[0] = { ...d.channels[0]!, status: 'partial', reason: 'Eșantion mic: sub 50 de apariții în perioadă.' }
    withChannels(d)
    await pageReady('Competiție')
    const ai = await screen.findByRole('article', { name: 'Locul în AI' })
    expect(ai).toHaveAttribute('data-status', 'partial')
    expect(ai).toHaveTextContent('Eșantion mic: sub 50 de apariții în perioadă.')
    const social = screen.getByRole('article', { name: 'Locul în social media' })
    expect(social).toHaveAttribute('data-status', 'ok')
    expect(social).not.toHaveTextContent('Intră doar entitățile')
  })

  it('„Share of voice pe canale”: un rând pe canalul cu date, cotele serverului, „Fără date” pentru entitatea care nu intră în total', async () => {
    withChannels(channels())
    await pageReady('Competiție')
    const s = await section('Share of voice pe canale')
    const table = within(s).getByRole('table', { name: 'Share of voice al brandului și al competitorilor, pe canale' })
    const rows = within(table).getAllByTestId('share-row')
    expect(rows.map((r) => r.getAttribute('data-channel'))).toEqual(['ai', 'conversations', 'social'])
    expect(within(table).getAllByRole('columnheader').map((h) => text(h))).toEqual(['Canal', 'Urinal', 'UronovaC1C1', 'CisticareC2C2'])
    const cellsOf = (r: HTMLElement) => within(r).getAllByTestId('share-cell')
    expect(cellsOf(rows[0]!).map((c) => text(c).replace(/\s*\(.*$/, ''))).toEqual(['45 %', '35 %', '20 %'])
    expect(cellsOf(rows[0]!)[0]).toHaveAttribute('title', expect.stringContaining('apariții în răspunsuri: 90 din 200'))
    // Conversații: serverul nu dă un total; celula spune doar numărul entității.
    expect(cellsOf(rows[1]!)[1]!.getAttribute('title')).toMatch(/Uronova, Conversații: 50.% \(mențiuni: 50\)$/)
    const empty = cellsOf(rows[2]!)[2]!
    expect(empty).toHaveAttribute('data-state', 'empty')
    expect(empty).toHaveTextContent('Fără date')
    expect(empty).toHaveAttribute('title', expect.stringContaining('Profilurile competitorului nu sunt colectate pe toată perioada.'))
    expect(s).toHaveTextContent('Social media: Intră doar entitățile cu profilurile colectate pe toată perioada.')
    expect(text(s)).toContain('Fiecare rând se adună la 100 % doar între entitățile care au date pe acel canal.')
    expect(s).not.toHaveTextContent('Căutări')
  })

  it('clientul nu vede motivul tehnic al celulei fără date și nici pe cel din mesajul paginii', async () => {
    withChannels(channels(), 'client_viewer')
    await pageReady('Competiție')
    const s = await section('Share of voice pe canale')
    const empty = within(s).getAllByTestId('share-cell').find((c) => c.getAttribute('data-state') === 'empty')!
    expect(empty.getAttribute('title')).toBe('Cisticare, Social media: fără date în perioadă.')
    const notice = await missingNotice()
    expect(notice).toHaveTextContent('Locul și share of voice în căutări')
    expect(notice.querySelector('[title]')).toBeNull()
  })

  it('„Evoluția share of voice în AI”: o serie pe entitate, la fiecare colectare; lipsa rămâne „Fără date”, nu zero', async () => {
    withChannels(channels())
    await pageReady('Competiție')
    const s = await section('Evoluția share of voice în AI')
    expect(within(s).getByRole('group', { name: 'Serii afișate' })).toHaveTextContent('UrinalUronova (C1)Cisticare (C2)')
    await userEvent.click(within(s).getByRole('button', { name: /Vezi ca tabel/ }))
    const table = within(s).getByRole('table')
    expect(within(table).getAllByRole('columnheader').map((h) => text(h))).toEqual(['Colectare', 'Urinal', 'Uronova (C1)', 'Cisticare (C2)'])
    const last = within(table).getAllByRole('row').at(-1)!
    expect(text(last)).toContain('45,0 %')
    expect(text(last)).toContain('35,0 %')
    expect(text(last)).toContain('Fără date')
    expect(text(last)).not.toMatch(/\b0,0 %/)
  })

  it('„Setul de competitori”: entitatea, rolul și data intrării în set; schimbarea setului în perioadă e spusă', async () => {
    withChannels(channels({ set_changed_in_period: true }))
    await pageReady('Competiție')
    const s = await section('Setul de competitori')
    const rows = within(s).getAllByTestId('set-row').map((r) => [...r.querySelectorAll('th, td')].map((c) => text(c)))
    expect(rows).toEqual([
      ['Urinal', 'Brand', '1 mar. 2026'],
      ['UronovaC1', 'Competitor', '1 mar. 2026'],
      ['CisticareC2', 'Competitor', '1 sept. 2026'],
    ])
    expect(text(s)).toContain('Set de competitori v3, în vigoare din 1 sept. 2026.')
    expect(text(s)).toContain('S-a schimbat în perioada aleasă: comparațiile folosesc setul de acum pe toată perioada.')
    expect(text(await section('Share of voice pe canale'))).toContain('Setul de competitori s-a schimbat la 1 sept. 2026')
  })

  it('fără nicio colectare AI: graficul și rândul nu se desenează, setul rămâne, iar pagina numește canalul', async () => {
    const d = channels({ ai_trend: { collections: [], series: [{ entity_id: 'b', values: [] }] } })
    d.channels[0] = off('ai', 'Nicio colectare de răspunsuri AI în perioada aleasă.')
    withChannels(d)
    await pageReady('Competiție')
    await section('Setul de competitori')
    expect(screen.queryByRole('heading', { level: 2, name: 'Evoluția share of voice în AI' })).toBeNull()
    expect(screen.queryByRole('article', { name: 'Locul în AI' })).toBeNull()
    expect(await missingWith('Nicio colectare de răspunsuri AI în perioada aleasă.')).toHaveTextContent('Locul și share of voice în AI')
  })

  it('niciun canal cu date: fără carduri și fără hartă, doar setul; nimic estimat în loc', async () => {
    const d = channels({ ai_trend: { collections: [], series: [] } })
    d.channels = d.channels.map((c) => off(c.key, `Fără date pe ${c.key}.`))
    withChannels(d)
    await pageReady('Competiție')
    await section('Setul de competitori')
    expect(screen.queryByTestId('channel-ranks')).toBeNull()
    expect(screen.queryByRole('heading', { level: 2, name: 'Share of voice pe canale' })).toBeNull()
    const notice = await missingNotice()
    for (const where of ['AI', 'căutări', 'conversații', 'social media']) expect(notice).toHaveTextContent(`Locul și share of voice în ${where}`)
  })

  it('brand fără set de competitori: blocurile nu se desenează, pagina numește share of voice', async () => {
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, competition: { ...b.competition, channels: async () => notConnected('Brandul nu are încă un set de competitori în vigoare; comparațiile apar după configurarea lui.') } }) })
    await pageReady('Competiție')
    expect(await missingWith(/nu are încă un set de competitori/)).toHaveTextContent('Share of voice pe canale')
    expect(screen.queryByRole('heading', { level: 2, name: 'Setul de competitori' })).toBeNull()
    expect(screen.queryByTestId('channel-ranks')).toBeNull()
  })

  it('eroarea rămâne vizibilă, cu „Reîncearcă”, și nu ascunde matricea (lipsă ≠ eroare)', async () => {
    let n = 0
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, competition: { ...b.competition, channels: async () => (n++ === 0 ? failed('Nu am putut citi datele.') : ready(channels())) } }) })
    await pageReady('Competiție')
    const s = await section('Share of voice pe canale')
    expect(s).toHaveTextContent('Nu am putut citi datele.')
    expect(await screen.findByRole('heading', { level: 2, name: 'Matricea comparativă' })).toBeInTheDocument()
    await userEvent.click(within(s).getByRole('button', { name: /Reîncearcă/ }))
    expect(await screen.findByTestId('channel-ranks')).toBeInTheDocument()
  })

  it('o singură cerere hrănește toate blocurile noi', async () => {
    const calls = withChannels(channels())
    await pageReady('Competiție')
    await section('Setul de competitori')
    expect(calls).toEqual(['brand-urinal'])
  })

  it('previzualizarea (fixtures): cotele unui canal se adună la 100 %; căutările au cotă doar cu termeni de brand (decizia BA)', async () => {
    renderApp({ route: URINAL })
    await pageReady('Competiție')
    const s = await section('Share of voice pe canale')
    const sumOf = (channel: string) => {
      const row = within(s).getAllByTestId('share-row').find((r) => r.getAttribute('data-channel') === channel)!
      return within(row).getAllByTestId('share-cell').reduce((a, c) => a + (Number(text(c).split(' %')[0]!.replace(',', '.')) || 0), 0)
    }
    expect(Math.abs(sumOf('ai') - 100)).toBeLessThan(0.3)
    // Brandul are termeni de brand în previzualizare: canalul „Căutări” are rând, iar cotele lui se adună tot la 100.
    expect(Math.abs(sumOf('search') - 100)).toBeLessThan(0.3)
    cleanup()

    // Un brand fără termeni: canalul lipsește, iar pagina îl numește.
    renderApp({ route: '/brands/brand-proenzi/competition' })
    await pageReady('Competiție')
    expect(await missingNotice()).toHaveTextContent('Locul și share of voice în căutări')
  })
})
