import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { missingNotice } from '../../test/missing'
import { pageReady, renderApp, where } from '../../test/renderApp'

const URINAL = '/brands/brand-urinal/listening'

describe('Listening', () => {
  it('rândul de sus (AI): „Mențiuni” din registru, „Interacțiuni” fără valori inventate și „Sentiment automat” etichetat', async () => {
    renderApp({ route: URINAL })
    await pageReady('Social listening')
    const mentions = await screen.findByRole('article', { name: /^Mențiuni/ })
    await waitFor(() => expect(mentions).not.toHaveAttribute('data-status', 'not_connected'))
    expect(screen.queryByRole('article', { name: 'Listening SoV' })).toBeNull()
    expect(screen.queryByText('Indicator nedefinit')).toBeNull()
    // Fixtures nu au interacțiuni: lipsă explicată, nu zero.
    const eng = await screen.findByRole('article', { name: 'Interacțiuni' })
    expect(await within(eng).findByText('Fără interacțiuni raportate')).toBeInTheDocument()
    expect(within(eng).queryByText(/^0$/)).toBeNull()
    const auto = await screen.findByRole('article', { name: 'Sentiment automat' })
    expect(within(auto).getByText('Automat, neverificat')).toBeInTheDocument()
    expect(await within(auto).findByText('pozitiv')).toBeInTheDocument()
    expect(within(auto).getByRole('img', { name: /^Sentiment automat: Pozitiv/ })).toBeInTheDocument()
  })

  it('distribuția numără doar mențiunile revizuite și spune câte așteaptă; sentimentul automat stă alături, separat (B)', async () => {
    renderApp({ route: URINAL })
    await pageReady('Social listening')
    const s = (await screen.findByRole('heading', { level: 2, name: 'Distribuția sentimentului' })).closest('section')!
    expect(await within(s).findByText(/2 mențiuni așteaptă revizuirea umană/)).toBeInTheDocument()
    expect(within(s).getByRole('img', { name: /^Distribuția sentimentului: Pozitiv .*Neutru .*Negativ/ })).toBeInTheDocument()
    const auto = await within(s).findByRole('group', { name: 'Sentiment automat, neverificat' })
    expect(within(auto).getByText(/Neverificat de un om/)).toBeInTheDocument()
    expect(within(auto).getByText('Automat, neverificat')).toBeInTheDocument()
  })

  it('mențiuni pe zi: totalul, apoi seria pe rețea; ponderea fiecărei rețele', async () => {
    renderApp({ route: `${URINAL}?period=28d` })
    await pageReady('Social listening')
    const sec = (await screen.findByRole('heading', { level: 2, name: 'Mențiuni pe zi' })).closest('section')!
    const list = await within(sec).findByRole('list', { name: 'Mențiuni pe rețea' })
    expect(within(list).getAllByRole('listitem').length).toBeGreaterThan(0)
    await userEvent.click(within(sec).getByRole('tab', { name: 'Pe rețea' }))
    expect(within(sec).getByRole('tab', { name: 'Pe rețea' })).toHaveAttribute('aria-selected', 'true')
  })

  it('vocile principale: autorii externi, fără conturile proprii; fără autori, explicația colectării', async () => {
    renderApp({ route: `${URINAL}?period=28d` })
    await pageReady('Social listening')
    const sec = (await screen.findByRole('heading', { level: 2, name: 'Voci principale' })).closest('section')!
    expect(await within(sec).findByText('mama_de_trei')).toBeInTheDocument()
  })

  it('vocile: mențiuni externe fără autor (colectate înainte de AI) → mesaj, nu listă inventată', async () => {
    renderApp({
      route: URINAL,
      wrap: (b) => ({
        ...b,
        mentions: {
          ...b.mentions,
          overview: async (ctx) => {
            const r = await b.mentions.overview(ctx)
            return r.kind === 'ready' ? { kind: 'ready' as const, data: { ...r.data, top_voices: [], voices_basis: { external: 12, with_author: 0 } } } : r
          },
        },
      }),
    })
    await pageReady('Social listening')
    const sec = (await screen.findByRole('heading', { level: 2, name: 'Voci principale' })).closest('section')!
    expect(await within(sec).findByText(/Autorii mențiunilor se păstrează din 25 nov. 2026/)).toBeInTheDocument()
  })

  it('competiția: brandul și competitorii, cu share of voice, sentiment automat și împărțirea pe rețea; Fără date cu motiv', async () => {
    renderApp({
      route: URINAL,
      wrap: (b) => ({
        ...b,
        mentions: {
          ...b.mentions,
          overview: async (ctx) => {
            const r = await b.mentions.overview(ctx)
            if (r.kind !== 'ready' || !r.data.competition) return r
            const c = r.data.competition
            const [brand, first, ...rest] = c.entities
            const na = { value: null, unit: 'count' as const, status: 'unavailable' as const, coverage: null, reason: 'Niciun cuvânt de tip „competitor” corespunde.' }
            return { kind: 'ready' as const, data: { ...r.data, competition: { ...c, entities: [brand!, { ...first!, mentions: na, share_of_voice: { ...na, unit: 'percent' as const }, tracked: false }, ...rest] } } }
          },
        },
      }),
    })
    await pageReady('Social listening')
    const sec = (await screen.findByRole('heading', { level: 2, name: 'Competiție în listening' })).closest('section')!
    const table = await within(sec).findByRole('table', { name: /Mențiuni, share of voice și sentiment automat/ })
    expect(within(sec).getByText('Tu')).toBeInTheDocument()
    const na = within(table).getAllByText('Fără date')
    expect(na[0]).toHaveAttribute('title', 'Niciun cuvânt de tip „competitor” corespunde.')
    expect(within(table).getByText('Fără cuvânt urmărit')).toBeInTheDocument()
    expect(within(sec).queryByRole('img', { name: /^Share of voice:/ })).toBeNull()
    expect(within(sec).getByRole('table', { name: /pe rețea/ })).toBeInTheDocument()
    expect(within(sec).getByRole('link', { name: 'Competiție' })).toHaveAttribute('href', expect.stringContaining('/brands/brand-urinal/competition'))
  })

  it('topicurile: fără topic urmărit, secțiunea nu se desenează și pagina o numește (AG); cu topicuri, volumul și sentimentul', async () => {
    renderApp({ route: URINAL })
    await pageReady('Social listening')
    await screen.findByRole('heading', { level: 2, name: 'Mențiuni pe zi' })
    await screen.findByRole('table', { name: /Mențiuni, share of voice/ })
    await waitFor(() => expect(screen.getAllByRole('status').some((e) => /nu avem date pentru.*Teme urmărite/.test(e.textContent ?? ''))).toBe(true))
    expect(screen.getByRole('heading', { level: 2, name: 'Teme urmărite', hidden: true }).closest('section')).toHaveAttribute('hidden')
  })

  it('topicurile cu date: eticheta, mențiunile și acoperirea parțială', async () => {
    renderApp({
      route: URINAL,
      wrap: (b) => ({
        ...b,
        mentions: {
          ...b.mentions,
          overview: async (ctx) => {
            const r = await b.mentions.overview(ctx)
            if (r.kind !== 'ready') return r
            const sentiment = { total: 10, positive: 6, neutral: 3, negative: 1, unknown: 0, shares: { positive: 60, neutral: 30, negative: 10 }, net: 50 }
            const topic = { id: 't1', label: 'dureri articulare', mentions: 43, status: 'partial' as const, coverage: 0.5, reason: 'Topicul e colectat doar pentru 01.11.2026 – 14.11.2026.', engagement: 2378, sentiment, platforms: [{ platform: 'facebook', mentions: 30 }] }
            return { kind: 'ready' as const, data: { ...r.data, topics_tracked: true, topics: [topic] } }
          },
        },
      }),
    })
    await pageReady('Social listening')
    const sec = (await screen.findByRole('heading', { level: 2, name: 'Teme urmărite' })).closest('section')!
    expect(await within(sec).findByText('dureri articulare')).toBeInTheDocument()
    expect(within(sec).getByText('43 mențiuni')).toBeInTheDocument()
    expect(within(sec).getByText('Parțial')).toBeInTheDocument()
    expect(within(sec).getByText(/2.378 interacțiuni/)).toBeInTheDocument()
  })

  it('feed: sentiment „Nerevizuit" vs revizuit de cineva; filtrul din URL îl restrânge', async () => {
    renderApp({ route: `${URINAL}?sentiment=unreviewed` })
    await pageReady('Social listening')
    const items = await screen.findAllByTestId('mention')
    expect(items).toHaveLength(2)
    for (const i of items) {
      expect(within(i).getByText('Nerevizuit')).toBeInTheDocument()
      expect(within(i).getByText('Fără revizuire umană încă')).toBeInTheDocument()
    }
  })

  it('marcarea PV arată dialogul, apoi starea „marcat" persistă după reîncărcare', async () => {
    renderApp({ route: URINAL })
    await pageReady('Social listening')
    const first = (await screen.findAllByTestId('mention'))[0]!
    expect(first).toHaveAttribute('data-flagged', 'false')
    await userEvent.click(within(first).getByRole('button', { name: /farmacovigilență/i }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /Confirm|Marchează/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(screen.getAllByTestId('mention')[0]).toHaveAttribute('data-flagged', 'true'))
  })

  it('jurnalul PV s-a mutat în submeniul Farmacovigilență (E-2): agency_admin are linkul, fără jurnal pe pagină', async () => {
    renderApp({ route: `${URINAL}?period=7d` })
    await pageReady('Social listening')
    await screen.findAllByTestId('mention')
    expect(screen.queryByRole('heading', { level: 2, name: 'Jurnal de farmacovigilență' })).toBeNull()
    await userEvent.click(screen.getByRole('link', { name: 'Listening → Farmacovigilență' }))
    await waitFor(() => expect(where()).toBe('/brands/brand-urinal/pharmacovigilance?period=7d'))
    expect(await screen.findByRole('heading', { level: 2, name: 'Jurnal de farmacovigilență' })).toBeInTheDocument()
  })

  it.each(['strategist', 'client_viewer'] as const)('jurnalul PV nu apare și nu se cere pentru %s', async (role) => {
    const pvLog = vi.fn()
    renderApp({ route: URINAL, role, wrap: (b) => ({ ...b, mentions: { ...b.mentions, pvLog } }) })
    await pageReady('Social listening')
    await screen.findAllByTestId('mention')
    expect(screen.queryByRole('heading', { name: 'Jurnal de farmacovigilență' })).toBeNull()
    expect(pvLog).not.toHaveBeenCalled()
  })

  it('cont propriu (D-22): eticheta în feed, filtrul „Autor” din URL ajunge la provider, nota din distribuție', async () => {
    const seen: Array<string | null> = []
    renderApp({
      route: `${URINAL}?author=owned`,
      wrap: (b) => ({
        ...b,
        mentions: {
          ...b.mentions,
          list: async (ctx, q) => {
            seen.push(q.author)
            const r = await b.mentions.list(ctx, { ...q, author: null })
            return r.kind === 'ready' ? { kind: 'ready' as const, data: { ...r.data, items: r.data.items.slice(0, 1).map((m) => ({ ...m, owned_account: true })), total: 1 } } : r
          },
          sentiment: async (ctx) => {
            const r = await b.mentions.sentiment(ctx)
            return r.kind === 'ready' ? { kind: 'ready' as const, data: { ...r.data, owned_excluded: 2 } } : r
          },
        },
      }),
    })
    await pageReady('Social listening')
    const feed = (await screen.findByRole('heading', { level: 2, name: 'Mențiuni' })).closest('section')!
    expect(await within(feed).findByText('Cont propriu')).toBeInTheDocument()
    expect(seen).toContain('owned')
    const dist = (await screen.findByRole('heading', { level: 2, name: 'Distribuția sentimentului' })).closest('section')!
    expect(await within(dist).findByText(/2 postări din conturile proprii ale brandului nu sunt incluse/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Autor:\s*Cont propriu/ }).length).toBeGreaterThan(0)
  })

  describe('filtrul „Limbă” (farmacovigilență, deciziile AC)', () => {
    type Wrap = NonNullable<Parameters<typeof renderApp>[0]['wrap']>
    const spy = (seen: Array<string | null | undefined>): Wrap => (b) => ({
      ...b,
      mentions: {
        ...b.mentions,
        list: async (c, q) => {
          seen.push(q.language)
          const r = await b.mentions.list(c, q)
          return r.kind === 'ready' ? { kind: 'ready' as const, data: { ...r.data, other_language: q.language === 'all' ? 0 : 5 } } : r
        },
      },
    })
    const feed = () => screen.getByRole('heading', { level: 2, name: 'Mențiuni' }).closest('section')!

    it('agency_admin: implicit doar română, cu nota care spune cum vezi și celelalte limbi', async () => {
      const seen: Array<string | null | undefined> = []
      renderApp({ route: URINAL, wrap: spy(seen) })
      await pageReady('Social listening')
      const note = await within(feed()).findByRole('note')
      expect(note).toHaveTextContent('5 mențiuni din perioadă sunt în altă limbă decât româna și nu sunt afișate.')
      expect(note).toHaveTextContent('Pentru verificarea de farmacovigilență, alege „Limbă: Toate limbile”.')
      expect(note).toHaveTextContent('Mențiunile în altă limbă nu se numără nici la „Mențiuni”.')
      expect(seen.every((l) => l === null)).toBe(true)
      expect(screen.getAllByRole('button', { name: 'Limbă' }).length).toBeGreaterThan(0)
    })

    it('agency_admin: „Toate limbile” din URL ajunge la provider, iar feed-ul spune ce nu se schimbă', async () => {
      const seen: Array<string | null | undefined> = []
      renderApp({ route: `${URINAL}?language=all`, wrap: spy(seen) })
      await pageReady('Social listening')
      expect(await within(feed()).findByText(/Afișezi mențiunile în toate limbile, pentru verificarea de farmacovigilență/)).toBeInTheDocument()
      expect(feed()).toHaveTextContent('Distribuția sentimentului și indicatorii rămân doar pe limba română.')
      expect(feed()).not.toHaveTextContent('în altă limbă decât româna și nu')
      expect(seen).toContain('all')
      expect(screen.getAllByRole('button', { name: /Limbă:\s*Toate limbile/ }).length).toBeGreaterThan(0)
      expect(within(feed()).getAllByRole('button', { name: 'Marchează pentru farmacovigilență' }).length).toBeGreaterThan(0)
    })

    it('filtrul se alege din bară și schimbă cererea', async () => {
      const seen: Array<string | null | undefined> = []
      renderApp({ route: URINAL, wrap: spy(seen) })
      await pageReady('Social listening')
      await within(feed()).findAllByTestId('mention')
      await userEvent.click(screen.getAllByRole('button', { name: 'Limbă' })[0]!)
      await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Toate limbile' }))
      await waitFor(() => expect(seen).toContain('all'))
      expect(where()).toContain('language=all')
    })

    it.each(['strategist', 'client_viewer'] as const)('%s: filtrul nu apare, iar ?language=all din URL e ignorat', async (role) => {
      const seen: Array<string | null | undefined> = []
      renderApp({ route: `${URINAL}?language=all`, role, wrap: spy(seen) })
      await pageReady('Social listening')
      const note = await within(feed()).findByRole('note')
      expect(note).toHaveTextContent('5 mențiuni din perioadă sunt în altă limbă decât româna și nu sunt afișate.')
      expect(note).not.toHaveTextContent('Toate limbile')
      expect(seen.length).toBeGreaterThan(0)
      expect(seen.every((l) => l === null)).toBe(true)
      expect(screen.queryByRole('button', { name: 'Limbă' })).toBeNull()
      expect(screen.queryByRole('button', { name: /Limbă:/ })).toBeNull()
    })
  })

  describe('mențiuni fără conținut (web, din Planable)', () => {
    type Wrap = NonNullable<Parameters<typeof renderApp>[0]['wrap']>
    const withCount = (n: number, empty = false): Wrap => (b) => ({
      ...b,
      mentions: {
        ...b.mentions,
        list: async (c, q) => { const r = await b.mentions.list(c, q); return r.kind === 'ready' ? { kind: 'ready' as const, data: { ...r.data, ...(empty ? { items: [], total: 0 } : {}), without_content: n } } : r },
        sentiment: async (c) => { const r = await b.mentions.sentiment(c); return r.kind === 'ready' ? { kind: 'ready' as const, data: { ...r.data, without_content: n } } : r },
      },
    })
    const feed = () => screen.getByRole('heading', { level: 2, name: 'Mențiuni' }).closest('section')!

    it('feed-ul spune câte au venit fără text și link și nu arată carduri goale pentru ele', async () => {
      renderApp({ route: '/brands/brand-urinal/listening', wrap: withCount(1068) })
      await pageReady('Social listening')
      const note = await within(feed()).findByRole('note')
      expect(note.textContent?.replace(/\s/g, ' ')).toContain('1.068 mențiuni din perioadă au venit de la sursă fără text și fără link')
      expect(note).toHaveTextContent('Sunt numărate la „Mențiuni”, dar nu pot fi afișate sau revizuite.')
      const cards = within(feed()).getAllByTestId('mention')
      expect(cards.length).toBeGreaterThan(0)
      expect(cards.every((c) => (c.textContent ?? '').trim().length > 0)).toBe(true)
    })

    it('fără nicio mențiune cu conținut: starea goală explică de ce, în loc de „schimbă filtrele”', async () => {
      renderApp({ route: '/brands/brand-urinal/listening', wrap: withCount(1, true) })
      await pageReady('Social listening')
      expect(await within(feed()).findByText('Nicio mențiune de afișat')).toBeInTheDocument()
      expect(feed()).toHaveTextContent('1 mențiune din perioadă a venit de la sursă fără text și fără link')
      expect(within(feed()).queryByText('Schimbă sentimentul, sursa sau perioada.')).toBeNull()
    })

    it('distribuția le menționează separat și nu le pune la „așteaptă revizuirea”', async () => {
      renderApp({ route: '/brands/brand-urinal/listening', wrap: withCount(12) })
      await pageReady('Social listening')
      const dist = screen.getByRole('heading', { level: 2, name: 'Distribuția sentimentului' }).closest('section')!
      expect(await within(dist).findByText(/12 mențiuni au venit de la sursă fără text și fără link și nu pot fi revizuite\./)).toBeInTheDocument()
      expect(dist).toHaveTextContent(/2 mențiuni așteaptă revizuirea umană/)
    })

    it('mențiunile în altă limbă (deciziile AC): feed-ul și distribuția spun câte au fost lăsate deoparte', async () => {
      const wrap: Wrap = (b) => ({
        ...b,
        mentions: {
          ...b.mentions,
          list: async (c, q) => { const r = await b.mentions.list(c, q); return r.kind === 'ready' ? { kind: 'ready' as const, data: { ...r.data, other_language: 37 } } : r },
          sentiment: async (c) => { const r = await b.mentions.sentiment(c); return r.kind === 'ready' ? { kind: 'ready' as const, data: { ...r.data, other_language: 37 } } : r },
        },
      })
      renderApp({ route: '/brands/brand-urinal/listening', wrap })
      await pageReady('Social listening')
      const note = await within(feed()).findByRole('note')
      expect(note).toHaveTextContent('37 mențiuni din perioadă sunt în altă limbă decât româna și nu sunt afișate.')
      const dist = screen.getByRole('heading', { level: 2, name: 'Distribuția sentimentului' }).closest('section')!
      expect(await within(dist).findByText('37 mențiuni sunt în altă limbă decât româna și nu sunt incluse.')).toBeInTheDocument()
    })

    it('doar mențiuni în altă limbă: starea goală spune de ce', async () => {
      const wrap: Wrap = (b) => ({
        ...b,
        mentions: { ...b.mentions, list: async (c, q) => { const r = await b.mentions.list(c, q); return r.kind === 'ready' ? { kind: 'ready' as const, data: { ...r.data, items: [], total: 0, other_language: 1 } } : r } },
      })
      renderApp({ route: '/brands/brand-urinal/listening', wrap })
      await pageReady('Social listening')
      expect(await within(feed()).findByText('Nicio mențiune de afișat')).toBeInTheDocument()
      expect(feed()).toHaveTextContent('1 mențiune din perioadă e în altă limbă decât româna și nu e afișată.')
    })

    it('fără astfel de mențiuni, nu apare nicio notă', async () => {
      renderApp({ route: '/brands/brand-urinal/listening' })
      await pageReady('Social listening')
      await within(feed()).findAllByTestId('mention')
      expect(within(feed()).queryByRole('note')).toBeNull()
    })
  })
})

