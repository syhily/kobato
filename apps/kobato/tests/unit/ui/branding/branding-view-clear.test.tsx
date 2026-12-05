import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
// @vitest-environment happy-dom
import type { AssetsLoaderShape } from '@kobato/api/floor/settings/sections/assets'

import { ORPCError } from '@orpc/server'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { BrandingView } from '@/ui/branding/BrandingView'

const revalidate = vi.hoisted(() => vi.fn())

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router')
  return {
    ...actual,
    useRevalidator: () => ({ revalidate, state: 'idle' }),
  }
})

vi.mock('sonner', () => {
  const toast = Object.assign(vi.fn(), { error: vi.fn(), warning: vi.fn(), success: vi.fn() })
  return { toast, Toaster: () => null }
})

import { toast } from 'sonner'
const toastMock = vi.mocked(toast)

const clearDescriptor: ErrorMessageDescriptor = {
  messageKey: 'error.api.badRequest',
  fallbackMessage: 'Unknown brand-asset slot',
}

function clearSeam() {
  return installStubKobato({
    'admin.branding.clear': () => ({ slot: 'logoSvg', success: true }),
  })
}

function buildBranding(overrides: Partial<AssetsLoaderShape['branding']>): AssetsLoaderShape['branding'] {
  const base: AssetsLoaderShape['branding'] = {
    faviconSvg: { etag: '' },
    faviconIco: { etag: '' },
    appleTouchIcon: { etag: '' },
    icon192: { etag: '' },
    icon512: { etag: '' },
    logoSvg: { etag: '' },
    logoDarkSvg: { etag: '' },
    logoLargeSvg: { etag: '' },
    logoLargeDarkSvg: { etag: '' },
    openGraph: { etag: '' },
    blogPoster: { etag: '' },
    blogPosterDark: { etag: '' },
    defaultAvatar: { etag: '' },
    defaultMusicCover: { etag: '' },
    robotsTxt: '',
  }
  return { ...base, ...overrides }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('BrandingView clear over oRPC', () => {
  it('clears a configured slot through admin.branding.clear, toasts, and revalidates', async () => {
    const stub = clearSeam()
    renderWithI18n(<BrandingView branding={buildBranding({ logoSvg: { etag: 'sha-1' } })} />)

    fireEvent.click(screen.getByRole('button', { name: '清除' }))

    await waitFor(() => expect(stub.callsFor('admin.branding.clear')).toEqual([{ slot: 'logoSvg' }]))
    await waitFor(() => expect(revalidate).toHaveBeenCalled())
    expect(toastMock.success).toHaveBeenCalledWith('Logo SVG（浅色主题） 已清除')
    expect(toastMock.error).not.toHaveBeenCalled()
  })

  it('toasts the wire error and never revalidates when the clear fails', async () => {
    installStubKobato({
      'admin.branding.clear': () => {
        throw new ORPCError('BAD_REQUEST', {
          message: 'Unknown brand-asset slot',
          data: { descriptor: clearDescriptor },
        })
      },
    })
    renderWithI18n(<BrandingView branding={buildBranding({ logoSvg: { etag: 'sha-1' } })} />)

    fireEvent.click(screen.getByRole('button', { name: '清除' }))

    await waitFor(() =>
      expect(toastMock.error).toHaveBeenCalledWith('清除失败', { description: 'Unknown brand-asset slot' }),
    )
    expect(revalidate).not.toHaveBeenCalled()
  })
})
