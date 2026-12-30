import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { QueryContext } from '../contracts'
import type { FilterDef } from '../lib/period'
import { FilterBar } from './FilterBar'

const NOW = new Date('2026-10-06T07:00:00Z')
const defs: FilterDef[] = [
  { key: 'device', label: 'Device', defaultValue: 'all', options: [{ value: 'all', label: 'Toate' }, { value: 'mobile', label: 'Mobil' }] },
]
const base: QueryContext = {
  brandId: 'b1',
  period: { preset: '28d', from: '2026-09-08', to: '2026-10-05' },
  comparison: 'previous',
  filters: { device: 'all' },
}

function setup(value: QueryContext = base, extra: Partial<React.ComponentProps<typeof FilterBar>> = {}) {
  const onChange = vi.fn()
  const onReset = vi.fn()
  render(<FilterBar value={value} onChange={onChange} onReset={onReset} filterDefs={defs} now={NOW} {...extra} />)
  return { onChange, onReset }
}

describe('FilterBar', () => {
  it('arată perioada și comparația cu intervalele lor reale', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Perioadă' })).toHaveTextContent('Ultimele 28 de zile')
    expect(screen.getByRole('button', { name: 'Perioadă' })).toHaveTextContent(/8 sept\.?\s-\s5 oct\.?\s2026/)
    expect(screen.getByRole('button', { name: 'Comparație' })).toHaveTextContent(/11 aug\.?\s-\s7 sept\.?\s2026/)
  })

  it('nu ține stare proprie: schimbarea cere onChange, afișajul rămâne la valoarea primită', async () => {
    const { onChange } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Perioadă' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Ultimele 7 zile/ }))
    expect(onChange).toHaveBeenCalledWith({ period: { preset: '7d', from: '2026-09-29', to: '2026-10-05' } })
    expect(screen.getByRole('button', { name: 'Perioadă' })).toHaveTextContent('Ultimele 28 de zile')
  })

  it('meniul se închide cu Esc și restituie focusul', async () => {
    setup()
    const btn = screen.getByRole('button', { name: 'Perioadă' })
    await userEvent.click(btn)
    expect(screen.getByRole('menu', { name: 'Perioadă' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(btn).toHaveFocus()
  })

  it('săgețile mută focusul în meniu', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Perioadă' }))
    expect(screen.getByRole('menuitemradio', { name: /Ultimele 28 de zile/ })).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitemradio', { name: /Luna curentă/ })).toHaveFocus()
  })

  it('anul trecut se poate alege: serverul compară cu același interval de acum un an (H-1)', async () => {
    const { onChange } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Comparație' }))
    const opt = screen.getByRole('menuitemradio', { name: 'Anul trecut' })
    expect(opt).toBeEnabled()
    await userEvent.click(opt)
    expect(onChange).toHaveBeenCalledWith({ comparison: 'year_ago' })
  })

  it('un ecran fără comparație pe an o poate dezactiva, cu motiv', async () => {
    setup(base, { yearAgoAvailable: false })
    await userEvent.click(screen.getByRole('button', { name: 'Comparație' }))
    const opt = screen.getByRole('menuitemradio', { name: 'Anul trecut' })
    expect(opt).toBeDisabled()
    expect(opt).toHaveAttribute('title', 'Comparația cu anul trecut nu e disponibilă pe acest ecran.')
  })

  it('pentru „Luna curentă" arată comparația MTD, ca la server', () => {
    setup({ ...base, period: { preset: 'month', from: '2026-10-01', to: '2026-10-05' } })
    expect(screen.getByRole('button', { name: 'Comparație' })).toHaveTextContent(/1 sept\.?\s-\s5 sept\.?\s2026/)
  })

  it('filtrele modulului merg prin onChange, cu valorile existente păstrate', async () => {
    const { onChange } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Device' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Mobil' }))
    expect(onChange).toHaveBeenCalledWith({ filters: { device: 'mobile' } })
  })

  it('fără filtre active nu apar chipuri și nici „Resetează filtrele"', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Resetează filtrele' })).toBeNull()
  })

  it('chipuri pentru filtrele active, eliminabile, și resetare', async () => {
    const value: QueryContext = { ...base, comparison: 'year_ago', period: { preset: '7d', from: '2026-09-29', to: '2026-10-05' }, filters: { device: 'mobile' } }
    const { onChange, onReset } = setup(value)
    const group = screen.getByRole('group', { name: 'Filtre active' })
    expect(within(group).getByText('Ultimele 7 zile')).toBeInTheDocument()
    expect(within(group).getByText('față de anul trecut')).toBeInTheDocument()
    expect(within(group).getByText('Device: Mobil')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Elimină filtrul Device: Mobil' }))
    expect(onChange).toHaveBeenCalledWith({ filters: { device: 'all' } })
    await userEvent.click(screen.getByRole('button', { name: 'Resetează filtrele' }))
    expect(onReset).toHaveBeenCalled()
  })

  it('interval personalizat: aplică doar un interval valid', async () => {
    const value: QueryContext = { ...base, period: { preset: 'custom', from: '2026-07-01', to: '2026-09-30' } }
    const { onChange } = setup(value)
    await userEvent.click(screen.getByRole('button', { name: 'Perioadă' }))
    await userEvent.click(screen.getByRole('button', { name: 'Aplică intervalul' }))
    expect(onChange).toHaveBeenCalledWith({ period: { preset: 'custom', from: '2026-07-01', to: '2026-09-30' } })
  })

  it('interval inversat dezactivează „Aplică intervalul" și explică', async () => {
    const value: QueryContext = { ...base, period: { preset: 'custom', from: '2026-09-30', to: '2026-07-01' } }
    setup(value)
    await userEvent.click(screen.getByRole('button', { name: 'Perioadă' }))
    expect(screen.getByRole('button', { name: 'Aplică intervalul' })).toBeDisabled()
    expect(screen.getByText(/data de început înaintea/)).toBeInTheDocument()
  })

  describe('pe telefon: rezumat și panoul de jos', () => {
    const openSheet = async () => {
      await userEvent.click(screen.getByRole('button', { name: /^Filtre:/ }))
      return screen.getByRole('dialog', { name: 'Filtre' })
    }

    it('rezumatul are perioada, intervalul, comparația și câte filtre sunt active (cât chipurile)', () => {
      setup({ ...base, filters: { device: 'mobile' } })
      const btn = screen.getByRole('button', { name: /^Filtre:/ })
      expect(btn).toHaveAccessibleName(/Ultimele 28 de zile, 8 sept\.?\s-\s5 oct\.?\s2026, față de perioada anterioară, 1 filtru activ$/)
      expect(btn).toHaveAttribute('aria-haspopup', 'dialog')
      cleanup()
      setup({ ...base, period: { preset: '7d', from: '2026-09-29', to: '2026-10-05' }, filters: { device: 'mobile' } })
      expect(screen.getByRole('button', { name: /^Filtre:/ })).toHaveAccessibleName(/2 filtre active$/)
    })

    it('alegerile sunt o ciornă: „Aplică" trimite o singură schimbare și închide panoul', async () => {
      const { onChange } = setup()
      const sheet = await openSheet()
      await userEvent.click(within(sheet).getByRole('radio', { name: /Ultimele 7 zile/ }))
      await userEvent.click(within(sheet).getByRole('radio', { name: 'Mobil' }))
      expect(onChange).not.toHaveBeenCalled()
      await userEvent.click(within(sheet).getByRole('button', { name: 'Aplică' }))
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledWith({ period: { preset: '7d', from: '2026-09-29', to: '2026-10-05' }, filters: { device: 'mobile' } })
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('închiderea fără „Aplică" (Esc) nu schimbă nimic și întoarce focusul pe rezumat', async () => {
      const { onChange } = setup()
      const sheet = await openSheet()
      await userEvent.click(within(sheet).getByRole('radio', { name: 'Mobil' }))
      await userEvent.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(onChange).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: /^Filtre:/ })).toHaveFocus()
    })

    it('„Resetează" readuce valorile implicite în ciornă; „Aplică" le trimite', async () => {
      const { onChange } = setup({ ...base, period: { preset: '7d', from: '2026-09-29', to: '2026-10-05' }, filters: { device: 'mobile' } })
      const sheet = await openSheet()
      await userEvent.click(within(sheet).getByRole('button', { name: 'Resetează' }))
      expect(onChange).not.toHaveBeenCalled()
      await userEvent.click(within(sheet).getByRole('button', { name: 'Aplică' }))
      expect(onChange).toHaveBeenCalledWith({ period: { preset: '28d', from: '2026-09-08', to: '2026-10-05' }, filters: { device: 'all' } })
    })

    it('interval personalizat inversat: „Aplică" e dezactivat, cu explicație', async () => {
      setup()
      const sheet = await openSheet()
      await userEvent.click(within(sheet).getByRole('radio', { name: /Interval personalizat/ }))
      fireEvent.change(within(sheet).getByLabelText('De la'), { target: { value: '2026-09-30' } })
      fireEvent.change(within(sheet).getByLabelText('Până la'), { target: { value: '2026-07-01' } })
      expect(within(sheet).getByRole('button', { name: 'Aplică' })).toBeDisabled()
      expect(within(sheet).getByText(/data de început înaintea/)).toBeInTheDocument()
    })

    it('anul trecut se poate alege și arată intervalul comparat; dezactivat, își scrie motivul (pe telefon nu există tooltip)', async () => {
      setup()
      const sheet = await openSheet()
      expect(within(sheet).getByRole('radio', { name: /Anul trecut/ })).toBeEnabled()
      expect(within(sheet).getByRole('radio', { name: /Anul trecut/ })).toHaveAccessibleName(/2025/)
    })

    it('dezactivat explicit, anul trecut își scrie motivul', async () => {
      setup(base, { yearAgoAvailable: false })
      const sheet = await openSheet()
      expect(within(sheet).getByRole('radio', { name: /Anul trecut/ })).toBeDisabled()
      expect(within(sheet).getByText('Comparația cu anul trecut nu e disponibilă pe acest ecran.')).toBeInTheDocument()
    })
  })
})
