import { renderToStaticMarkup } from 'react-dom/server'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'

import SettingsLayoutRoute from '@/routes/admin/settings/layout'

describe('snapshot: routes/admin/settings/layout', () => {
  it('renders nested children through a plain Outlet without a settings loader or Outlet context', async () => {
    const router = createMemoryRouter(
      [
        {
          path: '/admin/settings',
          element: <SettingsLayoutRoute />,
          children: [{ path: '', element: <div>settings-child-content</div> }],
        },
      ],
      { initialEntries: ['/admin/settings'] },
    )
    void router.initialize()
    const html = renderToStaticMarkup(<RouterProvider router={router} />)
    expect(html).toContain('settings-child-content')
  })
})
