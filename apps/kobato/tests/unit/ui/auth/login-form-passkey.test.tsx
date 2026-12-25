// @vitest-environment happy-dom

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'
import { createMemoryRouter, RouterProvider, useActionData } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  startAuthentication: vi.fn(),
  cancelCeremony: vi.fn(),
}))

const { LoginForm } = await import('@/ui/auth/AdminCredentialsForm')

vi.mock('@simplewebauthn/browser', () => ({
  startAuthentication: mocks.startAuthentication,
  WebAuthnAbortService: { cancelCeremony: mocks.cancelCeremony },
}))

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { flushMacrotask } from '@kobato/test/flush-macrotask'
import { wrapWithI18n } from '@tests/utils/i18n-render'

let seam: StubbedKobato

function renderLoginForm(actionData?: { method: 'passkey' | 'password' }) {
  const routes = [
    {
      path: '*',
      element: <LoginForm isSubmitting={false} csrfToken="csrf" actionData={actionData ?? null} />,
    },
  ]
  const router = createMemoryRouter(routes, { initialEntries: ['/admin/signin?action=identify'] })
  return render(wrapWithI18n(<RouterProvider router={router} />))
}

function SigninRoute() {
  const actionData = testFixture<{ method: 'passkey' } | undefined>(useActionData())
  return <LoginForm isSubmitting={false} csrfToken="csrf" actionData={actionData ?? null} />
}

function renderLoginRoute() {
  const routes = [
    {
      path: '/admin/signin',
      action: () => ({ method: 'passkey' as const }),
      Component: SigninRoute,
    },
  ]
  const router = createMemoryRouter(routes, { initialEntries: ['/admin/signin'] })
  return render(wrapWithI18n(<RouterProvider router={router} />))
}

const verifyButton = () => screen.getByRole('button', { name: /Passkey 登陆/ })

