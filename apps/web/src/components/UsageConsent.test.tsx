import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as usage from '../lib/usage'
import { UsageConsent } from './UsageConsent'

vi.mock('../lib/usage', async (original) => ({
  ...(await original<typeof usage>()),
  usageMeasured: vi.fn(() => true),
  readUsageChoice: vi.fn(() => null),
  saveUsageChoice: vi.fn(),
  trackPage: vi.fn(),
}))

const show = () => render(<MemoryRouter initialEntries={['/login']}><UsageConsent /></MemoryRouter>)

describe('acordul pentru statistici (decizia CL)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(usage.usageMeasured).mockReturnValue(true)
    vi.mocked(usage.readUsageChoice).mockReturnValue(null)
  })

  it('nu măsoară nimic până la acord', async () => {
    show()
    expect(screen.getByRole('region', { name: 'Cookie-uri' })).toBeInTheDocument()
    expect(usage.trackPage).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect(usage.saveUsageChoice).toHaveBeenCalledWith('da')
    expect(usage.trackPage).toHaveBeenCalledWith('/login')
    expect(screen.queryByRole('region')).toBeNull()
  })

  it('refuzul se ține minte și nu pornește nimic; întrebarea se poate redeschide', async () => {
    show()
    await userEvent.click(screen.getByRole('button', { name: 'Refuz' }))
    expect(usage.saveUsageChoice).toHaveBeenCalledWith('nu')
    expect(usage.trackPage).not.toHaveBeenCalled()
    expect(screen.queryByRole('region')).toBeNull()
    act(() => usage.askUsageConsent())
    expect(screen.getByRole('button', { name: 'Refuz' })).toHaveFocus()
  })

  it('cu acordul deja dat măsoară fără să mai întrebe; în afara aplicației publicate, nici una, nici alta', () => {
    vi.mocked(usage.readUsageChoice).mockReturnValue('da')
    const { unmount } = show()
    expect(screen.queryByRole('region')).toBeNull()
    expect(usage.trackPage).toHaveBeenCalledTimes(1)
    unmount()
    vi.mocked(usage.usageMeasured).mockReturnValue(false)
    show()
    expect(screen.queryByRole('region')).toBeNull()
    expect(usage.trackPage).toHaveBeenCalledTimes(1)
  })
})