describe('Social listening: cardul „De revizuit” (decizia AT)', () => {
  const flat = (e: Element) => (e.textContent ?? '').replace(/[  ]/g, ' ')

  it('arată câte mențiuni așteaptă revizuirea: același număr ca în nota distribuției', async () => {
    renderApp({ route: URINAL, role: 'strategist' })
    await pageReady('Social listening')
    const card = await screen.findByRole('article', { name: 'De revizuit' })
    await waitFor(() => expect(flat(card)).toMatch(/De revizuit.*2.*8 mențiuni revizuite în perioadă\./))
    const s = (await screen.findByRole('heading', { level: 2, name: 'Distribuția sentimentului' })).closest('section')!
    expect(await within(s).findByText(/2 mențiuni așteaptă revizuirea umană/)).toBeInTheDocument()
  })

  it('echipa are drumul spre mențiunile nerevizuite: filtrul din listă, păstrând perioada', async () => {
    renderApp({ route: `${URINAL}?period=7d`, role: 'account' })
    await pageReady('Social listening')
    const card = await screen.findByRole('article', { name: 'De revizuit' })
    const link = await within(card).findByRole('link', { name: 'Vezi mențiunile' })
    expect(link.getAttribute('href')).toBe('/brands/brand-urinal/listening?period=7d&sentiment=unreviewed&author=external#feed')
    await userEvent.click(link)
    await waitFor(() => expect(where()).toBe('/brands/brand-urinal/listening?period=7d&sentiment=unreviewed&author=external'))
    await waitFor(async () => {
      const items = await screen.findAllByTestId('mention')
      for (const i of items) expect(within(i).getByText('Nerevizuit')).toBeInTheDocument()
    })
  })

  it('clientul vede numărul, fără niciun control', async () => {
    renderApp({ route: URINAL, role: 'client_viewer' })
    await pageReady('Social listening')
    const card = await screen.findByRole('article', { name: 'De revizuit' })
    await waitFor(() => expect(flat(card)).toMatch(/De revizuit.*\d/))
    expect(within(card).queryByRole('link')).toBeNull()
    expect(within(card).queryByRole('button', { name: /revizui|etichet/i })).toBeNull()
  })

  it('cu zero mențiuni de revizuit, cardul arată „0” și nu oferă niciun drum', async () => {
    renderApp({
      route: URINAL,
      role: 'strategist',
      wrap: (b) => ({ ...b, mentions: { ...b.mentions, sentiment: async (c) => { const r = await b.mentions.sentiment(c); return r.kind === 'ready' ? { ...r, data: { ...r.data, unreviewed: 0 } } : r } } }),
    })
    await pageReady('Social listening')
    const card = await screen.findByRole('article', { name: 'De revizuit' })
    await waitFor(() => expect(flat(card)).toMatch(/De revizuit.*0.*revizuite în perioadă\./))
    expect(within(card).queryByRole('link')).toBeNull()
  })

  it('fără mențiuni colectate, cardul nu se desenează', async () => {
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, mentions: { ...b.mentions, sentiment: async () => ({ kind: 'not_connected', reason: 'Mențiunile nu sunt încă colectate pentru acest brand.' }) } }) })
    await pageReady('Social listening')
    await screen.findByRole('article', { name: /^Mențiuni/ })
    await waitFor(() => expect(screen.queryByRole('article', { name: 'De revizuit' })).toBeNull())
    expect(screen.queryByText(/Sursă neconectată/)).toBeNull()
  })
})

