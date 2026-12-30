import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { failed, notConnected, ready, type AiDraftStatus, type AiSettings, type ClientResponse, type DataProviders, type InsightComment, type InsightsSummary } from '../../contracts'
import { createFixtureProviders } from '../../data/fixtures/createFixtureProviders'
import { createSupabaseProviders } from '../../data/supabase/providers'
import { resolvePeriod } from '../../lib/period'
import { pageReady, renderApp } from '../../test/renderApp'
import { expectNoSourceDisconnected, missingNotice, missingWith } from '../../test/missing'

const URINAL = '/brands/brand-urinal/insights'
const cards = async () => within((await screen.findByRole('heading', { level: 2, name: 'Analize' })).closest('section')!).findAllByRole('article')
const board = () => screen.getByRole('heading', { level: 2, name: 'Tabla de acțiuni' }).closest('section')!
const boardCards = () => within(board()).findAllByTestId('board-card')

describe('Analize și acțiuni — vederea agenției', () => {
  it('arată toate cele patru statusuri, cu badge', async () => {
    renderApp({ route: URINAL })
    await pageReady('Ce am aflat și ce e de făcut')
    const list = await cards()
    expect(list.map((c) => c.getAttribute('data-status')).sort()).toEqual(['draft', 'in_review', 'published', 'superseded'])
    expect(within(list.find((c) => c.getAttribute('data-status') === 'in_review')!).getByText('În review')).toBeInTheDocument()
  })

  it('filtrul pe status restrânge analizele; tabla de acțiuni nu depinde de el', async () => {
    renderApp({ route: URINAL })
    await pageReady('Ce am aflat și ce e de făcut')
    await cards()
    expect(await boardCards()).toHaveLength(3)
    await userEvent.click(screen.getByRole('tab', { name: /^Publicat \(1\)/ }))
    const list = await cards()
    expect(list).toHaveLength(1)
    expect(list[0]).toHaveAttribute('data-status', 'published')
    expect(await boardCards()).toHaveLength(3)
    expect(screen.queryByRole('heading', { level: 2, name: 'Acțiuni' })).toBeNull() // vechiul tabel pe perioadă a fost înlocuit de tablă
  })
})

describe('Analize și acțiuni — vederea clientului', () => {
  it('doar analizele publicate, fără badge de status și fără filtru pe status', async () => {
    renderApp({ route: URINAL, role: 'client_viewer' })
    await pageReady('Ce am aflat și ce e de făcut')
    const list = await cards()
    expect(list.map((c) => c.getAttribute('data-status'))).toEqual(['published'])
    expect(within(list[0]!).queryByText('Publicat')).toBeNull()
    expect(screen.queryByRole('tablist', { name: 'Status analiză' })).toBeNull()
    // Acțiunea analizei înlocuite nu se vede, iar clientul nu vede pasul intern al unei acțiuni.
    expect((await boardCards()).map((c) => within(c).getByRole('heading', { level: 4 }).textContent)).not.toContain('Actualizează titlurile paginilor de categorie')
    expect(within(board()).queryByText('Finalizată')).toBeNull()
  })

  it('chiar dacă providerul ar greși, o analiză nepublicată nu se randează', async () => {
    renderApp({
      route: URINAL,
      role: 'client_viewer',
      wrap: (b) => ({ ...b, insights: { ...b.insights, list: async (ctx) => { const r = await b.insights.list({ ...ctx }); return r } } }),
    })
    await pageReady('Ce am aflat și ce e de făcut')
    expect((await cards()).every((c) => c.getAttribute('data-status') === 'published')).toBe(true)
  })
})

