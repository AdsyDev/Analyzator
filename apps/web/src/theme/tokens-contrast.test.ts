import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Ghidul de design cere contrast de minimum 4,5 la 1 pentru text, iar decizia AJ-1 condiționează tema închisă de
 * această verificare. Testul citește `docs/design/tokens.css` (sursa unică a tokenurilor) și verifică perechile de
 * text și fundal folosite în interfață, pe ambele teme. O culoare schimbată în tokenuri care coboară sub prag pică aici.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..')
const css = readFileSync(join(ROOT, 'docs/design/tokens.css'), 'utf8')

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`)
  if (start < 0) throw new Error(`Blocul ${selector} lipsește din tokens.css`)
  const body = css.slice(start, css.indexOf('}', start))
  return Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1] as string, (m[2] as string).trim()]))
}

type Rgb = [number, number, number]
function parse(value: string): { rgb: Rgb; alpha: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(value)
  if (hex) {
    const n = hex[1] as string
    return { rgb: [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)) as Rgb, alpha: 1 }
  }
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(value)
  if (rgba) return { rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])], alpha: Number(rgba[4]) }
  throw new Error(`Culoare neașteptată în tokens.css: ${value}`)
}
/** Culoarea `top` (eventual transparentă) așezată peste fundalul opac `under`. */
const over = (top: string, under: Rgb): Rgb => {
  const { rgb, alpha } = parse(top)
  return rgb.map((c, i) => c * alpha + (under[i] as number) * (1 - alpha)) as Rgb
}
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const light = block(':root')
const dark = { ...light, ...block(':root[data-az-theme="dark"]') }

/** Fundalurile pline pe care stă text: pagina, blocurile, zonele din interiorul blocurilor, popoverele. */
const SURFACES = ['--bg', '--surface', '--surface-2', '--glass-strong']
/** Textul care poate sta pe oricare dintre ele. */
const TEXTS = ['--text', '--text-2', '--text-3', '--accent-text', '--pos-text', '--neg-text', '--warn-text', '--lav-text', '--pv']
/** Etichetele colorate: textul pe propriul fundal pal, așezat peste un bloc sau peste pagină. */
const CHIPS: Array<[string, string]> = [
  ['--pos-text', '--pos-soft'],
  ['--neg-text', '--neg-soft'],
  ['--warn-text', '--warn-soft'],
  ['--accent-text', '--accent-soft'],
  ['--lav-text', '--lav-soft'],
  ['--text-2', '--neutral-soft'],
  ['--pv', '--pv-soft'],
]
/** Perechi fixe: butoanele, bara laterală, elementul activ din meniu, analiza lunii și treptele scării de intensitate folosite cu text (1-5). */
const PAIRS: Array<[string, string]> = [
  ['--on-accent', '--accent-btn'],
  ['--on-accent', '--accent-btn-hover'],
  ['--accent-btn', '--surface'],
  ['--hero-text', '--hero-bg'],
  ['--hero-soft', '--hero-bg'],
  ['--hero-label', '--hero-bg'],
  ['--on-q', '--q1'],
  ['--on-q', '--q2'],
  ['--on-q', '--q3'],
  ['--on-q', '--q4'],
  ['--on-q-strong', '--q5'],
  ['--side-text', '--side-bg'],
  ['--side-text-strong', '--side-bg'],
  ['--side-label', '--side-bg'],
  ['--nav-active-text', '--nav-active'],
]

describe.each([
  ['tema deschisă', light],
  ['tema închisă', dark],
])('contrastul tokenurilor, %s', (_, t) => {
  const get = (name: string) => {
    const value = t[name]
    if (!value) throw new Error(`Tokenul ${name} lipsește`)
    return value
  }
  const solid = (name: string) => parse(get(name)).rgb

  it.each(SURFACES.flatMap((s) => TEXTS.map((x) => [x, s] as const)))('%s pe %s are cel puțin 4,5 la 1', (text, surface) => {
    expect(contrast(solid(text), solid(surface))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(CHIPS.flatMap(([text, soft]) => ['--bg', '--surface'].map((s) => [text, soft, s] as const)))('%s pe %s, peste %s, are cel puțin 4,5 la 1', (text, soft, surface) => {
    expect(contrast(solid(text), over(get(soft), solid(surface)))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(PAIRS)('%s pe %s are cel puțin 4,5 la 1', (text, background) => {
    expect(contrast(solid(text), solid(background))).toBeGreaterThanOrEqual(4.5)
  })
})
