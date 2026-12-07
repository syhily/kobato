// @vitest-environment happy-dom

import type { ReactElement } from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'

function renderUi(ui: ReactElement) {
  return render(wrapWithI18n(ui))
}
import type { MailLoaderShape } from '@kobato/api/floor/settings/sections/mail'

import { projectMailForAdmin } from '@kobato/api/floor/settings/projection'
import { mailDefaults } from '@kobato/api/floor/settings/sections/mail'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { BlogSettingsProvider } from '@kobato/sdk/document/blog-settings-context'
import { installSettingsUpdateStub, type SettingsUpdateStub } from '@tests/utils/stub-settings-update'
import { beforeEach, describe, expect, it } from 'vitest'

import { MailForm } from '@/ui/settings/mail/MailForm'

function renderMailForm(mail: MailLoaderShape) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return renderUi(
    <QueryClientProvider client={queryClient}>
      <BlogSettingsProvider value={TEST_BLOG_SETTINGS_BUNDLE}>
        <MailForm mail={mail} />
      </BlogSettingsProvider>
    </QueryClientProvider>,
  )
}

describe('ui/admin/settings/mail/MailForm — provider switch', () => {
  let stub: SettingsUpdateStub

  beforeEach(() => {
    stub = installSettingsUpdateStub()
  })

  it('flips the config card and test-send readiness to the saved provider immediately', async () => {
    const mail = projectMailForAdmin({
      mail: {
        ...mailDefaults.mail,
        transport: 'mailgun',
        mailgunDomain: 'mg.example.com',
        mailgunApiKey: 'mg-secret-key',
      },
    })
    const savedSection = projectMailForAdmin({
      mail: { ...mailDefaults.mail, transport: 'smtp' },
    })
    stub.respond(() => ({ warnings: [], section: savedSection }))

    renderMailForm(mail)
    expect(screen.getByRole('heading', { name: 'Mailgun 配置' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /测试发送/ })).toBeEnabled()

    fireEvent.click(screen.getByRole('combobox'))
    const option = await screen.findByRole('option', { name: 'SMTP' })
    fireEvent.pointerDown(option)
    fireEvent.click(option)

    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({ section: 'mail', payload: { mail: { transport: 'smtp' } } })

    await waitFor(() => expect(screen.getByRole('heading', { name: 'SMTP 配置' })).toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: 'Mailgun 配置' })).not.toBeInTheDocument()
    const sendButton = screen.getByRole('button', { name: /测试发送/ })
    expect(sendButton).toBeDisabled()
    expect(sendButton).toHaveAttribute('title', '请先填入并保存 SMTP 服务器地址、用户名、密码和发件人邮箱')
  })
})
