// @vitest-environment happy-dom

import type { LikeValidateOutput as ValidateLikeTokenOutput } from '@kobato/api/contracts/public/likes'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  validate: vi.fn<(input: unknown) => unknown>(),
  increase: vi.fn<(input: unknown) => unknown>(),
  decrease: vi.fn<(input: unknown) => unknown>(),
}))

const apiClientMod = await import('@kobato/sdk/browser/client')
vi.spyOn(apiClientMod, 'orpc', 'get').mockImplementation(() =>
  testFixture<never>({
    public: {
      likes: {
        validate: (input: unknown) => api.validate(input),
        increase: (input: unknown) => api.increase(input),
        decrease: (input: unknown) => api.decrease(input),
      },
    },
  }),
)

afterAll(() => {
  vi.restoreAllMocks()
})

const { LikeButton } = await import('@/ui/LikeActions')

vi.mock('@number-flow/react', () => ({
  default: ({ value }: { value: number }) => <span>{value}</span>,
}))

import { wrapWithI18n } from '@tests/utils/i18n-render'

const PERMALINK = '/posts/hello'
const TOKENS_KEY = 'like-tokens'

const store = new Map<string, string>()
const fakeLocalStorage = testFixture<Storage>({
  getItem(key: string) {
    return store.get(key) ?? null
  },
  setItem(key: string, value: string) {
    store.set(key, value)
  },
  removeItem(key: string) {
    store.delete(key)
  },
  clear() {
    store.clear()
  },
})
vi.stubGlobal('localStorage', fakeLocalStorage)

function readStoredTokens(): Record<string, string> {
  return testFixture<Record<string, string>>(JSON.parse(localStorage.getItem(TOKENS_KEY) ?? '{}'))
}

function renderButton(likes = 5) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  render(
    wrapWithI18n(
      <QueryClientProvider client={queryClient}>
        <LikeButton permalink={PERMALINK} commentKey="key-1" likes={likes} />
      </QueryClientProvider>,
    ),
  )
  return screen.getByRole('button', { name: '点赞' })
}

beforeEach(() => {
  api.validate.mockReset()
  api.increase.mockReset()
  api.decrease.mockReset()
  store.clear()
  vi.stubGlobal('localStorage', fakeLocalStorage)
  window.localStorage.clear()
})

describe('LikeButton validate sequencing', () => {
  it('discards a late invalid verdict that returns after the user liked — button and new token survive', async () => {
    localStorage.setItem(TOKENS_KEY, JSON.stringify({ [PERMALINK]: 'old-token' }))
    let resolveValidate!: (data: ValidateLikeTokenOutput) => void
    api.validate.mockImplementation(
      () =>
        new Promise<ValidateLikeTokenOutput>((resolve) => {
          resolveValidate = resolve
        }),
    )
    api.increase.mockResolvedValue({ key: 'key-1', likes: 6, token: 'new-token' })

    renderButton()
    await waitFor(() => expect(api.validate).toHaveBeenCalledWith({ key: 'key-1', token: 'old-token' }))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '点赞' }))
    })
    await waitFor(() => expect(screen.getByRole('button', { name: '取消点赞' }).dataset.liked).toBe('true'))
    expect(readStoredTokens()[PERMALINK]).toBe('new-token')

    await act(async () => {
      resolveValidate({ key: 'key-1', valid: false })
    })
    expect(screen.getByRole('button', { name: '取消点赞' }).dataset.liked).toBe('true')
    expect(readStoredTokens()[PERMALINK]).toBe('new-token')
  })

  it('applies the verdict when no interaction intervenes (valid)', async () => {
    localStorage.setItem(TOKENS_KEY, JSON.stringify({ [PERMALINK]: 'old-token' }))
    api.validate.mockResolvedValue({ key: 'key-1', valid: true })

    renderButton()
    await waitFor(() => expect(screen.getByRole('button', { name: '取消点赞' }).dataset.liked).toBe('true'))
    expect(readStoredTokens()[PERMALINK]).toBe('old-token')
  })

  it('applies the verdict when no interaction intervenes (invalid clears the stored token)', async () => {
    localStorage.setItem(TOKENS_KEY, JSON.stringify({ [PERMALINK]: 'old-token' }))
    api.validate.mockResolvedValue({ key: 'key-1', valid: false })

    renderButton()
    await waitFor(() => expect(readStoredTokens()[PERMALINK]).toBeUndefined())
    expect(screen.getByRole('button', { name: '点赞' }).dataset.liked).toBe('false')
  })

  it('rolls back the optimistic like when the increase request fails', async () => {
    api.increase.mockRejectedValue(new Error('network down'))
    renderButton(5)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '点赞' }))
    })

    await waitFor(() => expect(screen.getByRole('button', { name: '点赞' }).dataset.liked).toBe('false'))
    expect(readStoredTokens()[PERMALINK]).toBeUndefined()
    expect(readStoredTokens()['/posts/a']).toBeUndefined()
  })

  it('drops an in-flight increase response once the viewer navigates to another permalink', async () => {
    let resolveIncrease!: (data: { key: string; likes: number; token: string }) => void
    api.increase.mockImplementation(
      () =>
        new Promise<{ key: string; likes: number; token: string }>((resolve) => {
          resolveIncrease = resolve
        }),
    )
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
    })
    const { rerender } = render(
      wrapWithI18n(
        <QueryClientProvider client={queryClient}>
          <LikeButton permalink="/posts/a" commentKey="key-a" likes={5} />
        </QueryClientProvider>,
      ),
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '点赞' }))
    })
    await waitFor(() => expect(api.increase).toHaveBeenCalledTimes(1))

    rerender(
      wrapWithI18n(
        <QueryClientProvider client={queryClient}>
          <LikeButton permalink="/posts/b" commentKey="key-b" likes={12} />
        </QueryClientProvider>,
      ),
    )

    await act(async () => {
      resolveIncrease({ key: 'key-a', likes: 99, token: 'stale-token' })
    })

    expect(screen.getByRole('button').textContent).toContain('12')
    expect(readStoredTokens()[PERMALINK]).toBeUndefined()
    expect(readStoredTokens()['/posts/a']).toBeUndefined()
  })
})