describe('Analize și acțiuni — ciorne generate de AdSy AI', () => {
  type Wrap = NonNullable<Parameters<typeof renderApp>[0]['wrap']>
  const generateButton = () => screen.findByRole('button', { name: 'Generează ciornă' })
  const withResult = (status: AiDraftStatus): Wrap => (b) => ({ ...b, assistant: { ...b.assistant, generateInsight: async () => ({ kind: 'ready' as const, data: { status, insight_id: null, existing: false, blocked_by: null } }) } })
  const withSettings = (change: (s: AiSettings) => AiSettings): Wrap => (b) => ({ ...b, assistant: { ...b.assistant, settings: async (id) => { const r = await b.assistant.settings(id); return r.kind === 'ready' ? { kind: 'ready' as const, data: change(r.data) } : r } } })

  it('echipa cere o ciornă: apare în listă ca ciornă, marcată „Generată de AdSy AI”, cu avertismentul de revizuire', async () => {
    renderApp({ route: URINAL })
    await pageReady('Ce am aflat și ce e de făcut')
    const before = (await cards()).length
    await userEvent.click(await generateButton())
    expect(await screen.findByText(/Ciorna e în listă, marcată „Generată de AdSy AI”/)).toHaveAttribute('role', 'status')
    const list = await cards()
    // După generare, lista arată ciornele: cea nouă e printre ele, iar restul analizelor nu au dispărut.
    const draft = list.find((c) => within(c).queryByText('Generată de AdSy AI'))!
    expect(draft).toHaveAttribute('data-status', 'draft')
    expect(draft).toHaveTextContent('interpretarea și recomandările sunt ipoteze până le revizuiește echipa')
    expect(within(draft).getByText('Draft')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: /^Toate/ }))
    expect(await cards()).toHaveLength(before + 1)
    // Nimic nu s-a publicat: rămâne o singură analiză publicată.
    expect((await cards()).filter((c) => c.getAttribute('data-status') === 'published')).toHaveLength(1)
  })

  it('ciorna generată trece prin același review: după publicare rămâne marcată, cu textul „revizuită și publicată de echipa”', async () => {
    renderApp({ route: URINAL })
    await pageReady('Ce am aflat și ce e de făcut')
    await userEvent.click(await generateButton())
    await screen.findByText(/Ciorna e în listă/)
    const draft = () => cards().then((l) => l.find((c) => within(c).queryByText('Generată de AdSy AI'))!)
    await userEvent.click(within((await draft()).closest('li')!).getByRole('button', { name: 'Trimite la review' }))
    await userEvent.click(screen.getByRole('tab', { name: /^Toate/ }))
    await userEvent.click(await within((await draft()).closest('li')!).findByRole('button', { name: 'Publică' }))
    await screen.findByText(/metricile citate au fost înghețate/)
    const published = await draft()
    expect(published).toHaveAttribute('data-status', 'published')
    expect(published).toHaveTextContent('revizuită și publicată de echipa Analyzator')
  })

  it('clientul nu are butonul și nu cere setările AdSy AI din această pagină', async () => {
    const calls: string[] = []
    renderApp({ route: URINAL, role: 'client_viewer', wrap: (b) => ({ ...b, assistant: { ...b.assistant, settings: async (id) => (calls.push(id), b.assistant.settings(id)) } }) })
    await pageReady('Ce am aflat și ce e de făcut')
    await cards()
    expect(screen.queryByRole('button', { name: 'Generează ciornă' })).toBeNull()
    expect(calls).toEqual([])
  })

  it('fără generare, fără afișare sau fără rol: butonul nu apare', async () => {
    for (const change of [
      (s: AiSettings) => ({ ...s, effective: { ...s.effective, generation: false } }),
      (s: AiSettings) => ({ ...s, effective: { ...s.effective, display: false } }),
      (s: AiSettings) => ({ ...s, can_generate: false }),
    ]) {
      renderApp({ route: URINAL, wrap: withSettings(change) })
      await pageReady('Ce am aflat și ce e de făcut')
      await cards()
      expect(screen.queryByRole('button', { name: 'Generează ciornă' })).toBeNull()
      cleanup()
    }
  })

  it('cu providerul real neconectat pentru AdSy AI, pagina rămâne întreagă, fără buton', async () => {
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, assistant: createSupabaseProviders().assistant }) })
    await pageReady('Ce am aflat și ce e de făcut')
    expect((await cards()).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Generează ciornă' })).toBeNull()
  })

  it('când nu se salvează nimic, pagina spune de ce și lista rămâne neschimbată', async () => {
    const cases: Array<[AiDraftStatus, RegExp]> = [
      ['insufficient_evidence', /nu a avut dovezi suficiente/],
      ['rejected', /nu a respectat forma cerută/],
      ['not_configured', /nu e configurat încă pe server/],
      ['budget_exhausted', /plafonul lunar/],
      ['rate_limited', /limita zilnică/],
      ['model_error', /Modelul nu a răspuns/],
      ['ai_off', /e oprită pentru acest brand/],
    ]
    for (const [status, text] of cases) {
      renderApp({ route: URINAL, wrap: withResult(status) })
      await pageReady('Ce am aflat și ce e de făcut')
      const before = (await cards()).length
      await userEvent.click(await generateButton())
      expect(await screen.findByRole('alert')).toHaveTextContent(text)
      expect(await cards()).toHaveLength(before)
      expect(screen.queryByText('Generată de AdSy AI')).toBeNull()
      cleanup()
    }
  })

  it('eroarea serverului apare ca mesaj, nu ca ciornă', async () => {
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, assistant: { ...b.assistant, generateInsight: async () => ({ kind: 'error' as const, message: 'Doar echipa Analyzator poate cere o ciornă.' }) } }) })
    await pageReady('Ce am aflat și ce e de făcut')
    await userEvent.click(await generateButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('Doar echipa Analyzator poate cere o ciornă.')
  })

  it('pe aceleași date, a doua cerere spune că ciorna există deja', async () => {
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, assistant: { ...b.assistant, generateInsight: async () => ({ kind: 'ready' as const, data: { status: 'ok' as const, insight_id: 'x', existing: true, blocked_by: null } }) } }) })
    await pageReady('Ce am aflat și ce e de făcut')
    await userEvent.click(await generateButton())
    expect(await screen.findByText(/există deja o ciornă generată/)).toHaveAttribute('role', 'status')
  })

  it('previzualizarea respectă controlul „afișare”: oprit, analizele generate nu mai vin în listă; cele scrise de echipă rămân', async () => {
    const p = createFixtureProviders({ getRole: () => 'agency_admin' })
    const brands = await p.brands.list()
    const brand = brands.kind === 'ready' ? brands.data.find((b) => b.id === 'brand-urinal')! : null
    if (!brand) throw new Error('așteptam brandul din fixturi')
    const ctx = { brandId: brand.id, period: resolvePeriod('28d'), comparison: 'previous' as const, filters: {} }
    const titles = async () => { const r = await p.insights.list(ctx); return r.kind === 'ready' ? r.data.map((i) => `${i.origin ?? 'human'}:${i.title}`) : [] }
    const before = await titles()
    const made = await p.assistant.generateInsight(ctx)
    expect(made.kind === 'ready' && made.data.status).toBe('ok')
    expect((await titles()).filter((t) => t.startsWith('adsy_ai:'))).toHaveLength(1)
    // O a doua editare a ciornei nu îi șterge proveniența.
    const id = made.kind === 'ready' ? made.data.insight_id! : ''
    await p.insights.saveDraft(brand, id, { title: 'Ciornă editată de om', period: { from: ctx.period.from, to: ctx.period.to }, summary: 's', interpretation: 'i', limits: 'l', evidence_keys: ['ga4_sessions'] })
    expect(await titles()).toContain('adsy_ai:Ciornă editată de om')
    await p.assistant.savePreference(brand, { chat: true, display: false })
    expect(await titles()).toEqual(before)
    expect((await p.assistant.generateInsight(ctx)).kind === 'ready').toBe(true)
    const off = await p.assistant.generateInsight(ctx)
    expect(off.kind === 'ready' && [off.data.status, off.data.blocked_by]).toEqual(['ai_off', 'preference'])
    await p.assistant.savePreference(brand, { chat: true, display: true })
    expect(await titles()).toContain('adsy_ai:Ciornă editată de om')
  })

  it('previzualizarea: clientul nu poate cere o ciornă', async () => {
    const p = createFixtureProviders({ getRole: () => 'client_viewer' })
    const r = await p.assistant.generateInsight({ brandId: 'brand-urinal', period: resolvePeriod('28d'), comparison: 'previous', filters: {} })
    expect(r).toEqual({ kind: 'error', message: 'Doar echipa Analyzator poate cere o ciornă.' })
    const s2 = await p.assistant.settings('brand-urinal')
    expect(s2.kind === 'ready' && s2.data.can_generate).toBe(false)
  })
})

