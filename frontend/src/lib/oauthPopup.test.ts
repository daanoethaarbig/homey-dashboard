import { describe, expect, it, vi } from 'vitest'
import { OAUTH_RESULT, isOAuthResult, popupFeatures, startOAuthLogin } from './oauthPopup'

describe('isOAuthResult', () => {
  it('accepts the result message', () => {
    expect(isOAuthResult({ type: OAUTH_RESULT, query: '?provider=google&connected=a%40b.nl' })).toBe(true)
  })
  it('rejects other messages', () => {
    expect(isOAuthResult(null)).toBe(false)
    expect(isOAuthResult('x')).toBe(false)
    expect(isOAuthResult({ type: 'other', query: '' })).toBe(false)
    expect(isOAuthResult({ type: OAUTH_RESULT, query: 5 })).toBe(false)
  })
})

describe('popupFeatures', () => {
  it('centres a 500x700 popup on the opener window', () => {
    expect(popupFeatures({ screenX: 100, screenY: 50, outerWidth: 1300, outerHeight: 900 }))
      .toBe('popup,width=500,height=700,left=500,top=150')
  })
})

describe('startOAuthLogin', () => {
  const geometry = { screenX: 0, screenY: 0, outerWidth: 1000, outerHeight: 800 }

  it('opens the popup before the URL is known and then points it at the login page', async () => {
    const popup = { location: { href: '' }, closed: false, close: vi.fn() }
    const open = vi.fn(() => popup)
    const navigate = vi.fn()
    const result = await startOAuthLogin(() => Promise.resolve('https://login.example/auth'), { open, navigate, geometry })
    expect(open).toHaveBeenCalledWith('', 'homeydash-oauth', expect.stringContaining('popup'))
    expect(popup.location.href).toBe('https://login.example/auth')
    expect(navigate).not.toHaveBeenCalled()
    expect(result).toBe(popup)
  })

  it('falls back to navigating this tab when the popup is blocked', async () => {
    const navigate = vi.fn()
    const result = await startOAuthLogin(() => Promise.resolve('https://login.example/auth'), { open: () => null, navigate, geometry })
    expect(navigate).toHaveBeenCalledWith('https://login.example/auth')
    expect(result).toBeNull()
  })

  it('closes the popup and rethrows when the login URL cannot be fetched', async () => {
    const popup = { location: { href: '' }, closed: false, close: vi.fn() }
    await expect(startOAuthLogin(() => Promise.reject(new Error('niet ingesteld')), { open: () => popup, navigate: vi.fn(), geometry }))
      .rejects.toThrow('niet ingesteld')
    expect(popup.close).toHaveBeenCalled()
  })
})