describe('LoginForm passkey chain', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal(
      'PublicKeyCredential',
      class PublicKeyCredential {
        available = true
      },
    )
    seam = installStubKobato({
      'account.passkey.authBegin': () => ({
        options: { challenge: 'Y2hhbGxlbmdl', rpId: 'yufan.me', userVerification: 'required' },
      }),
    })
    mocks.startAuthentication.mockResolvedValue({ id: 'cred-1', type: 'public-key', response: {} })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('locks the email input, shows the passkey notice, and waits for a click', async () => {
    renderLoginForm({ method: 'passkey' })

    expect(screen.getByLabelText('邮箱')).toBeDisabled()
    expect(screen.getByText('此账号已启用 Passkey 验证，请点击上方按钮完成登陆。'))
    expect(verifyButton()).toBeInTheDocument()

    await act(async () => {
      await flushMacrotask()
    })
    expect(seam.callsFor('account.passkey.authBegin')).toHaveLength(0)
    expect(mocks.startAuthentication).not.toHaveBeenCalled()
  })

  it('submits the hidden form after a click-driven ceremony', async () => {
    const submitSpy = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(() => undefined)

    renderLoginForm({ method: 'passkey' })
    fireEvent.click(verifyButton())

    await waitFor(() => expect(seam.callsFor('account.passkey.authBegin')).toHaveLength(1))
    await waitFor(() => expect(mocks.startAuthentication).toHaveBeenCalled())
    await waitFor(() => expect(submitSpy).toHaveBeenCalled())

    const form = testFixture<HTMLFormElement | undefined>(submitSpy.mock.instances[0])
    expect(form).toBeDefined()
    expect(form!.querySelector('input[name="passkey_response"]')).not.toBeNull()
    const challengeInput = form!.querySelector('input[name="passkey_challenge"]')
    expect(challengeInput).not.toBeNull()
    expect(testFixture<HTMLInputElement>(challengeInput).value).toBe('Y2hhbGxlbmdl')

    submitSpy.mockRestore()
  })

  it('walks the production path: email → identify action → passkey step → click → hidden submit', async () => {
    const submitSpy = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(() => undefined)

    renderLoginRoute()

    fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'admin@yufan.me' } })
    fireEvent.submit(screen.getByLabelText('邮箱').closest('form')!)

    await waitFor(() => expect(verifyButton()).toBeInTheDocument())
    await act(async () => {
      await flushMacrotask()
    })
    expect(seam.callsFor('account.passkey.authBegin')).toHaveLength(0)

    fireEvent.click(verifyButton())

    await waitFor(() => expect(seam.callsFor('account.passkey.authBegin')).toEqual([{ email: 'admin@yufan.me' }]))
    await waitFor(() => expect(mocks.startAuthentication).toHaveBeenCalled())
    await waitFor(() => expect(submitSpy).toHaveBeenCalled())

    submitSpy.mockRestore()
  })

  it('surfaces a ceremony rejection as a visible error and offers retry', async () => {
    vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(() => undefined)
    mocks.startAuthentication.mockRejectedValue(new DOMException('cancelled', 'NotAllowedError'))

    renderLoginForm({ method: 'passkey' })
    fireEvent.click(verifyButton())

    await waitFor(() => {
      expect(document.querySelector('[role="alert"]')?.textContent).toContain('Passkey 验证被取消或超时。')
    })
    expect(verifyButton()).toBeEnabled()
    expect(verifyButton().textContent).toContain('重试 Passkey 登陆')
  })

  it('times out a hung ceremony: error shown, prompt cancelled, no submit', async () => {
    vi.useFakeTimers()
    const submitSpy = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(() => undefined)
    mocks.startAuthentication.mockReturnValue(new Promise(() => undefined))

    renderLoginForm({ method: 'passkey' })
    fireEvent.click(verifyButton())
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(mocks.startAuthentication).toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000)
    })

    expect(mocks.cancelCeremony).toHaveBeenCalled()
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('Passkey 验证超时')
    expect(submitSpy).not.toHaveBeenCalled()
    expect(verifyButton()).toBeEnabled()

    submitSpy.mockRestore()
  })

  it('ignores a ceremony that completes after the timeout retired it', async () => {
    vi.useFakeTimers()
    const submitSpy = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(() => undefined)
    let resolveCeremony: (value: unknown) => void = () => undefined
    mocks.startAuthentication.mockReturnValue(
      new Promise((resolve) => {
        resolveCeremony = resolve
      }),
    )

    renderLoginForm({ method: 'passkey' })
    fireEvent.click(verifyButton())
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000)
    })
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('Passkey 验证超时')

    resolveCeremony({ id: 'cred-1', type: 'public-key', response: {} })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(submitSpy).not.toHaveBeenCalled()
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('Passkey 验证超时')

    submitSpy.mockRestore()
  })

  it('recovers via retry after a timeout', async () => {
    vi.useFakeTimers()
    const submitSpy = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(() => undefined)
    mocks.startAuthentication.mockReturnValueOnce(new Promise(() => undefined))

    renderLoginForm({ method: 'passkey' })
    fireEvent.click(verifyButton())
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000)
    })
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('Passkey 验证超时')

    fireEvent.click(verifyButton())
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(mocks.startAuthentication).toHaveBeenCalledTimes(2)
    expect(submitSpy).toHaveBeenCalled()

    submitSpy.mockRestore()
  })

  it('cancels the ceremony when the user leaves the passkey step', async () => {
    const submitSpy = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(() => undefined)
    mocks.startAuthentication.mockReturnValue(new Promise(() => undefined))

    renderLoginForm({ method: 'passkey' })
    fireEvent.click(verifyButton())
    await waitFor(() => expect(mocks.startAuthentication).toHaveBeenCalled())

    fireEvent.click(screen.getByRole('button', { name: '更换邮箱' }))

    expect(mocks.cancelCeremony).toHaveBeenCalled()
    expect(submitSpy).not.toHaveBeenCalled()

    submitSpy.mockRestore()
  })

  it('renders the account-recovery escape hatch', () => {
    renderLoginForm({ method: 'passkey' })

    const link = screen.getByRole('link', { name: '通过邮箱重置密码' })
    expect(link).toHaveAttribute('href', '/admin/signin?action=lostpassword')
  })
})