describe('Social listening: revizuirea sentimentului (decizia BE)', () => {
  const flat = (e: Element) => (e.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')
  const QUEUE = `${URINAL}?sentiment=unreviewed&author=external`
  type Summary = { can_review: boolean; reviewed: number; measured: number; unmeasured: number; median_seconds: number | null }
  const withSummary = (data: Summary) => (b: Parameters<NonNullable<Parameters<typeof renderApp>[0]['wrap']>>[0]) => ({ ...b, mentions: { ...b.mentions, reviewSummary: async () => ({ kind: 'ready' as const, data }) } })

  it('strategistul etichetează o mențiune din coadă: pleacă brandul, mențiunea și eticheta, iar mențiunea iese din coadă', async () => {
    const sent: unknown[][] = []
    renderApp({
      route: QUEUE,
      role: 'strategist',
      wrap: (b) => ({ ...b, mentions: { ...b.mentions, review: async (...a) => { sent.push(a); return b.mentions.review(...a) } } }),
    })
    await pageReady('Social listening')
    const card = await screen.findByRole('article', { name: 'De revizuit' })
    await waitFor(() => expect(flat(card)).toMatch(/De revizuit.*2.*8 mențiuni revizuite/))
    const items = await screen.findAllByTestId('mention')
    expect(items).toHaveLength(2)
    const group = await within(items[0]!).findByRole('group', { name: 'Etichetează sentimentul' })
    expect(within(group).getAllByRole('button').map((x) => x.textContent)).toEqual(['Pozitiv', 'Neutru', 'Negativ'])
    for (const x of within(group).getAllByRole('button')) expect(x).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(within(group).getByRole('button', { name: 'Negativ' }))
    await waitFor(() => expect(screen.getAllByTestId('mention')).toHaveLength(1))
    expect(sent).toHaveLength(1)
    expect(sent[0]).toEqual(['brand-urinal', expect.any(String), 'negative'])
    // Cardul și distribuția se recitesc de la provider: una mai puțin de revizuit, una în plus revizuită.
    await waitFor(() => expect(flat(card)).toMatch(/De revizuit.*1.*9 mențiuni revizuite/))
  })

  it('o mențiune deja revizuită: eticheta curentă e apăsată și nu se poate trimite din nou; schimbarea ei se vede pe card', async () => {
    renderApp({ route: `${URINAL}?sentiment=positive`, role: 'agency_admin' })
    await pageReady('Social listening')
    const first = (await screen.findAllByTestId('mention'))[0]!
    const group = await within(first).findByRole('group', { name: 'Schimbă eticheta de sentiment' })
    expect(within(group).getByRole('button', { name: 'Pozitiv' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(group).getByRole('button', { name: 'Pozitiv' })).toBeDisabled()
    expect(within(group).getByRole('button', { name: 'Neutru' })).toBeEnabled()
    const n = screen.getAllByTestId('mention').length
    await userEvent.click(within(group).getByRole('button', { name: 'Neutru' }))
    // Lista e filtrată pe „Pozitiv”: mențiunea reetichetată iese din ea.
    await waitFor(() => expect(screen.queryAllByTestId('mention').length).toBe(n - 1))
  })

  it('rolul account și clientul văd rezultatul, fără butoane', async () => {
    for (const role of ['account', 'client_viewer'] as const) {
      renderApp({ route: URINAL, role })
      await pageReady('Social listening')
      await screen.findAllByTestId('mention')
      await screen.findByRole('article', { name: 'Timp până la revizuire' })
      expect(screen.queryByRole('group', { name: /sentiment/ }), role).toBeNull()
      expect(screen.queryByRole('button', { name: /^(Pozitiv|Neutru|Negativ)$/ }), role).toBeNull()
      cleanup()
    }
  })

  it('cine revizuiește hotărăște serverul (`can_review`), nu rolul din interfață', async () => {
    renderApp({ route: URINAL, role: 'strategist', wrap: withSummary({ can_review: false, reviewed: 0, measured: 0, unmeasured: 0, median_seconds: null }) })
    await pageReady('Social listening')
    await screen.findAllByTestId('mention')
    await screen.findByRole('article', { name: 'Timp până la revizuire' })
    expect(screen.queryByRole('group', { name: /sentiment/ })).toBeNull()
  })

  it('postările din conturile proprii nu se etichetează (nu intră în sentiment, D-22)', async () => {
    renderApp({
      route: URINAL,
      role: 'strategist',
      wrap: (b) => ({
        ...b,
        mentions: {
          ...b.mentions,
          list: async (ctx, q) => {
            const r = await b.mentions.list(ctx, q)
            return r.kind === 'ready' ? { kind: 'ready' as const, data: { ...r.data, items: r.data.items.slice(0, 2).map((m, i) => ({ ...m, owned_account: i === 0 })), total: 2 } } : r
          },
        },
      }),
    })
    await pageReady('Social listening')
    const items = await screen.findAllByTestId('mention')
    expect(items).toHaveLength(2)
    expect(within(items[0]!).getByText('Cont propriu')).toBeInTheDocument()
    // Mențiunea externă de alături are butoanele; postarea proprie nu.
    await within(items[1]!).findByRole('group', { name: /sentiment/ })
    expect(within(items[0]!).queryByRole('group', { name: /sentiment/ })).toBeNull()
  })

  it('refuzul serverului se arată lângă butoane și nu schimbă nimic pe card', async () => {
    renderApp({
      route: QUEUE,
      role: 'strategist',
      wrap: (b) => ({ ...b, mentions: { ...b.mentions, review: async () => ({ kind: 'error' as const, message: 'Mențiunea are deja această etichetă.' }) } }),
    })
    await pageReady('Social listening')
    const first = (await screen.findAllByTestId('mention'))[0]!
    const group = await within(first).findByRole('group', { name: 'Etichetează sentimentul' })
    await userEvent.click(within(group).getByRole('button', { name: 'Pozitiv' }))
    expect(await within(first).findByRole('alert')).toHaveTextContent('Mențiunea are deja această etichetă.')
    expect(within(first).getByText('Nerevizuit')).toBeInTheDocument()
    expect(screen.getAllByTestId('mention')).toHaveLength(2)
    expect(within(group).getByRole('button', { name: 'Pozitiv' })).toBeEnabled()
  })

  it('„Timp până la revizuire”: mediana de la server, cu mențiunile care nu se pot măsura spuse separat', async () => {
    renderApp({ route: URINAL, role: 'client_viewer', wrap: withSummary({ can_review: false, reviewed: 5, measured: 4, unmeasured: 1, median_seconds: 8100 }) })
    await pageReady('Social listening')
    const card = await screen.findByRole('article', { name: 'Timp până la revizuire' })
    await waitFor(() => expect(flat(card)).toMatch(/2 h 15 min/))
    expect(flat(card)).toMatch(/Mediana pe 4 mențiuni revizuite în perioadă\. Una a intrat înainte să ținem momentul intrării și nu se poate măsura\./)
    expect(card).toHaveAttribute('data-status', 'partial')
  })

  it('toate măsurabile: stare completă; mai multe nemăsurabile: pluralul', async () => {
    renderApp({ route: URINAL, wrap: withSummary({ can_review: true, reviewed: 1, measured: 1, unmeasured: 0, median_seconds: 3 * 86400 + 4 * 3600 }) })
    await pageReady('Social listening')
    const card = await screen.findByRole('article', { name: 'Timp până la revizuire' })
    await waitFor(() => expect(flat(card)).toMatch(/3 zile 4 h.*Mediana pe 1 mențiune revizuită în perioadă\./))
    expect(card).toHaveAttribute('data-status', 'ok')
    expect(flat(card)).not.toMatch(/momentul intrării/)
    cleanup()
    renderApp({ route: URINAL, wrap: withSummary({ can_review: true, reviewed: 9, measured: 6, unmeasured: 3, median_seconds: 40 }) })
    await pageReady('Social listening')
    const again = await screen.findByRole('article', { name: 'Timp până la revizuire' })
    await waitFor(() => expect(flat(again)).toMatch(/sub 1 min.*3 au intrat înainte să ținem momentul intrării și nu se pot măsura\./))
  })

  it('fără revizuiri în perioadă sau fără nimic de măsurat: cardul spune de ce, fără zero și fără durată', async () => {
    renderApp({ route: URINAL, wrap: withSummary({ can_review: true, reviewed: 0, measured: 0, unmeasured: 0, median_seconds: null }) })
    await pageReady('Social listening')
    const card = await screen.findByRole('article', { name: 'Timp până la revizuire' })
    await waitFor(() => expect(flat(card)).toMatch(/Nicio revizuire în perioadă.*Nicio mențiune nu a fost revizuită în perioada aleasă\./))
    expect(flat(card)).not.toMatch(/\d+ (min|h|zi)/)
    expect(card).toHaveAttribute('data-status', 'cannot_compute')
    cleanup()
    renderApp({ route: URINAL, wrap: withSummary({ can_review: true, reviewed: 3, measured: 0, unmeasured: 3, median_seconds: null }) })
    await pageReady('Social listening')
    const again = await screen.findByRole('article', { name: 'Timp până la revizuire' })
    await waitFor(() => expect(flat(again)).toMatch(/Nu se poate măsura.*3 mențiuni revizuite în perioadă, toate intrate înainte să ținem momentul intrării\./))
  })

  it('fără mențiuni colectate, cardul nu se desenează; la eroare spune că nu a putut citi', async () => {
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, mentions: { ...b.mentions, reviewSummary: async () => ({ kind: 'not_connected' as const, reason: 'Mențiunile nu sunt încă colectate pentru acest brand.' }) } }) })
    await pageReady('Social listening')
    await screen.findByRole('article', { name: 'De revizuit' })
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Timp până la revizuire' })).toBeNull())
    cleanup()
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, mentions: { ...b.mentions, reviewSummary: async () => ({ kind: 'error' as const, message: 'x' }) } }) })
    await pageReady('Social listening')
    const card = await screen.findByRole('article', { name: 'Timp până la revizuire' })
    await waitFor(() => expect(flat(card)).toMatch(/Nu am putut citi datele/))
    expect(screen.queryByRole('group', { name: /sentiment/ })).toBeNull()
  })
})

