// @vitest-environment happy-dom

import { DocumentFactsProvider } from '@kobato/sdk/document/document-facts-context'
import { asRoute } from '@kobato/test/route-test-utils'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { documentFactsFor } from '@tests/utils/document-facts'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { createMemoryRouter, RouterProvider, useLoaderData } from 'react-router'
import { describe, expect, it } from 'vitest'

import AdminInstallRouteRaw from '@/routes/auth/setup/index'

const AdminInstallRoute = asRoute(AdminInstallRouteRaw)

function SetupRouteProbe() {
  const data = useLoaderData<{ setupTokenVerified: boolean; csrfToken: string }>()
  return <AdminInstallRoute loaderData={data} />
}

describe('routes/auth/setup locale selection', () => {
  it('keeps the first-screen choice through token verification and submits it with the install form', async () => {
    let tokenVerified = false
    const router = createMemoryRouter(
      [
        {
          path: '/admin/setup',
          loader: () => ({ setupTokenVerified: tokenVerified, csrfToken: 'csrf-setup' }),
          element: (
            <DocumentFactsProvider value={documentFactsFor()}>
              <SetupRouteProbe />
            </DocumentFactsProvider>
          ),
        },
      ],
      { initialEntries: ['/admin/setup'] },
    )
    render(wrapWithI18n(<RouterProvider router={router} />))
    await waitFor(() => expect(screen.getByRole('combobox', { name: '站点语言' })).toBeTruthy())

    const select = screen.getByRole('combobox', { name: '站点语言' })
    fireEvent.click(select)
    const english = await screen.findByRole('option', { name: 'English (United States)' })
    fireEvent.pointerDown(english)
    fireEvent.click(english)
    await waitFor(() => expect(select.textContent).toContain('English (United States)'))

    tokenVerified = true
    await act(async () => {
      await router.revalidate()
    })

    const input = document.querySelector<HTMLInputElement>('input[name="locale"]')
    expect(input?.value).toBe('en-US')
    expect(screen.getByRole('combobox', { name: '站点语言' }).textContent).toContain('English (United States)')
  })
})