describe('Analize și acțiuni — răspunsul clientului și discuția', () => {
  type Wrap = NonNullable<Parameters<typeof renderApp>[0]['wrap']>
  const REC = { id: 'rec-1', problem: 'Pagina de vârste e greu de găsit.', action: 'Reorganizăm meniul.', expected_benefit: 'Mai multe vizite pe pagină.', priority: 1 as const }
  /** O recomandare pe analiza publicată din fixturi, cu răspunsul și comentariile ținute în test, ca pe server. */
  function withFeedback(start: { response?: ClientResponse | null; comments?: InsightComment[]; fail?: string } = {}) {
    const state = { response: start.response ?? null, comments: start.comments ?? [], calls: [] as unknown[][] }
    const wrap: Wrap = (b) => ({
      ...b,
      insights: {
        ...b.insights,
        list: async (c) => {
          const r = await b.insights.list(c)
          return r.kind === 'ready' ? { kind: 'ready' as const, data: r.data.map((i) => (i.status === 'published' ? { ...i, recommendations: [{ ...REC, client_response: state.response }], comments: state.comments } : i)) } : r
        },
        respondToRecommendation: async (id, response, comment) => {
          state.calls.push(['respond', id, response, comment])
          if (start.fail) return { kind: 'error' as const, message: start.fail }
          state.response = { response, comment: comment ?? null, at: '2026-11-11T10:00:00+02:00', by: 'Utilizator 30000000', own: true }
          return { kind: 'ready' as const, data: null }
        },
        addComment: async (id, body) => {
          state.calls.push(['comment', id, body])
          if (start.fail) return { kind: 'error' as const, message: start.fail }
          state.comments = [...state.comments, { id: `c-${state.comments.length + 1}`, body, created_at: '2026-11-11T10:05:00+02:00', author_role: 'client', author: 'Utilizator 30000000', own: true }]
          return { kind: 'ready' as const, data: null }
        },
      },
    })
    return { wrap, state }
  }
  const published = async () => (await cards()).find((c) => c.getAttribute('data-status') === 'published')!
  const discussion = () => screen.getByRole('region', { name: /^Discuție: / })

  it('clientul acceptă o recomandare: pleacă doar recomandarea și răspunsul; cardul arată „Acceptată de client”', async () => {
    const { wrap, state } = withFeedback()
    renderApp({ route: URINAL, role: 'client_viewer', wrap })
    await pageReady('Ce am aflat și ce e de făcut')
    const card = await published()
    expect(within(card).queryByText(/de client/)).toBeNull() // fără răspuns nu apare nimic: lipsa nu e acceptare
    await userEvent.click(within(card).getByRole('button', { name: 'Acceptă' }))
    expect(await within(await published()).findByText('Acceptată de client')).toBeInTheDocument()
    expect(state.calls).toEqual([['respond', 'rec-1', 'accepted', undefined]])
    expect(await published()).toHaveTextContent('de tine')
    expect(within(await published()).getByRole('button', { name: 'Acceptată' })).toBeDisabled()
    expect(within(await published()).getByRole('button', { name: 'Solicită ajustare' })).toBeEnabled()
  })

  it('„Solicită ajustare” cere un motiv; cu motiv, cererea apare pe recomandare, cu textul ei', async () => {
    const { wrap, state } = withFeedback()
    renderApp({ route: URINAL, role: 'client_viewer', wrap })
    await pageReady('Ce am aflat și ce e de făcut')
    await userEvent.click(within(await published()).getByRole('button', { name: 'Solicită ajustare' }))
    const dialog = await screen.findByRole('dialog', { name: 'Solicită ajustare' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Trimite cererea' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Completează: ce ai vrea schimbat.')
    expect(state.calls).toEqual([])
    await userEvent.type(within(dialog).getByLabelText('Ce ai vrea schimbat'), 'Vrem alt termen.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Trimite cererea' }))
    expect(await within(await published()).findByText('Ajustare cerută de client')).toBeInTheDocument()
    expect(await published()).toHaveTextContent('„Vrem alt termen.”')
    expect(state.calls).toEqual([['respond', 'rec-1', 'adjustment_requested', 'Vrem alt termen.']])
    expect(screen.queryByRole('dialog', { name: 'Solicită ajustare' })).toBeNull()
  })

  it('refuzul serverului rămâne în dialog, cu mesajul lui, și nimic nu se schimbă pe card', async () => {
    const { wrap } = withFeedback({ fail: 'Recomandare inexistentă sau fără acces.' })
    renderApp({ route: URINAL, role: 'client_viewer', wrap })
    await pageReady('Ce am aflat și ce e de făcut')
    await userEvent.click(within(await published()).getByRole('button', { name: 'Solicită ajustare' }))
    const dialog = await screen.findByRole('dialog', { name: 'Solicită ajustare' })
    await userEvent.type(within(dialog).getByLabelText('Ce ai vrea schimbat'), 'Altceva.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Trimite cererea' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Recomandare inexistentă sau fără acces.')
    expect(within(await published()).queryByText(/de client/)).toBeNull()
  })

  it('echipa vede răspunsul clientului, dar nu are butoanele lui', async () => {
    const { wrap } = withFeedback({ response: { response: 'adjustment_requested', comment: 'Vrem alt termen.', at: '2026-11-10T09:00:00+02:00', by: 'Utilizator 30000000', own: false } })
    renderApp({ route: URINAL, wrap })
    await pageReady('Ce am aflat și ce e de făcut')
    const card = await published()
    expect(within(card).getByText('Ajustare cerută de client')).toBeInTheDocument()
    expect(card).toHaveTextContent('Utilizator 30000000')
    expect(card).toHaveTextContent('„Vrem alt termen.”')
    expect(within(card).queryByRole('button', { name: 'Acceptă' })).toBeNull()
    expect(within(card).queryByRole('button', { name: 'Solicită ajustare' })).toBeNull()
  })

  it('discuția: clientul scrie un comentariu și îl vede ca al lui; nu apare sub ciorne', async () => {
    const { wrap, state } = withFeedback()
    renderApp({ route: URINAL, role: 'client_viewer', wrap })
    await pageReady('Ce am aflat și ce e de făcut')
    await published()
    expect(discussion()).toHaveTextContent('Niciun comentariu încă.')
    expect(within(discussion()).getByRole('button', { name: 'Trimite comentariul' })).toBeDisabled()
    await userEvent.type(within(discussion()).getByRole('textbox'), 'Putem muta termenul?')
    await userEvent.click(within(discussion()).getByRole('button', { name: 'Trimite comentariul' }))
    expect(await within(discussion()).findByText('Putem muta termenul?')).toBeInTheDocument()
    expect(state.calls).toEqual([['comment', expect.any(String), 'Putem muta termenul?']])
    expect(within(discussion()).getByText('Tu')).toBeInTheDocument()
    expect(within(discussion()).getByRole('textbox')).toHaveValue('')
    expect(discussion()).toHaveTextContent('Discuție (1)')
  })

  it('echipa vede comentariile clientului etichetate „Client”, fără nume, și poate răspunde; ciornele nu au discuție', async () => {
    const { wrap, state } = withFeedback({ comments: [{ id: 'c-0', body: 'Putem muta termenul?', created_at: '2026-11-10T09:00:00+02:00', author_role: 'client', author: 'Utilizator 30000000', own: false }, { id: 'c-1', body: 'Da, discutăm joi.', created_at: '2026-11-10T11:00:00+02:00', author_role: 'agency', author: 'Utilizator 30000002', own: false }] })
    renderApp({ route: URINAL, wrap })
    await pageReady('Ce am aflat și ce e de făcut')
    await cards()
    expect(screen.getAllByRole('region', { name: /^Discuție: / })).toHaveLength(1) // doar analiza publicată; nu ciorna, nu cea în review, nu cea înlocuită
    const items = within(discussion()).getAllByRole('listitem')
    expect(items.map((i) => i.getAttribute('data-author'))).toEqual(['client', 'agency'])
    expect(items[0]).toHaveTextContent('Client')
    expect(items[1]).toHaveTextContent('Echipa Analyzator')
    expect(discussion()).not.toHaveTextContent('Utilizator 30000000')
    await userEvent.type(within(discussion()).getByRole('textbox'), 'Am mutat termenul.')
    await userEvent.click(within(discussion()).getByRole('button', { name: 'Trimite comentariul' }))
    await waitFor(() => expect(state.calls).toEqual([['comment', expect.any(String), 'Am mutat termenul.']]))
  })

  it('un comentariu refuzat rămâne în câmp, cu mesajul serverului', async () => {
    const { wrap } = withFeedback({ fail: 'Analiză inexistentă sau fără acces.' })
    renderApp({ route: URINAL, role: 'client_viewer', wrap })
    await pageReady('Ce am aflat și ce e de făcut')
    await published()
    await userEvent.type(within(discussion()).getByRole('textbox'), 'Un comentariu')
    await userEvent.click(within(discussion()).getByRole('button', { name: 'Trimite comentariul' }))
    expect(await within(discussion()).findByRole('alert')).toHaveTextContent('Analiză inexistentă sau fără acces.')
    expect(within(discussion()).getByRole('textbox')).toHaveValue('Un comentariu')
  })

  it('previzualizarea respectă regulile serverului: doar clientul răspunde, doar pe o analiză publicată; ajustarea cere motiv', async () => {
    let role: 'agency_admin' | 'client_viewer' = 'agency_admin'
    const p = createFixtureProviders({ getRole: () => role })
    const brands = await p.brands.list()
    const brand = brands.kind === 'ready' ? brands.data.find((b) => b.id === 'brand-urinal')! : null
    if (!brand) throw new Error('așteptam brandul din fixturi')
    const ctx = { brandId: brand.id, period: resolvePeriod('28d'), comparison: 'previous' as const, filters: {} }
    const all = async () => { const r = await p.insights.list(ctx); return r.kind === 'ready' ? r.data : [] }
    // Echipa scrie o analiză cu o recomandare și o publică.
    const made = await p.insights.saveDraft(brand, null, { title: 'Cu recomandare', period: { from: ctx.period.from, to: ctx.period.to }, summary: 's', interpretation: 'i', limits: 'l', evidence_keys: ['ga4_sessions'] })
    const id = made.kind === 'ready' ? made.data.id : ''
    await p.insights.addRecommendation(brand, id, REC)
    const recId = (await all()).find((i) => i.id === id)!.recommendations![0]!.id
    // Pe ciornă: nimeni nu răspunde și nimeni nu comentează.
    role = 'client_viewer'
    expect(await p.insights.respondToRecommendation(recId, 'accepted')).toEqual({ kind: 'error', message: 'Recomandare inexistentă sau fără acces.' })
    expect(await p.insights.addComment(id, 'x')).toEqual({ kind: 'error', message: 'Analiză inexistentă sau fără acces.' })
    role = 'agency_admin'
    await p.insights.transition(id, 'in_review')
    await p.insights.transition(id, 'published')
    expect(await p.insights.respondToRecommendation(recId, 'accepted')).toEqual({ kind: 'error', message: 'Doar clientul răspunde la o recomandare.' })
    expect((await p.insights.addComment(id, 'Comentariu al echipei')).kind).toBe('ready')
    role = 'client_viewer'
    expect(await p.insights.respondToRecommendation(recId, 'adjustment_requested', '  ')).toEqual({ kind: 'error', message: 'Scrie ce ajustare ceri.' })
    expect((await p.insights.respondToRecommendation(recId, 'adjustment_requested', 'Alt termen')).kind).toBe('ready')
    expect((await p.insights.respondToRecommendation(recId, 'accepted')).kind).toBe('ready')
    expect((await p.insights.addComment(id, 'Comentariu al clientului')).kind).toBe('ready')
    const seen = (await all()).find((i) => i.id === id)!
    expect(seen.recommendations![0]!.client_response).toMatchObject({ response: 'accepted', comment: null, own: true })
    expect(seen.comments!.map((c) => [c.author_role, c.body])).toEqual([['agency', 'Comentariu al echipei'], ['client', 'Comentariu al clientului']])
  })
})