describe('Social listening: „De unde vin mențiunile” (decizia BF)', () => {
  const flat = (e: Element) => (e.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')
  type Types = { total: number; without_content: number; types: Array<{ type: 'social' | 'news' | 'forum' | 'blog' | 'review' | 'web' | 'other' | 'unknown'; mentions: number; share_pct: number; without_content: number }> }
  const withTypes = (data: Types) => (b: Parameters<NonNullable<Parameters<typeof renderApp>[0]['wrap']>>[0]) => ({ ...b, mentions: { ...b.mentions, sourceTypes: async () => ({ kind: 'ready' as const, data }) } })
  const section = async () => (await screen.findByRole('heading', { level: 2, name: 'De unde vin mențiunile' })).closest('section')!

  it('barele: tipurile în ordinea serverului, cu numărul și ponderea trimise de el; clientul vede la fel, fără numele instrumentului', async () => {
    renderApp({
      route: URINAL,
      role: 'client_viewer',
      wrap: withTypes({
        total: 20,
        without_content: 5,
        types: [
          { type: 'social', mentions: 11, share_pct: 55, without_content: 0 },
          { type: 'web', mentions: 5, share_pct: 25, without_content: 5 },
          { type: 'forum', mentions: 2, share_pct: 10, without_content: 0 },
          { type: 'news', mentions: 1, share_pct: 5, without_content: 0 },
          { type: 'unknown', mentions: 1, share_pct: 5, without_content: 0 },
        ],
      }),
    })
    await pageReady('Social listening')
    const s = await section()
    const rows = await within(s).findAllByTestId('source-type')
    expect(rows.map(flat)).toEqual(['Rețele sociale1155 %', 'Web, tip neprecizat525 %', 'Forumuri210 %', 'Presă online15 %', 'Sursă necunoscută15 %'])
    expect(within(s).getByText('Tipul de sursă, în perioada aleasă.')).toBeInTheDocument()
    expect(within(s).getByText(/Mențiunile de pe web vin fără un tip mai precis/)).toBeInTheDocument()
    expect(within(s).getByText('5 mențiuni au venit fără text și fără link: sunt numărate, dar nu pot fi afișate sau revizuite.')).toBeInTheDocument()
    expect(flat(s)).not.toMatch(/Planable/i)
  })

  it('fără mențiuni de pe web și fără mențiuni goale, notele nu apar; una singură are singularul', async () => {
    renderApp({ route: URINAL, wrap: withTypes({ total: 4, without_content: 0, types: [{ type: 'social', mentions: 3, share_pct: 75, without_content: 0 }, { type: 'review', mentions: 1, share_pct: 25, without_content: 0 }] }) })
    await pageReady('Social listening')
    const s = await section()
    expect((await within(s).findAllByTestId('source-type')).map(flat)).toEqual(['Rețele sociale375 %', 'Recenzii125 %'])
    expect(within(s).queryByText(/tip mai precis/)).toBeNull()
    expect(within(s).queryByText(/fără text și fără link/)).toBeNull()
    cleanup()
    renderApp({ route: URINAL, wrap: withTypes({ total: 1, without_content: 1, types: [{ type: 'web', mentions: 1, share_pct: 100, without_content: 1 }] }) })
    await pageReady('Social listening')
    expect(await within(await section()).findByText('O mențiune a venit fără text și fără link: e numărată, dar nu poate fi afișată sau revizuită.')).toBeInTheDocument()
  })

  it('fără mențiuni în perioadă: o spune, fără bare și fără zerouri', async () => {
    renderApp({ route: URINAL, wrap: withTypes({ total: 0, without_content: 0, types: [] }) })
    await pageReady('Social listening')
    const s = await section()
    expect(await within(s).findByText('Nicio mențiune în perioadă')).toBeInTheDocument()
    expect(within(s).queryAllByTestId('source-type')).toHaveLength(0)
  })

  it('fără mențiuni colectate, blocul nu se desenează și pagina îl numește', async () => {
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, mentions: { ...b.mentions, sourceTypes: async () => ({ kind: 'not_connected' as const, reason: 'Mențiunile nu sunt încă colectate pentru acest brand.' }) } }) })
    await pageReady('Social listening')
    await screen.findByRole('article', { name: 'De revizuit' })
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'De unde vin mențiunile' })).toBeNull())
    await waitFor(async () => expect(await missingNotice()).toHaveTextContent('De unde vin mențiunile'))
  })

  it('din previzualizare: tipurile brandului, adunate la totalul paginii', async () => {
    renderApp({ route: URINAL })
    await pageReady('Social listening')
    const rows = await within(await section()).findAllByTestId('source-type')
    expect(rows.length).toBeGreaterThan(1)
    expect(flat(rows[0]!)).toMatch(/^(Rețele sociale|Forumuri|Recenzii|Presă online)\d+\d+(,\d)? %$/)
  })
})

