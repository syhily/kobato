import type { AssetsLoaderShape } from '@kobato/api/floor/settings/sections/assets'

// @vitest-environment happy-dom
import { ORPCError } from '@orpc/server'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { activeToasts } from '@tests/utils/toast-probe'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BrandingView } from '@/ui/branding/BrandingView'

const clearDescriptor = {
  messageKey: 'error.api.badRequest',
} as const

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

function renderBranding(initialData: AssetsLoaderShape['branding'], onLoaderRun: () => void) {
  const routes = [
    {
      id: 'branding-route',
      path: '/admin/library/branding',
      loader: () => {
        onLoaderRun()
        return { branding: initialData }
      },
      Component: () => <BrandingView branding={initialData} />,
    },
  ]
  const router = createMemoryRouter(routes, {
    initialEntries: ['/admin/library/branding'],
    hydrationData: { loaderData: { 'branding-route': { branding: initialData } } },
  })
  render(wrapWithI18n(<RouterProvider router={router} />))
  return router
}

function toastTitles(type?: string) {
  return activeToasts()
    .filter((item) => type === undefined || item.type === type)
    .map((item) => ({ title: item.title, description: item.description }))
}

beforeEach(() => {
  toast.dismiss()
})

afterEach(() => {
  toast.dismiss()
})

describe('BrandingView clear over oRPC', () => {
  it('clears a configured slot through admin.branding.clear, toasts, and revalidates the route loader', async () => {
    const stub = clearSeam()
    let loaderRuns = 0
    renderBranding(buildBranding({ logoSvg: { etag: 'sha-1' } }), () => {
      loaderRuns += 1
    })
    const before = loaderRuns

    fireEvent.click(screen.getByRole('button', { name: '清除' }))

    await waitFor(() => expect(stub.callsFor('admin.branding.clear')).toEqual([{ slot: 'logoSvg' }]))
    await waitFor(() => expect(loaderRuns).toBeGreaterThan(before))
    await waitFor(() =>
      expect(toastTitles('success')).toContainEqual({ title: 'Logo SVG（浅色主题） 已清除', description: undefined }),
    )
    expect(toastTitles('error')).toHaveLength(0)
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
    let loaderRuns = 0
    renderBranding(buildBranding({ logoSvg: { etag: 'sha-1' } }), () => {
      loaderRuns += 1
    })
    const before = loaderRuns

    fireEvent.click(screen.getByRole('button', { name: '清除' }))

    await waitFor(() =>
      expect(toastTitles('error')).toContainEqual({
        title: '清除失败',
        description: 'Unknown brand-asset slot',
      }),
    )
    expect(loaderRuns).toBe(before)
  })
})
