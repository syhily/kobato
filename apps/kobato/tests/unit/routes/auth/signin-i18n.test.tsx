import { describe, expect, it, vi } from 'vitest'

vi.mock('@simplewebauthn/browser', () => ({
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
}))

import type { AppLocale } from '@kobato/api/floor/i18n/locales'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { asRoute } from '@kobato/test/route-test-utils'
import { renderInRouter } from '@kobato/ui/tests/utils/render'

import LoginRouteRaw from '@/routes/auth/signin'

const LoginRoute = asRoute(LoginRouteRaw)

const baseLoader = {
  redirectTo: '/',
  action: 'login' as const,
  tokenError: unsafeCast<string | null>(null),
  resetToken: unsafeCast<string | null>(null),
  magicToken: unsafeCast<string | null>(null),
  authError: unsafeCast<string | null>(null),
  csrfToken: 'csrf-test',
}

function renderAuthError(locale: AppLocale, authError: string): string {
  return renderInRouter(<LoginRoute loaderData={{ ...baseLoader, authError }} />, '/signin', { locale })
}

describe('routes/auth/signin — auth error copy per locale', () => {
  it('renders invalid_credentials through the catalog in all four locales', () => {
    expect(renderAuthError('en-US', 'invalid_credentials')).toContain('Incorrect email or password.')
    expect(renderAuthError('zh-CN', 'invalid_credentials')).toContain('用户名或密码不正确。')
    expect(renderAuthError('zh-TW', 'invalid_credentials')).toContain('使用者名稱或密碼不正確。')
    expect(renderAuthError('zh-HK', 'invalid_credentials')).toContain('使用者名稱或密碼不正確。')
  })

  it('never renders the raw code for a known code', () => {
    const html = renderAuthError('en-US', 'invalid_credentials')
    expect(html).not.toContain('invalid_credentials')
  })

  it('keeps the legacy raw rendering for unknown codes', () => {
    expect(renderAuthError('en-US', 'csrf_failed')).toContain('csrf_failed')
  })
})