describe('Listening: paginarea listei, sigla și filtrul pe platformă (decizia CC)', () => {
  const feed = () => screen.getByRole('region', { name: 'Mențiuni' })
  const chips = () => within(within(feed()).getByRole('group', { name: 'Filtrează după platformă' })).getAllByRole('button')
  const chipText = () => chips().map((b) => `${b.textContent}${b.getAttribute('aria-pressed') === 'true' ? '*' : ''}`)
  const pager = () => within(feed()).getByRole('navigation', { name: 'Paginare mențiuni' })
  const ids = () => within(feed()).getAllByTestId('mention').map((m) => within(m).getByRole('article').getAttribute('aria-label'))

  /** O listă lungă, sintetică: `total` mențiuni numerotate, ca paginile să se poată deosebi. Reține cererile primite. */
  function long(total: number, seen: Array<{ page: number; size: number; source: string | null }>, gate?: (page: number) => Promise<void>) {
    return (b: Parameters<NonNullable<Parameters<typeof renderApp>[0]['wrap']>>[0]) => ({
      ...b,
      mentions: {
        ...b.mentions,
        list: async (ctx: Parameters<typeof b.mentions.list>[0], q: Parameters<typeof b.mentions.list>[1]) => {
          seen.push({ page: q.page, size: q.page_size, source: q.source })
          await gate?.(q.page)
          const base = await b.mentions.list(ctx, { ...q, source: null, page: 1, page_size: 1 })
          if (base.kind !== 'ready') return base
          const one = base.data.items[0]!
          const n = q.source === 'instagram' ? 3 : total
          const start = (q.page - 1) * q.page_size
          const items = Array.from({ length: Math.max(0, Math.min(q.page_size, n - start)) }, (_, i) => ({ ...one, id: `m-${start + i + 1}`, author: `Autor ${start + i + 1}`, source_name: q.source ?? 'facebook', url: null }))
          return { kind: 'ready' as const, data: { ...base.data, items, total: n, page: q.page, page_size: q.page_size, platforms: [{ platform: 'facebook', total: total - 3 }, { platform: 'instagram', total: 3 }] } }
        },
        sources: async () => ({ kind: 'ready' as const, data: ['facebook', 'instagram'] }),
      },
    })
  }

  it('fiecare mențiune își arată platforma cu siglă, lângă nume', async () => {
    renderApp({ route: URINAL })
    await pageReady('Social listening')
    const reddit = (await within(feed()).findAllByTestId('mention')).find((m) => m.querySelector('[data-platform="reddit"]'))!
    const mark = reddit.querySelector('[data-platform="reddit"]')!
    expect(mark).toHaveTextContent('Reddit')
    expect(mark.querySelector('svg')).not.toBeNull()
    // Un nume liber de sursă rămâne întreg lângă sigla tipului ei.
    expect(feed().querySelector('[data-platform="forum"]')).toHaveTextContent('Forum Sănătatea Ta')
  })

  it('butoanele de platformă: numere de la server, adunate la „Toate”; o apăsare filtrează lista și rămâne în adresă', async () => {
    const { providers } = renderApp({ route: URINAL })
    const overview = vi.spyOn(providers.mentions, 'overview')
    await pageReady('Social listening')
    await within(feed()).findAllByTestId('mention')
    expect(chipText()).toEqual(['Toate10*', 'Facebook (public)2', 'Forum Sănătatea Ta2', 'Reddit2', 'Review farmacie online2', 'Instagram (public)1', 'Știri online1'])
    const before = overview.mock.calls.length

    await userEvent.click(within(feed()).getByRole('button', { name: /Reddit/ }))
    await waitFor(() => expect(within(feed()).getAllByTestId('mention')).toHaveLength(2))
    expect(where()).toContain('source=Reddit')
    // Celelalte platforme rămân în rând, cu aceleași numere, ca filtrul să poată fi schimbat.
    expect(chipText()).toEqual(['Toate10', 'Facebook (public)2', 'Forum Sănătatea Ta2', 'Reddit2*', 'Review farmacie online2', 'Instagram (public)1', 'Știri online1'])
    for (const m of within(feed()).getAllByTestId('mention')) expect(m.querySelector('[data-platform="reddit"]')).not.toBeNull()
    // Filtrul e al listei: restul paginii nu se recitește.
    expect(overview.mock.calls.length).toBe(before)
    // Același filtru e și în bara de sus, sub același nume.
    expect(screen.getAllByRole('button', { name: /Platformă:\s*Reddit/ }).length).toBeGreaterThan(0)

    // A doua apăsare pe platforma aleasă o scoate; la fel „Toate”.
    await userEvent.click(within(feed()).getByRole('button', { name: /Reddit/ }))
    await waitFor(() => expect(within(feed()).getAllByTestId('mention')).toHaveLength(10))
    expect(where()).not.toContain('source=')
  })

  it('filtrul din adresă se aplică la deschidere; cu filtrele celelalte, numerele vin tot de la server', async () => {
    renderApp({ route: `${URINAL}?source=Reddit&sentiment=unreviewed` })
    await pageReady('Social listening')
    expect(await within(feed()).findAllByTestId('mention')).toHaveLength(2)
    expect(chipText()).toEqual(['Toate2', 'Reddit2*'])
    await userEvent.click(within(feed()).getByRole('button', { name: /^Toate/ }))
    await waitFor(() => expect(where()).not.toContain('source='))
    expect(where()).toContain('sentiment=unreviewed')
  })

  it('o platformă aleasă fără mențiuni pentru celelalte filtre rămâne în rând, cu zero, ca să poată fi scoasă', async () => {
    renderApp({ route: `${URINAL}?source=${encodeURIComponent('Știri online')}&sentiment=unreviewed` })
    await pageReady('Social listening')
    expect(await within(feed()).findByText('Nicio mențiune pentru filtrele alese')).toBeInTheDocument()
    expect(chipText()).toEqual(['Toate2', 'Reddit2', 'Știri online0*'])
  })

  it('o singură platformă în perioadă: nu e nimic de filtrat, deci butoanele nu apar', async () => {
    renderApp({ route: `${URINAL}?sentiment=unreviewed` })
    await pageReady('Social listening')
    await within(feed()).findAllByTestId('mention')
    expect(within(feed()).queryByRole('group', { name: 'Filtrează după platformă' })).toBeNull()
  })

  it('zece pe pagină, cu numere de pagină; un număr duce direct la pagina lui și lista se citește de sus', async () => {
    const seen: Array<{ page: number; size: number; source: string | null }> = []
    renderApp({ route: URINAL, wrap: long(25, seen) })
    await pageReady('Social listening')
    expect(await within(feed()).findAllByTestId('mention')).toHaveLength(10)
    expect(seen[0]).toEqual({ page: 1, size: 10, source: null })
    expect(pager()).toHaveTextContent('1-10 din 25')
    expect(within(pager()).getByRole('button', { name: 'Pagina 1' })).toHaveAttribute('aria-current', 'page')
    expect(within(pager()).getByRole('button', { name: 'Înapoi' })).toBeDisabled()
    const top = vi.fn()
    document.getElementById('feed')!.scrollIntoView = top

    await userEvent.click(within(pager()).getByRole('button', { name: 'Pagina 3' }))
    await waitFor(() => expect(ids()).toEqual(['Postare Facebook, Autor 21', 'Postare Facebook, Autor 22', 'Postare Facebook, Autor 23', 'Postare Facebook, Autor 24', 'Postare Facebook, Autor 25']))
    expect(seen[seen.length - 1]).toEqual({ page: 3, size: 10, source: null })
    expect(pager()).toHaveTextContent('21-25 din 25')
    expect(within(pager()).getByRole('button', { name: 'Pagina 3' })).toHaveAttribute('aria-current', 'page')
    expect(within(pager()).getByRole('button', { name: 'Înainte' })).toBeDisabled()
    expect(top).toHaveBeenCalledTimes(1)

    await userEvent.click(within(pager()).getByRole('button', { name: 'Înapoi' }))
    await waitFor(() => expect(pager()).toHaveTextContent('11-20 din 25'))
    expect(ids()[0]).toBe('Postare Facebook, Autor 11')
  })

  it('cât vine pagina nouă, cea veche rămâne pe ecran (fără „se încarcă”), iar butoanele așteaptă', async () => {
    const seen: Array<{ page: number; size: number; source: string | null }> = []
    let release = () => {}
    const gate = (page: number) => (page === 2 ? new Promise<void>((r) => (release = r)) : Promise.resolve())
    renderApp({ route: URINAL, wrap: long(25, seen, gate) })
    await pageReady('Social listening')
    await within(feed()).findAllByTestId('mention')
    await userEvent.click(within(pager()).getByRole('button', { name: 'Înainte' }))
    await waitFor(() => expect(seen.some((s) => s.page === 2)).toBe(true))
    expect(within(feed()).queryByRole('status', { name: 'Se încarcă mențiunile' })).toBeNull()
    expect(ids()[0]).toBe('Postare Facebook, Autor 1')
    expect(feed().querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(within(pager()).getByRole('button', { name: 'Înainte' })).toBeDisabled()
    expect(within(pager()).getByRole('button', { name: 'Pagina 2' })).toHaveAttribute('aria-current', 'page')
    release()
    await waitFor(() => expect(ids()[0]).toBe('Postare Facebook, Autor 11'))
    expect(feed().querySelector('[aria-busy="true"]')).toBeNull()
  })

  it('un filtru nou pornește lista de la prima pagină', async () => {
    const seen: Array<{ page: number; size: number; source: string | null }> = []
    renderApp({ route: URINAL, wrap: long(25, seen) })
    await pageReady('Social listening')
    await within(feed()).findAllByTestId('mention')
    await userEvent.click(within(pager()).getByRole('button', { name: 'Pagina 2' }))
    await waitFor(() => expect(pager()).toHaveTextContent('11-20 din 25'))
    await userEvent.click(within(feed()).getByRole('button', { name: /Instagram/ }))
    await waitFor(() => expect(within(feed()).getAllByTestId('mention')).toHaveLength(3))
    expect(seen[seen.length - 1]).toEqual({ page: 1, size: 10, source: 'instagram' })
    expect(chipText()).toEqual(['Toate25', 'Facebook22', 'Instagram3*'])
    // Trei mențiuni încap pe o pagină: paginarea dispare.
    expect(within(feed()).queryByRole('navigation', { name: 'Paginare mențiuni' })).toBeNull()
  })

  it('dacă pagina curentă rămâne dincolo de ultima (lista s-a scurtat), lista se întoarce pe ultima pagină', async () => {
    const seen: Array<{ page: number; size: number; source: string | null }> = []
    let total = 25
    renderApp({
      route: URINAL,
      wrap: (b) => {
        const w = long(25, seen)(b)
        return { ...w, mentions: { ...w.mentions, list: async (ctx, q) => long(total, seen)(b).mentions.list(ctx, q) } }
      },
    })
    await pageReady('Social listening')
    await within(feed()).findAllByTestId('mention')
    total = 12
    await userEvent.click(within(pager()).getByRole('button', { name: 'Pagina 3' }))
    await waitFor(() => expect(pager()).toHaveTextContent('11-12 din 12'))
    expect(ids()).toEqual(['Postare Facebook, Autor 11', 'Postare Facebook, Autor 12'])
    expect(within(feed()).queryByText('Nicio mențiune pentru filtrele alese')).toBeNull()
  })

  it('clientul vede aceleași butoane și aceeași paginare, fără nume de instrumente', async () => {
    renderApp({ route: URINAL, role: 'client_viewer' })
    await pageReady('Social listening')
    await within(feed()).findAllByTestId('mention')
    expect(chipText()[0]).toBe('Toate10*')
    expect(feed()).not.toHaveTextContent(/Planable/i)
  })
})
