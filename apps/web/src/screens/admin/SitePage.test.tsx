import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createSupabaseSources } from '../../data/supabase/sourcesProvider'
import { fakeDataClient } from '../../test/fakeDataClient'
import { pageReady, renderApp, where } from '../../test/renderApp'

const site = (id: string, search = '') => `/admin/clients/${id}${search}`
const article = (name: RegExp | string) => screen.findByRole('article', { name })

/** Deschide cardul unei surse și îl întoarce. */
async function open(name: string) {
  const card = await article(name)
  await userEvent.click(within(card).getByRole('button', { name: /^(Conectează|Gestionează)$/ }))
  return card
}

describe('pagina site-ului: sursele, fiecare conectată pe site (fixtures de previzualizare)', () => {
  it('toate sursele site-ului, în ordine, cu starea fiecăreia; fără pagină Surse în meniu', async () => {
    renderApp({ route: site('brand-urinal') })
    await pageReady('Site și surse')
    const section = (await screen.findByRole('heading', { level: 2, name: 'Surse' })).closest('section')!
    const cards = within(section).getAllByRole('article')
    expect(cards.map((a) => a.getAttribute('aria-label'))).toEqual(['Google Analytics 4', 'Search Console', 'Microsoft Clarity', 'SE Ranking', 'SE Visible', 'Planable', 'Meta Ads', 'Google Ads', 'TikTok Ads', 'Airbyte (Paid Ads)', 'Import CSV'])
    expect(cards.map((a) => a.getAttribute('data-state')).slice(0, 6)).toEqual(['connected', 'stale', 'error', 'partial', 'connected', 'not_connected'])
    const admin = screen.getByRole('navigation', { name: 'Administrare' })
    expect(within(admin).queryByRole('link', { name: 'Surse' })).toBeNull()
  })

  it('cardul se deschide din adresă (?source=) și se închide', async () => {
    renderApp({ route: site('brand-urinal', '?source=clarity') })
    await pageReady('Site și surse')
    const card = await article('Microsoft Clarity')
    expect(await within(card).findByRole('article', { name: 'Conexiune Microsoft Clarity · urinal.example' })).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: 'Închide' }))
    expect(within(card).queryByRole('article')).toBeNull()
    expect(where()).toBe(site('brand-urinal'))
  })

  it('Clarity: tokenul propriu al site-ului, bugetul și testul', async () => {
    renderApp({ route: site('brand-urinal') })
    await pageReady('Site și surse')
    const card = await open('Microsoft Clarity')
    const conn = within(card).getByRole('article', { name: 'Conexiune Microsoft Clarity · urinal.example' })
    expect(within(conn).getByText('Token refuzat de furnizor')).toBeInTheDocument()
    expect(within(conn).getByText('Testarea consumă 1 din cele 10 apeluri zilnice. Azi: 3 folosite.')).toBeInTheDocument()
    await userEvent.click(within(conn).getByRole('button', { name: 'Testează conexiunea' }))
    expect(await within(conn).findByText('Conexiunea funcționează.')).toBeInTheDocument()
    expect(within(conn).getByText('Testarea consumă 1 din cele 10 apeluri zilnice. Azi: 4 folosite.')).toBeInTheDocument()
  })

  it('tokenul: câmp parolă, golit după salvare, niciodată afișat', async () => {
    renderApp({ route: site('brand-urinal') })
    await pageReady('Site și surse')
    const card = await open('Microsoft Clarity')
    const field = within(card).getByLabelText('Rotește tokenul')
    expect(field).toHaveAttribute('type', 'password')
    await userEvent.type(field, 'tok-super-secret')
    await userEvent.click(within(card).getByRole('button', { name: 'Salvează tokenul' }))
    expect(await within(card).findByText('Token salvat. Testează conexiunea pentru a confirma că funcționează.')).toBeInTheDocument()
    expect(field).toHaveValue('')
    expect(document.body.textContent).not.toContain('tok-super-secret')
  })

  it('bugetul consumat dezactivează testul și explică resetarea', async () => {
    renderApp({ route: site('brand-minimartieni') })
    await pageReady('Site și surse')
    const card = await open('Microsoft Clarity')
    expect(within(card).getByRole('button', { name: 'Testează conexiunea' })).toBeDisabled()
    expect(within(card).getByText(/Se resetează la 00:00 UTC \(03:00 ora României vara, 02:00 iarna\)/)).toBeInTheDocument()
  })

  it('GA4: pasul 1 cere cheia Google a clientului; după salvare, cheia apare refolosită, fără conținutul ei', async () => {
    renderApp({ route: site('brand-urinal') })
    await pageReady('Site și surse')
    const card = await open('Google Analytics 4')
    const step1 = within(card).getByRole('region', { name: 'Cheia Google (service account) a clientului' })
    expect(within(step1).getByText(/nu are încă această cheie/)).toBeInTheDocument()
    const keyCard = within(step1).getByRole('article', { name: 'Cheia Google a clientului' })
    await userEvent.upload(within(keyCard).getByLabelText('Încarcă cheia JSON'), new File(['{"web":{}}'], 'gresit.json', { type: 'application/json' }))
    expect(await within(keyCard).findByText(/OAuth client/)).toBeInTheDocument()
    const key = { type: 'service_account', project_id: 'analyzator-stada', client_email: 'analyzator@analyzator-stada.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----\nSECRET-KEY-BODY\n-----END PRIVATE KEY-----\n' }
    await userEvent.upload(within(keyCard).getByLabelText('Încarcă cheia JSON'), new File([JSON.stringify(key)], 'cheie.json', { type: 'application/json' }))
    await userEvent.click(await within(keyCard).findByRole('button', { name: 'Salvează cheia' }))
    expect(await within(step1).findByText(/Folosește cheia clientului STADA România/)).toBeInTheDocument()
    expect(within(step1).getByText(key.client_email)).toBeInTheDocument()
    expect(within(step1).getByText('Token salvat, netestat')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('SECRET-KEY-BODY')

    // Pasul 2: proprietatea site-ului, fără token propriu.
    const step2 = within(card).getByRole('region', { name: 'Contul Urinal în Google Analytics 4' })
    const conn = within(step2).getByRole('article', { name: /Conexiune Google Analytics 4/ })
    // Doar accesul contează: confirmat de ultima colectare cu date, fără test, buget sau „configurat de”.
    expect(within(conn).getByText('Acces confirmat')).toBeInTheDocument()
    expect(within(conn).getByText(/Confirmat de colectarea din .*: 28 de rânduri\./)).toBeInTheDocument()
    for (const gone of ['Ultima testare', 'Configurat de', 'Apeluri azi', 'Netestat', 'Cheia clientului']) expect(within(conn).queryByText(gone)).toBeNull()
    expect(within(conn).queryByText(/Testarea conexiunii nu este disponibilă|Nu are token propriu/)).toBeNull()
    expect(within(conn).queryByLabelText(/tokenul/)).toBeNull()
  })

  it('Search Console: proprietatea se adaugă direct în cardul sursei', async () => {
    renderApp({ route: site('brand-proenzi') })
    await pageReady('Site și surse')
    const card = await open('Search Console')
    const form = within(card).getByRole('form', { name: 'Adaugă conexiunea Search Console' })
    expect(within(form).queryByLabelText('Sursă')).toBeNull()
    await userEvent.type(within(form).getByLabelText('Proprietatea Search Console'), 'sc-domain:proenzi.example')
    await userEvent.click(within(form).getByRole('button', { name: 'Adaugă conexiunea' }))
    const conn = await within(card).findByRole('article', { name: /Conexiune Search Console/ })
    expect(within(conn).getByText('sc-domain:proenzi.example')).toBeInTheDocument()
  })

  it('Planable: tokenul salvat pe un site e refolosit automat pe celelalte site-uri ale clientului; „Schimbă cheia” îl rotește', async () => {
    renderApp({ route: site('brand-urinal') })
    await pageReady('Site și surse')
    let card = await open('Planable')
    const account = within(card).getByRole('article', { name: 'Contul Planable al clientului' })
    await userEvent.type(within(account).getByLabelText('Numele companiei în Planable'), 'STADA România')
    await userEvent.type(within(account).getByLabelText('Token API'), 'pln_secret123')
    await userEvent.click(within(account).getByRole('button', { name: 'Salvează' }))
    expect(await within(card).findByText(/Folosește cheia clientului STADA România/)).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('pln_secret123')

    // Pasul 2: workspace-ul se alege din lista văzută de token, cu cel al site-ului propus.
    const form = within(card).getByRole('form', { name: 'Adaugă conexiunea Planable' })
    const select = await within(form).findByLabelText('Workspace-ul Planable')
    expect(select).toHaveValue('ws-brand-urinal')
    expect(within(form).getByText(/Propus după numele sau domeniul site-ului/)).toBeInTheDocument()
    expect(within(form).getByLabelText('Nume afișat (opțional)')).toHaveValue('Urinal')
    await userEvent.click(within(form).getByRole('button', { name: 'Adaugă conexiunea' }))
    const conn = await within(card).findByRole('article', { name: 'Conexiune Planable · Urinal' })
    expect(within(conn).getByText('ws-brand-urinal')).toBeInTheDocument()
    expect(within(conn).getByText('Neverificat')).toBeInTheDocument()
    expect(within(conn).getByText(/se confirmă la prima colectare/)).toBeInTheDocument()

    // Alt site al aceluiași client: tokenul nu se mai cere.
    await userEvent.click(screen.getByRole('link', { name: 'Înapoi la clienți și site-uri' }))
    await pageReady('Clienți și site-uri')
    await userEvent.click(await screen.findByRole('button', { name: 'Editează Proenzi și sursele lui' }))
    await pageReady('Site și surse')
    card = await open('Planable')
    expect(within(card).getByText(/Folosește cheia clientului STADA România/)).toBeInTheDocument()
    expect(within(card).queryByLabelText('Token API')).toBeNull()
    expect(await within(card).findByLabelText('Workspace-ul Planable')).toHaveValue('ws-brand-proenzi')

    // „Schimbă cheia” rotește tokenul clientului, fără să-l afișeze.
    await userEvent.click(within(card).getByRole('button', { name: 'Schimbă cheia' }))
    await userEvent.type(within(card).getByLabelText('Rotește tokenul'), 'pln_rotit456')
    await userEvent.click(within(card).getByRole('button', { name: 'Salvează' }))
    expect(await within(card).findByText('Token salvat. Testează conexiunea pentru a confirma că funcționează.')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('pln_rotit456')
  })

  it('selectorul: altă alegere din listă sau introducere manuală', async () => {
    renderApp({ route: site('brand-proenzi') })
    await pageReady('Site și surse')
    const card = await open('Meta Ads')
    const account = within(card).getByRole('article', { name: 'Contul Meta Ads al clientului' })
    await userEvent.type(within(account).getByLabelText('Business Manager'), 'BM AdSymphony')
    await userEvent.type(within(account).getByLabelText('Token API'), 'EAAG-secret')
    await userEvent.click(within(account).getByRole('button', { name: 'Salvează' }))
    const select = await within(card).findByRole('combobox', { name: 'Contul de ads Meta' })
    expect(select).toHaveValue('act_1002')
    await userEvent.selectOptions(select, 'act_1001')
    expect(within(card).getByLabelText('Nume afișat (opțional)')).toHaveValue('Minimartieni RO')
    const form = within(card).getByRole('form', { name: 'Adaugă conexiunea Meta Ads' })
    await userEvent.click(within(form).getByRole('button', { name: 'Nu e în listă? Introdu manual' }))
    const manual = within(form).getByLabelText('Contul de ads Meta')
    expect(manual.tagName).toBe('INPUT')
    await userEvent.type(manual, 'act_999')
    await userEvent.click(within(form).getByRole('button', { name: 'Adaugă conexiunea' }))
    expect(await within(card).findByText('act_999')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('EAAG-secret')
  })

  it('GA4: Admin API neactivat → motivul vizibil, câmpul manual doar la cerere', async () => {
    renderApp({
      route: site('brand-proenzi'),
      wrap: (b) => ({
        ...b,
        sources: {
          ...b.sources,
          tenantConnections: async (t) => {
            const r = await b.sources.tenantConnections(t)
            return r.kind === 'ready' ? { kind: 'ready' as const, data: [...r.data, { id: 'gkey', tenant_id: t, provider: 'google_service_account' as const, external_account_id: 'sa@p.iam.gserviceaccount.com', display_name: null, credential_status: 'valid' as const, credential_updated_at: null }] } : r
          },
          listAccounts: async () => ({ kind: 'ready' as const, data: { outcome: 'api_disabled' as const, credential_status: 'valid' as const, accounts: [], truncated: false, message: 'Google Analytics Admin API nu e activat în proiectul Google Cloud al cheii.' } }),
        },
      }),
    })
    await pageReady('Site și surse')
    const card = await open('Google Analytics 4')
    const form = await within(card).findByRole('form', { name: 'Adaugă conexiunea Google Analytics 4' })
    expect(await within(form).findByRole('alert')).toHaveTextContent('Google Analytics Admin API nu e activat')
    expect(within(form).queryByLabelText('Property ID GA4')).toBeNull()
    await userEvent.click(within(form).getByRole('button', { name: 'Nu e în listă? Introdu manual' }))
    expect(within(form).getByLabelText('Property ID GA4')).toBeInTheDocument()
  })

  it('SE Ranking și SE Visible (decizia CF): o singură cheie a clientului, apoi proiectul site-ului din fiecare; SEOmonitor nu mai apare', async () => {
    renderApp({ route: site('brand-proenzi') })
    await pageReady('Site și surse')
    const ranking = await open('SE Ranking')
    expect(screen.queryByRole('article', { name: 'SEOmonitor' })).toBeNull()
    expect(within(ranking).getByRole('heading', { name: 'Cheia API SE Ranking a clientului (aceeași pentru SE Visible)' })).toBeInTheDocument()
    expect(within(ranking).getByText(/Istoricul adunat din sursa veche rămâne în pagini/)).toBeInTheDocument()

    // Pasul 1: cheia, în câmp parolă, golit după salvare.
    const account = within(ranking).getByRole('article', { name: 'Contul SE Ranking al clientului' })
    await userEvent.type(within(account).getByLabelText('Numele contului SE Ranking'), 'AdSymphony')
    const key = within(account).getByLabelText('Cheia API')
    expect(key).toHaveAttribute('type', 'password')
    await userEvent.type(key, 'cheie-sr-secreta')
    await userEvent.click(within(account).getByRole('button', { name: 'Salvează' }))

    // Pasul 2: proiectul de poziții, propus după domeniul site-ului.
    const project = await within(ranking).findByRole('combobox', { name: 'Proiectul SE Ranking' })
    expect((project as HTMLSelectElement).value).toMatch(/^\d+$/)
    expect(within(ranking).getByText(/Propus după numele sau domeniul site-ului/)).toBeInTheDocument()
    const rankingId = (project as HTMLSelectElement).value
    await userEvent.click(within(within(ranking).getByRole('form', { name: 'Adaugă conexiunea SE Ranking' })).getByRole('button', { name: 'Adaugă conexiunea' }))
    expect(await within(ranking).findByText(rankingId)).toBeInTheDocument()
    expect(within(ranking).getByText('Accesul se confirmă la prima colectare, după ce cheia clientului e salvată.')).toBeInTheDocument()
    await userEvent.click(within(ranking).getByRole('button', { name: 'Închide' }))

    // SE Visible refolosește cheia: nu o mai cere, doar proiectul (UUID).
    const visible = await open('SE Visible')
    expect(await within(visible).findByText(/Folosește cheia clientului/)).toBeInTheDocument()
    expect(within(visible).queryByLabelText('Cheia API')).toBeNull()
    expect(within(visible).getByText(/Competitorii apar în pagini dacă domeniul lor din SE Visible e același/)).toBeInTheDocument()
    const aiProject = await within(visible).findByRole('combobox', { name: 'Proiectul SE Visible' })
    expect((aiProject as HTMLSelectElement).value).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    await userEvent.click(within(within(visible).getByRole('form', { name: 'Adaugă conexiunea SE Visible' })).getByRole('button', { name: 'Adaugă conexiunea' }))
    expect(await within(visible).findByRole('article', { name: /^Conexiune SE Visible/ })).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('cheie-sr-secreta')
  })

  it('SE Ranking și SE Visible: proiectul introdus manual trebuie să aibă forma cerută de colector (cifre, respectiv UUID)', async () => {
    renderApp({ route: site('brand-proenzi') })
    await pageReady('Site și surse')
    const cases = [
      ['SE Ranking', 'Proiectul SE Ranking', 'proiect-12', '1201'],
      ['SE Visible', 'Proiectul SE Visible', '1201', '550E8400-E29B-41D4-A716-446655440000'],
    ] as const
    for (const [name, label, bad, good] of cases) {
      const card = await open(name)
      // Fără cheie, contul se poate adăuga, cu avertismentul că nu pornește colectarea.
      expect(within(card).getByText(/Fără cheia clientului de la pasul 1/)).toBeInTheDocument()
      const form = within(card).getByRole('form', { name: `Adaugă conexiunea ${name}` })
      const input = within(form).getByLabelText(label)
      const add = within(form).getByRole('button', { name: 'Adaugă conexiunea' })
      await userEvent.type(input, bad)
      expect(add).toBeDisabled()
      await userEvent.clear(input)
      await userEvent.type(input, good)
      expect(add).toBeEnabled()
      await userEvent.click(add)
      // UUID-ul se păstrează în litere mici, cum îl compară colectorul.
      expect(await within(card).findByText(good.toLowerCase())).toBeInTheDocument()
      await userEvent.click(within(card).getByRole('button', { name: 'Închide' }))
    }
  })

  it('Meta Ads: fără token, contul de ads se poate adăuga, cu avertismentul că nu pornește colectarea', async () => {
    renderApp({ route: site('brand-proenzi') })
    await pageReady('Site și surse')
    const card = await open('Meta Ads')
    expect(within(card).getByText(/Fără cheia clientului de la pasul 1/)).toBeInTheDocument()
    const form = within(card).getByRole('form', { name: 'Adaugă conexiunea Meta Ads' })
    expect(within(form).getByLabelText('Contul de ads Meta')).toHaveAttribute('placeholder', 'Contul de ads: act_1234567890')
  })

  it('Airbyte: connection string în câmp parolă, golit după salvare; inspecția arată tabelele și conturile; mai multe conturi pe site', async () => {
    renderApp({ route: site('brand-urinal') })
    await pageReady('Site și surse')
    const card = await open('Airbyte (Paid Ads)')
    expect(within(card).getByRole('heading', { name: 'Destinația Postgres Airbyte a clientului' })).toBeInTheDocument()
    const key = within(card).getByRole('article', { name: 'Destinația Airbyte a clientului' })
    await userEvent.type(within(key).getByLabelText('Numele destinației'), 'Airbyte AdSymphony')
    const dsn = within(key).getByLabelText('Connection string')
    expect(dsn).toHaveAttribute('type', 'password')
    await userEvent.type(dsn, 'nu-e-dsn')
    expect(within(key).getByRole('button', { name: 'Salvează' })).toBeDisabled()
    await userEvent.clear(dsn)
    await userEvent.type(dsn, 'postgresql://ro:parola-secreta@airbyte-db.exemplu.ro:5432/airbyte?sslmode=require')
    await userEvent.click(within(key).getByRole('button', { name: 'Salvează' }))
    expect(await within(card).findByText(/Folosește cheia clientului/)).toBeInTheDocument()
    expect(within(card).getByText('Airbyte AdSymphony')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('parola-secreta')

    // Inspecția: tabelele detectate, metricile și conturile (previzualizare).
    await userEvent.click(within(card).getByRole('button', { name: 'Inspectează datele' }))
    const tables = await within(card).findByRole('region', { name: 'Tabele Meta Ads' })
    expect(within(tables).getByText('meta.ads_insights')).toBeInTheDocument()
    expect(within(tables).getByText(/actions, clicks, impressions, reach, spend/)).toBeInTheDocument()
    expect(within(card).getByRole('table', { name: 'Conturile găsite în Airbyte' })).toBeInTheDocument()

    // Pasul 2: contul propus după numele site-ului; după adăugare, formularul rămâne pentru alt cont.
    const form = within(card).getByRole('form', { name: 'Adaugă conexiunea Airbyte (Paid Ads)' })
    const select = await within(form).findByLabelText('Contul de ads din Airbyte')
    expect((select as HTMLSelectElement).value).toMatch(/^meta_ads:\d+$/)
    expect(within(form).getByLabelText('Nume afișat (opțional)')).toHaveValue('Urinal RO')
    await userEvent.click(within(form).getByRole('button', { name: 'Adaugă conexiunea' }))
    const conn = await within(card).findByRole('article', { name: 'Conexiune Airbyte (Paid Ads) · Urinal RO' })
    expect(within(conn).getByText('Neverificat')).toBeInTheDocument()
    expect(within(card).getByRole('form', { name: 'Adaugă conexiunea Airbyte (Paid Ads)' })).toBeInTheDocument()

    // Manual: doar formatul platformă:ID.
    const again = within(card).getByRole('form', { name: 'Adaugă conexiunea Airbyte (Paid Ads)' })
    await userEvent.click(await within(again).findByRole('button', { name: 'Nu e în listă? Introdu manual' }))
    const manual = within(again).getByLabelText('Contul din Airbyte')
    await userEvent.type(manual, '1234567890')
    expect(within(again).getByRole('button', { name: 'Adaugă conexiunea' })).toBeDisabled()
    await userEvent.clear(manual)
    await userEvent.type(manual, 'google_ads:1112223333')
    expect(within(again).getByRole('button', { name: 'Adaugă conexiunea' })).toBeEnabled()
  })

  it('Airbyte: conturile propuse pe toate site-urile clientului, legate deodată după confirmare', async () => {
    renderApp({ route: site('brand-urinal') })
    await pageReady('Site și surse')
    const card = await open('Airbyte (Paid Ads)')
    const key = within(card).getByRole('article', { name: 'Destinația Airbyte a clientului' })
    await userEvent.type(within(key).getByLabelText('Numele destinației'), 'Airbyte AdSymphony')
    await userEvent.type(within(key).getByLabelText('Connection string'), 'postgresql://ro:p@airbyte-db.exemplu.ro:5432/airbyte?sslmode=require')
    await userEvent.click(within(key).getByRole('button', { name: 'Salvează' }))
    await within(card).findByText(/Folosește cheia clientului/)

    const bulk = within(card).getByRole('region', { name: 'Maparea conturilor Airbyte pe site-uri' })
    await userEvent.click(within(bulk).getByRole('button', { name: 'Propune conturile pentru toate site-urile' }))
    const list = await within(bulk).findByRole('list', { name: 'Conturile nelegate' })
    const urinal = within(list).getByLabelText('Site-ul contului Urinal RO (Meta Ads)') as HTMLSelectElement
    expect(urinal.value).toBe('brand-urinal')
    const proposed = within(list).getAllByRole('combobox').filter((s) => (s as HTMLSelectElement).value !== '')
    expect(proposed.length).toBeGreaterThan(1)

    // Un cont scos din propunere („—”) nu se leagă.
    const other = proposed.find((s) => s !== urinal)!
    await userEvent.selectOptions(other, '')
    await userEvent.click(within(bulk).getByRole('button', { name: new RegExp(`^Leagă (contul ales|cele ${proposed.length - 1} conturi alese)$`) }))
    expect(await within(list).findByText('Legat de Urinal')).toBeInTheDocument()
    expect(within(list).getAllByText(/^Legat de /)).toHaveLength(proposed.length - 1)
    expect(other).toBeInTheDocument()
    expect(await within(card).findByRole('article', { name: 'Conexiune Airbyte (Paid Ads) · Urinal RO' })).toBeInTheDocument()
  })

  it('OAuth Google Ads: MCC obligatoriu; în previzualizare conectarea e simulată', async () => {
    renderApp({ route: site('brand-urinal') })
    await pageReady('Site și surse')
    const card = await open('Google Ads')
    const button = within(card).getByRole('button', { name: 'Conectează cu Google' })
    expect(button).toBeDisabled()
    await userEvent.type(within(card).getByLabelText('ID-ul contului de manager (MCC)'), '123-456-7890')
    await userEvent.click(button)
    expect(await within(card).findByText(/Folosește cheia clientului STADA România/)).toBeInTheDocument()
    const tiktok = await open('TikTok Ads')
    expect(within(tiktok).queryByLabelText(/MCC/)).toBeNull()
  })

  it('întoarcerea OAuth: mesajul în română; cardul sursei rămâne deschis, fără parametrii OAuth', async () => {
    renderApp({ route: site('brand-urinal', '?oauth=google_ads&result=error&reason=state_invalid') })
    await pageReady('Site și surse')
    expect(await screen.findByRole('alert')).toHaveTextContent('Google Ads nu a fost conectat. Link de conectare expirat sau deja folosit.')
    await waitFor(() => expect(where()).toBe(site('brand-urinal', '?source=google_ads')))
    expect(within(await article('Google Ads')).getByRole('button', { name: 'Închide' })).toBeInTheDocument()
  })

  it('istoricul sincronizărilor are rânduri cu status', async () => {
    renderApp({ route: site('brand-urinal') })
    await pageReady('Site și surse')
    const s = (await screen.findByRole('heading', { level: 2, name: 'Istoricul sincronizărilor' })).closest('section')!
    expect(within(await within(s).findByRole('table')).getAllByRole('row').length).toBeGreaterThan(1)
  })

  it('un site necunoscut: mesaj, fără surse', async () => {
    renderApp({ route: site('nu-exista') })
    await pageReady('Site și surse')
    expect(await screen.findByRole('heading', { name: 'Site negăsit' })).toBeInTheDocument()
  })
})

describe('pagina site-ului cu providerul real (client fals)', () => {
  const row = { id: 'c-9', brand_id: 'brand-urinal', provider: 'clarity', external_account_id: 'proj-9', display_name: 'Urinal', credential_status: 'unverified', last_validated_at: null, last_validation_error: null, credential_updated_by: '6f1b2c3d-1111-4222-8333-444455556666', credential_updated_at: '2026-10-07T08:00:00Z', status: 'active' }

  it('tokenul pleacă doar spre funcția server și nu se afișează', async () => {
    const fake = fakeDataClient({
      tables: { source_connections: [row], provider_api_calls: [{ source_connection_id: 'c-9', brand_id: 'brand-urinal', calls: 2, call_date_utc: new Date().toISOString().slice(0, 10) }], sync_runs: [], import_batches: [] },
      invoke: () => ({ data: { connection_id: 'c-9', credential_status: 'unverified' } }),
    })
    renderApp({ route: site('brand-urinal', '?source=clarity'), wrap: (b) => ({ ...b, sources: createSupabaseSources(fake.client) }) })
    await pageReady('Site și surse')
    const card = await article('Conexiune Microsoft Clarity · Urinal')
    expect(within(card).getByText(/Azi: 2 folosite/)).toBeInTheDocument()
    expect(within(card).getByText('utilizator 6f1b2c3d')).toBeInTheDocument()
    await userEvent.type(within(card).getByLabelText('Rotește tokenul'), 'abc-secret-123')
    await userEvent.click(within(card).getByRole('button', { name: 'Salvează tokenul' }))
    await within(card).findByText(/Token salvat\. Testează/)
    expect(fake.invocations).toEqual([{ name: 'source-credentials', body: { action: 'set_token', connection_id: 'c-9', token: 'abc-secret-123' } }])
    expect(document.body.textContent).not.toContain('abc-secret-123')
  })

  it('eroarea funcției server se vede, iar câmpul se golește oricum', async () => {
    const fake = fakeDataClient({
      tables: { source_connections: [row], provider_api_calls: [], sync_runs: [], import_batches: [] },
      invoke: () => ({ error: { message: 'x', context: { json: async () => ({ error: 'Token gol sau prea lung.' }) } } }),
    })
    renderApp({ route: site('brand-urinal', '?source=clarity'), wrap: (b) => ({ ...b, sources: createSupabaseSources(fake.client) }) })
    await pageReady('Site și surse')
    const card = await article(/Conexiune Microsoft Clarity/)
    const field = within(card).getByLabelText('Rotește tokenul')
    await userEvent.type(field, 'x')
    await userEvent.click(within(card).getByRole('button', { name: 'Salvează tokenul' }))
    expect(await within(card).findByRole('alert')).toHaveTextContent('Token gol sau prea lung.')
    expect(field).toHaveValue('')
  })
})