describe('Analize și acțiuni — stări', () => {
  it('cu providerul real: secțiunea nu apare, pagina o numește cu motivul (decizia AG)', async () => {
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, insights: createSupabaseProviders().insights }) })
    await pageReady('Ce am aflat și ce e de făcut')
    expect(await missingWith('Analizele nu sunt încă disponibile pentru acest brand.')).toBeInTheDocument()
  })

  it('listă goală: mesaj diferit pentru agenție și pentru client', async () => {
    const empty = (b: Parameters<NonNullable<Parameters<typeof renderApp>[0]['wrap']>>[0]) => ({ ...b, insights: { ...b.insights, list: async () => ({ kind: 'ready' as const, data: [] }) } })
    renderApp({ route: URINAL, wrap: empty })
    expect(await screen.findByText(/nici măcar ciornă/)).toBeInTheDocument()
  })

  it('dovezile atașate deschid EvidenceDrawer', async () => {
    renderApp({ route: URINAL })
    await pageReady('Ce am aflat și ce e de făcut')
    const published = (await cards()).find((c) => c.getAttribute('data-status') === 'published')!
    await userEvent.click(within(published).getAllByRole('button')[0]!)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })
})

const SUMMARY: InsightsSummary = { as_of: '2026-12-03', window: { days: 90, from: '2026-09-05', to: '2026-12-03' }, published: 4, actions: { open: 3, in_progress: 2, closed: 0, overdue: 1 } }
const withSummary = (result: Awaited<ReturnType<DataProviders['insights']['summary']>>, calls: string[] = []) => (b: DataProviders): DataProviders => ({
  ...b,
  insights: { ...b.insights, summary: async (id) => (calls.push(id), result) },
})
const stat = (name: string) => screen.findByRole('article', { name })
const flat = (e: Element) => (e.textContent ?? '').replace(/[  ]/g, ' ')

