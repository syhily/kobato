// @vitest-environment jsdom
import { DocumentFactsProvider } from '@kobato/sdk/document/document-facts-context'
import { fireEvent, render, waitFor } from '@testing-library/react'
import { documentFactsFor } from '@tests/utils/document-facts'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { renderInRouter, stableHtml } from '@tests/utils/render'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { AdminInstallForm } from '@/ui/auth/AdminInstallForm'

vi.mock('@simplewebauthn/browser', () => ({
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
}))

function installForm() {
  return (
    <DocumentFactsProvider value={documentFactsFor({ csrfToken: 'test-csrf-token' })}>
      <AdminInstallForm />
    </DocumentFactsProvider>
  )
}

describe('snapshot: AdminInstallForm (install form fields)', () => {
  it('renders the install form with title / name / email / password fields and a CSRF hidden input', () => {
    const html = stableHtml(renderInRouter(installForm(), '/setup'))
    expect(html).toContain('id="adminInstallForm"')
    expect(html).toContain('name="intent"')
    expect(html).toContain('value="install"')
    expect(html).toContain('name="csrf_token"')
    expect(html).toContain('value="test-csrf-token"')
    expect(html).toContain('站点名称')
    expect(html).toContain('id="install-title"')
    expect(html).toContain('name="title"')
    expect(html).toContain('昵称')
    expect(html).toContain('id="install-name"')
    expect(html).toContain('name="name"')
    expect(html).toContain('邮箱')
    expect(html).toContain('id="install-email"')
    expect(html).toContain('name="email"')
    expect(html).toContain('密码')
    expect(html).toContain('id="install-password"')
    expect(html).toContain('name="password"')
    expect(html).toContain('minLength="10"')
    expect(html).toContain('aria-label="显示密码"')
    expect(html).toContain('创建账号并开始写作')
    expect(html).not.toContain('备份文件')
    expect(html).not.toContain('恢复说明')
  })

  it('renders the 创建中… submit copy and disables inputs while a real form action is submitting', async () => {
    let resolveAction!: () => void
    const gate = new Promise<void>((resolve) => {
      resolveAction = resolve
    })
    const router = createMemoryRouter(
      [
        {
          path: '/setup',
          element: installForm(),
          action: async () => {
            await gate
            return null
          },
        },
      ],
      { initialEntries: ['/setup'] },
    )
    const { container, unmount } = render(wrapWithI18n(<RouterProvider router={router} />))
    fireEvent.submit(container.querySelector('form#adminInstallForm')!)

    await waitFor(() => {
      expect(container.innerHTML).toContain('创建中...')
      expect(container.querySelector('#install-title')?.hasAttribute('disabled')).toBe(true)
    })
    resolveAction()
    await waitFor(() => expect(router.state.navigation.state).toBe('idle'))
    unmount()
  })
})
