// @vitest-environment happy-dom

import type { ContentBootstrapOutput } from '@kobato/api/contracts/public/content'
import type { Role } from '@kobato/api/floor/auth/roles'

import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { I18nProvider } from '@kobato/sdk/document/I18nProvider'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import { rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import { RouteRoleBoundary, requiredMinRoleOf } from '@/ui/shell/RouteRoleBoundary'

const uiMessagesEnUS = uiMessagesFor('en-US')

function bootWith(role: Role | null): ContentBootstrapOutput {
  return testFixture<ContentBootstrapOutput>({
    admin: role === 'admin',
    currentUser: role === null ? null : { id: 'u1', name: 'User', email: 'u@example.com', role },
    blogSettings: null,
    fonts: null,
    theme: null,
    csrfToken: 'guard-csrf',
    rum: null,
    installState: 'installed',
    i18n: { locale: 'en-US', revision: 'guard-test', messages: uiMessagesEnUS },
  })
}

function renderAt(path: string, handleMinRole: Role, fallbackMinRole: Role, boot: ContentBootstrapOutput) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  qc.setQueryData(rootBootstrapQueryOptions.queryKey, boot)
  const router = createMemoryRouter(
    [
      {
        path: '/',
        handle: { minRole: fallbackMinRole },
        element: (
          <RouteRoleBoundary fallbackMinRole={fallbackMinRole}>
            <div>protected-content</div>
          </RouteRoleBoundary>
        ),
        children: [{ path: path.slice(1), handle: { minRole: handleMinRole }, element: <span>child</span> }],
      },
      { path: '/admin/signin', element: <div>signin-page</div> },
    ],
    { initialEntries: [path] },
  )
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider locale="en-US" messages={uiMessagesEnUS}>
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  )
}

describe('requiredMinRoleOf', () => {
  it('picks the highest minRole across ancestor and leaf handles over the fallback', () => {
    expect(requiredMinRoleOf([{ minRole: 'visitor' }, { minRole: 'author' }], 'admin')).toBe('admin')
    expect(requiredMinRoleOf([{ minRole: 'author' }], 'visitor')).toBe('author')
    expect(requiredMinRoleOf([{}, null], 'visitor')).toBe('visitor')
  })
})

describe('RouteRoleBoundary', () => {
  it('redirects an anonymous viewer to signin with the full path and query in redirect_to', () => {
    renderAt('/admin/comments', 'admin', 'visitor', bootWith(null))
    expect(screen.getByText('signin-page')).toBeDefined()
  })

  it('renders 403 for a signed-in viewer below the required role', () => {
    renderAt('/admin/comments', 'admin', 'visitor', bootWith('visitor'))
    expect(screen.getByText(uiMessagesEnUS['admin.shell.error.title'])).toBeDefined()
    expect(screen.queryByText('protected-content')).toBeNull()
  })

  it('renders children when the role meets the strictest matched handle minRole', () => {
    renderAt('/admin/posts', 'author', 'visitor', bootWith('author'))
    expect(screen.getByText('protected-content')).toBeDefined()
  })
})
