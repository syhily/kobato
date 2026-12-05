import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'

import { flushMacrotask } from '@kobato/test/flush-macrotask'
import { ORPCError } from '@orpc/server'
import { act, renderHook, waitFor } from '@testing-library/react'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { describe, expect, it } from 'vitest'

// @vitest-environment happy-dom
import { useCommentPreview } from '@/ui/design/lib/use-comment-preview'

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  let reject: (error: unknown) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : ''
}

describe('comment/use-comment-preview', () => {
  it('does not fetch before refresh is called', async () => {
    const stub = installStubKobato({ 'public.comments.preview': () => ({ content: '' }) })
    renderHook(() => useCommentPreview('**hello**'))
    await act(async () => {
      await flushMacrotask()
    })
    expect(stub.callsFor('public.comments.preview')).toHaveLength(0)
  })

  it('resolves the rendered content after refresh', async () => {
    const stub = installStubKobato({ 'public.comments.preview': () => ({ content: '<p><strong>hello</strong></p>' }) })
    const { result } = renderHook(() => useCommentPreview('**hello**'))
    act(() => {
      result.current.refresh()
    })
    expect(result.current.isPending).toBe(true)
    await waitFor(() => expect(result.current.content).toBe('<p><strong>hello</strong></p>'))
    expect(result.current.isPending).toBe(false)
    expect(stub.callsFor('public.comments.preview')).toEqual([{ body: '**hello**' }])
  })

  it('ignores a stale answer superseded by a newer refresh', async () => {
    const first = deferred<{ content: string }>()
    const second = deferred<{ content: string }>()
    const pending = [first.promise, second.promise]
    installStubKobato({
      'public.comments.preview': () => {
        const next = pending.shift()
        if (next === undefined) {
          throw new Error('no queued preview')
        }
        return next
      },
    })
    const { result } = renderHook(() => useCommentPreview('one'))
    act(() => {
      result.current.refresh()
      result.current.refresh()
    })
    await act(async () => {
      second.resolve({ content: '<p>two</p>' })
      await second.promise
    })
    await act(async () => {
      first.resolve({ content: '<p>one</p>' })
      await first.promise
    })
    expect(result.current.content).toBe('<p>two</p>')
  })

  it('surfaces the rejection as the error state', async () => {
    const descriptor: ErrorMessageDescriptor = {
      messageKey: 'error.api.rateLimited',
      fallbackMessage: 'rate limited',
    }
    installStubKobato({
      'public.comments.preview': () => {
        throw new ORPCError('TOO_MANY_REQUESTS', { message: 'rate limited', data: { descriptor } })
      },
    })
    const { result } = renderHook(() => useCommentPreview('hello'))
    act(() => {
      result.current.refresh()
    })
    await waitFor(() => expect(result.current.error).toBeInstanceOf(ORPCError))
    expect(result.current.error).toMatchObject({ code: 'TOO_MANY_REQUESTS' })
    expect(errorMessageOf(result.current.error)).toBe('rate limited')
    expect(result.current.isPending).toBe(false)
    expect(result.current.content).toBeNull()
  })
})
