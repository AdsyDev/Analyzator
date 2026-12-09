import { cleanup, screen, waitFor } from '@testing-library/react'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { brandNavFor } from '../lib/navigation'
import { renderApp } from './renderApp'

/**
 * Decizia AJ-2 (etapa 2 din planul machetei): utilizatorul vede canale („Căutări Google”, „Trafic pe site”, „Mențiuni”…),
 * nu instrumentele cu care colectăm. Testul pică dacă numele unui instrument reapare într-un text afișat în paginile de brand.
 * Platformele măsurate (Google Ads, Meta Ads, ChatGPT, Instagram…) nu sunt instrumente de colectare și rămân.
 */
const TOOL = /SEOmonitor|Search Console|\bGSC\b|\bGA4\b|Google Analytics|\bClarity\b|Planable|Airbyte|Ads Transparency/i

const SRC = join(__dirname, '..')

/**
 * Fișierele care au voie să numească instrumentele: paginile de administrare (unde agenția le conectează), banda de
 * prospețime (doar pentru agenție) și dicționarele lor. Orice alt fișier nou intră în verificare fără să fie trecut aici.
 * `lib/setupGaps.ts` (decizia BV-10): textele listei „De configurat”, pe care serverul o refuză clientului; spun echipei
 * în ce instrument se face legătura.
 */
const ALLOWED = [
  /^screens\/admin\//,
  /^data\/supabase\/(admin|sourcesProvider|mapSources)/,
  /^data\/fixtures\/admin\.ts$/,
  /^lib\/(sources|runReason|setupGaps)\.ts$/,
  /^components\/ModuleFreshness\.tsx$/,
  /^contracts\//,
  /^test\//,
]

/** Texte din fișiere mixte care ajung doar în paginile de administrare. Fiecare excepție e un text exact. */
const ALLOWED_TEXTS = [
  'Inspecția Airbyte nu este încă disponibilă.', // providers.ts: ciotul inspecției din pagina site-ului (admin)
  'SEOmonitor STADA', // createFixtureProviders.ts: numele contului din pagina clientului (admin, previzualizare)
  'Competitori cu versiune și dată efectivă, aliasuri și maparea grupurilor SEOmonitor la branduri.', // modules.ts: subtitlul paginii Configurare (admin)
]

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return files(p)
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : []
  })
}

/** Scoate comentariile și importurile; rămâne codul, cu textele lui. */
function code(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((l) => !/^\s*(\/\/|import\s|export\s+(type\s+)?\{)/.test(l))
    .map((l) => l.replace(/\s\/\/\s.*$/, ''))
    .join('\n')
}

/** Literalii de text (ghilimele simple, duble, backtick) și textul JSX dintre taguri. */
function texts(source: string): string[] {
  const out: string[] = []
  for (const m of source.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`|>([^<>{}\n]+)</g)) {
    // Dintr-un șablon rămâne textul; expresiile `${…}` sunt cod.
    out.push(m[1] ?? m[2] ?? m[3]?.replace(/\$\{[^}]*\}/g, ' ') ?? m[4] ?? '')
  }
  return out
}

describe('fără numele instrumentelor de colectare în paginile de brand (decizia AJ-2)', () => {
  it('codul: niciun text afișat, în afara paginilor de administrare, nu numește un instrument', () => {
    const found: string[] = []
    let scanned = 0
    for (const file of files(SRC)) {
      const rel = relative(SRC, file).replaceAll('\\', '/')
      if (ALLOWED.some((a) => a.test(rel))) continue
      scanned += 1
      for (const t of texts(code(readFileSync(file, 'utf8')))) {
        // Un literal cu spațiu, diacritice sau majusculă e text afișat; restul sunt chei (`seomonitor`, `ga4_sessions`).
        if (!TOOL.test(t) || ALLOWED_TEXTS.includes(t)) continue
        if (!/[\sA-ZĂÂÎȘȚ]/.test(t.trim())) continue
        found.push(`${rel}: ${t.slice(0, 120)}`)
      }
    }
    expect(scanned).toBeGreaterThan(100)
    expect(found).toEqual([])
  })

  it('verificarea de mai sus chiar prinde un text cu nume de instrument', () => {
    const sample = code(`
      // Comentariu despre GA4: ignorat.
      const a = { label: 'Sesiuni (GA4)', key: 'ga4_sessions', source: 'seomonitor' }
      const b = <p>Date din Search Console</p>
    `)
    expect(texts(sample).filter((t) => TOOL.test(t) && /[\sA-ZĂÂÎȘȚ]/.test(t.trim()))).toEqual(['Sesiuni (GA4)', 'Date din Search Console'])
  })

  // Pagina întreagă, cu datele de previzualizare, așa cum o vede clientul: text, tooltipuri (`title`) și etichete ARIA.
  const segments = brandNavFor('client_viewer').map((i) => i.segment)

  it('clientul are în meniu modulele de brand, fără Farmacovigilență', () => {
    expect(segments).toEqual(['overview', 'ai', 'seo', 'indexing', 'traffic', 'ux', 'social', 'listening', 'paid', 'competition', 'insights', 'reports', 'assistant'])
  })

  // Trei branduri cu stări diferite în previzualizare (conectat, parțial, fără colectare).
  const pages = ['brand-urinal', 'brand-minimartieni', 'brand-proenzi'].flatMap((brand) => segments.map((segment) => [brand, segment] as const))

  it.each(pages)('clientul, %s, pagina „%s”: niciun instrument în text, în tooltipuri sau în etichete', async (brand, segment) => {
    renderApp({ role: 'client_viewer', route: `/brands/${brand}/${segment}` })
    await screen.findByRole('heading', { level: 1 })
    await waitFor(() => expect(screen.queryAllByRole('status', { name: /Se încarcă/ })).toHaveLength(0), { timeout: 4000 })
    const shown = [
      document.body.textContent ?? '',
      ...[...document.querySelectorAll('[title]')].map((e) => e.getAttribute('title') ?? ''),
      ...[...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label') ?? ''),
    ]
    expect(shown.join(' ').length).toBeGreaterThan(200)
    const hits = shown.flatMap((t) => [...t.matchAll(new RegExp(`.{0,40}(?:${TOOL.source}).{0,40}`, 'gi'))].map((m) => m[0]))
    expect(hits).toEqual([])
    cleanup()
  })
})
