import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// @vitest-environment happy-dom
import { useCommentPreview } from '@/ui/design/lib/use-comment-preview'

const previewCall = vi.hoisted(() => ({ fn: vi.fn() }))

vi.mock('@kobato/sdk/browser/client', () => ({
  orpc: { public: { comments: { preview: previewCall.fn } } },
}))

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  let reject: (error: unknown) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('comment/use-comment-preview', () => {
  beforeEach(() => {
    previewCall.fn.mockReset()
  })

  it('does not fetch before refresh is called', () => {
    renderHook(() => useCommentPreview('**hello**'))
    expect(previewCall.fn).not.toHaveBeenCalled()
  })

  it('resolves the rendered content after refresh', async () => {
    previewCall.fn.mockResolvedValue({ content: '<p><strong>hello</strong></p>' })
    const { result } = renderHook(() => useCommentPreview('**hello**'))
    act(() => {
      result.current.refresh()
    })
    expect(result.current.isPending).toBe(true)
    await waitFor(() => expect(result.current.content).toBe('<p><strong>hello</strong></p>'))
    expect(result.current.isPending).toBe(false)
    expect(previewCall.fn).toHaveBeenCalledWith({ body: '**hello**' })
  })

  it('ignores a stale answer superseded by a newer refresh', async () => {
    const first = deferred<{ content: string }>()
    const second = deferred<{ content: string }>()
    previewCall.fn.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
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
    const failure = new Error('rate limited')
    previewCall.fn.mockRejectedValue(failure)
    const { result } = renderHook(() => useCommentPreview('hello'))
    act(() => {
      result.current.refresh()
    })
    await waitFor(() => expect(result.current.error).toBe(failure))
    expect(result.current.isPending).toBe(false)
    expect(result.current.content).toBeNull()
  })
})
