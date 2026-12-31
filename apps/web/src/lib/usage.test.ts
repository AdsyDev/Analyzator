import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BLOCKED_TAGS, readUsageChoice, usageMeasured, usagePath } from './usage'

describe('statisticile de utilizare (decizia CL)', () => {
  it('adresa trimisă nu conține brandul, clientul sau o rută scrisă greșit', () => {
    expect(usagePath('/brands/0b1c-uuid/ai')).toBe('/brands/ai')
    expect(usagePath('/brands/0b1c-uuid')).toBe('/brands/')
    expect(usagePath('/admin/clients/0b1c-uuid')).toBe('/admin/clients/site')
    expect(usagePath('/admin/users/')).toBe('/admin/users')
    expect(usagePath('/login')).toBe('/login')
    expect(usagePath('/')).toBe('/')
    expect(usagePath('/ana@client.example/x')).toBe('/alta-pagina')
  })

  it('citește alegerea din cookie; fără alegere sau cu altă valoare, null', () => {
    expect(readUsageChoice('a=1; az_consent=da')).toBe('da')
    expect(readUsageChoice('az_consent=nu; b=2')).toBe('nu')
    expect(readUsageChoice('')).toBeNull()
    expect(readUsageChoice('xaz_consent=da')).toBeNull()
    expect(readUsageChoice('az_consent=dada')).toBeNull()
  })

  it('în afara aplicației publicate nu se măsoară nimic', () => {
    expect(usageMeasured()).toBe(false)
  })

  it('site-ul și aplicația folosesc același container și același cookie', () => {
    const app = readFileSync(resolve(__dirname, 'usage.ts'), 'utf8')
    const site = readFileSync(resolve(__dirname, '../../../site/public/consent.js'), 'utf8')
    for (const text of ['GTM-TMJBTJGW', 'az_consent=', '; domain=analyzator.ro; path=/; secure; samesite=lax', 'max-age=15552000']) {
      expect(app).toContain(text)
      expect(site).toContain(text)
    }
  })
})

describe('pornirea containerului', () => {
  beforeEach(() => vi.resetModules())
  afterEach(() => {
    delete window.dataLayer
    document.head.querySelectorAll('script').forEach((s) => s.remove())
  })
  const commands = () => window.dataLayer!.map((x) => (Object.prototype.toString.call(x) === '[object Arguments]' ? [...(x as IArguments)] : x))

  it('blochează modulele care citesc pagina înainte să încarce scriptul, apoi trimite o vizualizare la fiecare pagină nouă', async () => {
    const { trackPage } = await import('./usage')
    trackPage('/brands/secret/ai')
    const first = commands()
    expect(first[0]).toEqual({ 'gtm.blocklist': BLOCKED_TAGS })
    expect(first[1]).toEqual(['consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }])
    expect(first[2]).toEqual(['set', { page_location: 'https://app.analyzator.ro/brands/ai', page_title: '/brands/ai', page_referrer: '' }])
    expect(document.head.querySelectorAll('script[src^="https://www.googletagmanager.com/gtm.js"]')).toHaveLength(1)

    trackPage('/brands/alt-brand/ai') // aceeași pagină pentru statistici
    expect(commands()).toHaveLength(first.length)
    trackPage('/brands/secret/seo')
    expect(commands().at(-1)).toEqual(['event', 'page_view', { page_location: 'https://app.analyzator.ro/brands/seo', page_title: '/brands/seo', page_referrer: '' }])
    expect(document.head.querySelectorAll('script')).toHaveLength(1)
    expect(JSON.stringify(commands())).not.toMatch(/secret|alt-brand/)
  })

  it('adresele care doar trimit mai departe nu se măsoară: intrarea în aplicație e o singură vizualizare', async () => {
    const { trackPage } = await import('./usage')
    for (const path of ['/', '/brands/secret', '/admin', '/admin/']) trackPage(path)
    expect(window.dataLayer).toBeUndefined()
    expect(document.head.querySelectorAll('script')).toHaveLength(0)

    trackPage('/brands/secret/overview')
    const started = commands()
    expect(started[2]).toEqual(['set', { page_location: 'https://app.analyzator.ro/brands/overview', page_title: '/brands/overview', page_referrer: '' }])
    trackPage('/admin')
    expect(commands()).toHaveLength(started.length)
    trackPage('/admin/clients')
    expect(commands().filter((c) => Array.isArray(c) && c[0] === 'event')).toEqual([
      ['event', 'page_view', { page_location: 'https://app.analyzator.ro/admin/clients', page_title: '/admin/clients', page_referrer: '' }],
    ])
  })
})