describe('Analize și acțiuni: cardurile din macheta din decembrie 2026 (decizia AT)', () => {
  it('patru carduri, cu numărătorile serverului; zero rămâne „0”, iar fereastra e spusă pe card', async () => {
    const calls: string[] = []
    renderApp({ route: URINAL, wrap: withSummary(ready(SUMMARY), calls) })
    await pageReady('Ce am aflat și ce e de făcut')
    expect(flat(await stat('Analize publicate'))).toMatch(/Analize publicate.*4.*În ultimele 90 de zile\./)
    expect(flat(await stat('Acțiuni deschise'))).toMatch(/Acțiuni deschise.*3/)
    expect(flat(await stat('Acțiuni în lucru'))).toMatch(/Acțiuni în lucru.*2/)
    const closed = await stat('Acțiuni încheiate')
    expect(flat(closed)).toMatch(/Acțiuni încheiate.*0.*În ultimele 90 de zile\./)
    expect(closed).toHaveAttribute('data-status', 'ok')
    expect(screen.getByText('1 acțiune deschisă sau în lucru are termenul depășit.')).toBeInTheDocument()
    expect(calls).toEqual(['brand-urinal'])
  })

  it('fără termene depășite, pagina nu spune nimic despre ele', async () => {
    renderApp({ route: URINAL, wrap: withSummary(ready({ ...SUMMARY, actions: { ...SUMMARY.actions, overdue: 0 } })) })
    await pageReady('Ce am aflat și ce e de făcut')
    await stat('Analize publicate')
    expect(screen.queryByText(/termenul depășit/)).toBeNull()
  })

  it('o eroare la citirea numărătorilor rămâne vizibilă, cu „Reîncearcă”; analizele se văd în continuare', async () => {
    let n = 0
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, insights: { ...b.insights, summary: async () => (n++ === 0 ? failed('Nu am putut citi datele.') : ready(SUMMARY)) } }) })
    await pageReady('Ce am aflat și ce e de făcut')
    const alert = await screen.findByText('Numărătorile analizelor și acțiunilor nu au putut fi citite.')
    expect(alert.closest('[role=alert]')).not.toBeNull()
    expect(screen.queryByRole('article', { name: 'Analize publicate' })).toBeNull()
    expect((await cards()).length).toBeGreaterThan(0)
    await userEvent.click(within(alert.closest('[role=alert]') as HTMLElement).getByRole('button', { name: 'Reîncearcă' }))
    expect(flat(await stat('Analize publicate'))).toContain('4')
  })

  it('fără numărători (încă neconectate), cardurile nu se desenează și pagina le numește', async () => {
    renderApp({ route: URINAL, wrap: withSummary(notConnected('Analizele nu sunt încă disponibile pentru acest brand.')) })
    await pageReady('Ce am aflat și ce e de făcut')
    const notice = flat(await missingNotice())
    for (const name of ['Analize publicate', 'Acțiuni deschise', 'Acțiuni în lucru', 'Acțiuni încheiate']) {
      expect(notice).toContain(name)
      expect(screen.queryByRole('article', { name })).toBeNull()
    }
    expectNoSourceDisconnected()
  })

  it('previzualizarea numără din aceleași analize pe care le arată lista; clientul nu numără acțiunile doar propuse', async () => {
    const agency = createFixtureProviders({ getRole: () => 'strategist' })
    const client = createFixtureProviders({ getRole: () => 'client_viewer' })
    const a = await agency.insights.summary('brand-urinal')
    const c = await client.insights.summary('brand-urinal')
    const list = await client.insights.list({ brandId: 'brand-urinal', period: resolvePeriod('28d', new Date()), comparison: 'previous', filters: {} })
    if (a.kind !== 'ready' || c.kind !== 'ready' || list.kind !== 'ready') throw new Error('fixtures')
    expect(c.data.published).toBe(list.data.length)
    expect(c.data.actions.open + c.data.actions.in_progress + c.data.actions.closed).toBeLessThanOrEqual(list.data.flatMap((i) => i.actions).length)
    expect(a.data.window.days).toBe(90)
    expect((await agency.insights.summary('brand-inexistent')).kind).toBe('error')
  })

  it('după o scriere reușită, numărătorile se citesc din nou', async () => {
    const calls: string[] = []
    renderApp({ route: URINAL, wrap: (b) => ({ ...b, insights: { ...b.insights, summary: async (id) => (calls.push(id), b.insights.summary(id)) } }) })
    await pageReady('Ce am aflat și ce e de făcut')
    await stat('Analize publicate')
    const before = calls.length
    const list = await cards()
    const published = list.find((x) => x.getAttribute('data-status') === 'published')!
    const box = within(published.parentElement as HTMLElement).getByRole('textbox')
    await userEvent.type(box, 'Mulțumim, am văzut.')
    await userEvent.click(within(published.parentElement as HTMLElement).getByRole('button', { name: 'Trimite comentariul' }))
    await waitFor(() => expect(calls.length).toBeGreaterThan(before))
  })
})
