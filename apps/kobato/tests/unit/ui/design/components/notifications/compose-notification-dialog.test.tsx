// @vitest-environment happy-dom

import type { AdminUserDto } from '@kobato/api/contracts/admin/users'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { ReactElement, ReactNode } from 'react'

import { ORPCError } from '@orpc/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { beforeEach, describe, expect, it } from 'vitest'

import { ComposeNotificationDialog } from '@/ui/design/components/notifications/ComposeNotificationDialog'

let userSearch: { users: AdminUserDto[]; total: number }
let userSearchFailure: string | null

function render(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return rtlRender(ui, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{wrapWithI18n(children)}</QueryClientProvider>
    ),
  })
}

function makeUser(overrides: Partial<AdminUserDto> = {}): AdminUserDto {
  return {
    id: '7',
    name: '小明',
    email: 'ming@example.com',
    link: null,
    badgeName: null,
    badgeColor: null,
    badgeTextColor: null,
    role: 'visitor',
    isMuted: false,
    emailVerified: true,
    createdAt: new Date('2026-11-01T00:00:00Z').toISOString(),
    deletedAt: null,
    commentCount: 0,
    pendingCount: 0,
    lastCommentAt: null,
    passkeyCount: 0,
    loginMethod: 'password',
    ...overrides,
  }
}

function openDialog() {
  return installStubKobato({
    'admin.users.list': () => {
      if (userSearchFailure !== null) {
        const descriptor: ErrorMessageDescriptor = {
          messageKey: 'error.api.serviceUnavailable',
          fallbackMessage: userSearchFailure,
        }
        throw new ORPCError('SERVICE_UNAVAILABLE', { message: userSearchFailure, data: { descriptor } })
      }
      return userSearch
    },
    'admin.notifications.sendDirect': () => ({ id: 'n1' }),
    'admin.notifications.sendBroadcast': () => ({ id: 'n1' }),
  })
}

beforeEach(() => {
  userSearch = { users: [], total: 0 }
  userSearchFailure = null
})

function fill(title: string, body: string) {
  fireEvent.change(screen.getByLabelText('标题'), { target: { value: title } })
  fireEvent.change(screen.getByLabelText('内容'), { target: { value: body } })
}

describe('ui/shared/notifications/ComposeNotificationDialog', () => {
  it('defaults to broadcast mode and reveals the recipient picker in direct mode', () => {
    openDialog()
    render(<ComposeNotificationDialog open onOpenChange={() => undefined} />)

    expect(screen.getByLabelText('允许回复')).toBeTruthy()
    expect(screen.queryByLabelText('收件人')).toBeNull()

    fireEvent.click(screen.getByRole('tab', { name: '私信' }))
    expect(screen.getByLabelText('收件人')).toBeTruthy()
    expect(screen.queryByLabelText('允许回复')).toBeNull()
  })

  it('gates the submit button on title and body', () => {
    openDialog()
    render(<ComposeNotificationDialog open onOpenChange={() => undefined} />)
    const submit = screen.getByRole('button', { name: '发布公告' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)

    fill('系统维护', '')
    expect(submit.disabled).toBe(true)

    fill('系统维护', '今晚 24 点例行维护')
    expect(submit.disabled).toBe(false)
  })

  it('keeps the direct submit disabled without a recipient', () => {
    const stub = openDialog()
    render(<ComposeNotificationDialog open onOpenChange={() => undefined} />)
    fireEvent.click(screen.getByRole('tab', { name: '私信' }))
    fill('你好', '在吗')

    const submit = screen.getByRole('button', { name: '发送私信' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    fireEvent.click(submit)
    expect(stub.callsFor('admin.notifications.sendDirect')).toHaveLength(0)
  })

  it('sends a direct message to the picked recipient', async () => {
    const stub = openDialog()
    userSearch = { users: [makeUser()], total: 1 }
    render(<ComposeNotificationDialog open onOpenChange={() => undefined} />)
    fireEvent.click(screen.getByRole('tab', { name: '私信' }))
    await screen.findByText('小明')
    fireEvent.click(screen.getByText('小明'))
    fill('合作邀请', '有兴趣吗')

    fireEvent.click(screen.getByRole('button', { name: '发送私信' }))

    await waitFor(() =>
      expect(stub.callsFor('admin.notifications.sendDirect')).toEqual([
        { userId: '7', title: '合作邀请', body: '有兴趣吗' },
      ]),
    )
  })

  it('sends the debounced keyword to the recipient search', async () => {
    const stub = openDialog()
    render(<ComposeNotificationDialog open onOpenChange={() => undefined} />)
    fireEvent.click(screen.getByRole('tab', { name: '私信' }))

    fireEvent.change(screen.getByLabelText('收件人'), { target: { value: '小明' } })

    await waitFor(() => {
      expect(stub.callsFor('admin.users.list').at(-1)).toEqual({ q: '小明', limit: 8, offset: 0 })
    })
  })

  it('clears the keyword from the recipient search when the input is emptied', async () => {
    const stub = openDialog()
    render(<ComposeNotificationDialog open onOpenChange={() => undefined} />)
    fireEvent.click(screen.getByRole('tab', { name: '私信' }))

    const input = screen.getByLabelText('收件人')
    fireEvent.change(input, { target: { value: '小明' } })
    await waitFor(() => {
      expect(stub.callsFor('admin.users.list').at(-1)).toEqual({ q: '小明', limit: 8, offset: 0 })
    })

    fireEvent.change(input, { target: { value: '' } })
    await waitFor(() => {
      expect(stub.callsFor('admin.users.list').at(-1)).toEqual({ q: undefined, limit: 8, offset: 0 })
    })
  })

  it('resets to broadcast mode after a successful direct send', async () => {
    const stub = openDialog()
    userSearch = { users: [makeUser()], total: 1 }
    render(<ComposeNotificationDialog open onOpenChange={() => undefined} />)
    fireEvent.click(screen.getByRole('tab', { name: '私信' }))
    expect(screen.getByLabelText('收件人')).toBeTruthy()
    await screen.findByText('小明')
    fireEvent.click(screen.getByText('小明'))
    fill('合作邀请', '有兴趣吗')

    fireEvent.click(screen.getByRole('button', { name: '发送私信' }))

    await waitFor(() => expect(screen.getByLabelText('允许回复')).toBeTruthy())
    await waitFor(() => expect(screen.queryByLabelText('收件人')).toBeNull())
    expect(stub.callsFor('admin.notifications.sendDirect')).toEqual([
      { userId: '7', title: '合作邀请', body: '有兴趣吗' },
    ])
  })

  it('shows a retry message when the recipient search fails', async () => {
    openDialog()
    userSearchFailure = 'search down'
    render(<ComposeNotificationDialog open onOpenChange={() => undefined} />)
    fireEvent.click(screen.getByRole('tab', { name: '私信' }))

    await screen.findByText('搜索失败，请重试')
    expect(screen.queryByText('没有匹配的用户')).toBeNull()
  })
})
