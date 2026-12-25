// @vitest-environment happy-dom
import { makeAdminCategory, makeAdminFriend, makeAdminTag } from '@kobato/api/tests/utils/catalog'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { act, render } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { clearTestToasts, toastSnapshots } from '@tests/utils/toast-probe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface CapturedMutationOptions {
  onSuccess?: (data: unknown, variables: unknown, context: unknown) => unknown
  onError?: (error: unknown, variables: unknown, context: unknown) => unknown
}

const harness = vi.hoisted(() => {
  const captured: {
    onSuccess?: (data: unknown, variables: unknown, context: unknown) => unknown
    onError?: (error: unknown, variables: unknown, context: unknown) => unknown
  }[] = []
  return { captured, invalidateQueries: vi.fn() }
})

vi.mock('@tanstack/react-query', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-query')>('@tanstack/react-query')
  return {
    ...actual,
    useMutation: (options: CapturedMutationOptions) => {
      harness.captured.push(options)
      return {
        mutate: vi.fn(),
        mutateAsync: vi.fn(),
        isPending: false,
        isError: false,
        isSuccess: false,
        error: null,
        data: undefined,
      }
    },
    useQueryClient: () => ({
      invalidateQueries: harness.invalidateQueries,
      setQueryData: vi.fn(),
      removeQueries: vi.fn(),
    }),
    useQuery: () => ({
      data: undefined,
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }),
  }
})

const { EditTagDialog } = await import('@/ui/tags/EditTagDialog')
const { EditCategoryDialog } = await import('@/ui/categories/EditCategoryDialog')
const { EditFriendDialog } = await import('@/ui/friends/EditFriendDialog')

function lastOptions(): CapturedMutationOptions {
  const options = harness.captured.at(-1)
  if (!options) {
    throw new Error('no mutation captured')
  }
  return options
}

beforeEach(() => {
  harness.captured.length = 0
  harness.invalidateQueries.mockClear()
  clearTestToasts()
})

describe('forms dialogs — save, toast, then hand off to onSaved', () => {
  it('EditTagDialog toasts 标签已保存, invalidates the tags list, then closes with the saved tag', () => {
    const tag = makeAdminTag({ id: 't1' })
    let toastCountWhenSaved = 0
    const onSaved = vi.fn(() => {
      toastCountWhenSaved = toastSnapshots('success').length
    })
    render(wrapWithI18n(<EditTagDialog tag={tag} onClose={() => undefined} onSaved={onSaved} />))

    act(() => {
      lastOptions().onSuccess?.({ tag }, {}, undefined)
    })
    expect(toastSnapshots('success')).toContainEqual(expect.objectContaining({ title: '标签已保存' }))
    expect(harness.invalidateQueries).toHaveBeenCalledWith({ queryKey: orpcQuery.admin.tags.list.key() })
    expect(onSaved).toHaveBeenCalledWith(tag)
    expect(toastCountWhenSaved).toBe(1)

    act(() => {
      lastOptions().onError?.(new Error('slug 已被占用'), {}, undefined)
    })
    expect(document.body.textContent).toContain('slug 已被占用')
  })

  it('EditCategoryDialog toasts 分类已保存 and then closes with the saved category', () => {
    const category = makeAdminCategory({ id: 'c1' })
    let toastCountWhenSaved = 0
    const onSaved = vi.fn(() => {
      toastCountWhenSaved = toastSnapshots('success').length
    })
    render(wrapWithI18n(<EditCategoryDialog category={category} onClose={() => undefined} onSaved={onSaved} />))

    act(() => {
      lastOptions().onSuccess?.({ category }, {}, undefined)
    })
    expect(toastSnapshots('success')).toContainEqual(expect.objectContaining({ title: '分类已保存' }))
    expect(onSaved).toHaveBeenCalledWith(category)
    expect(toastCountWhenSaved).toBe(1)
    expect(harness.invalidateQueries).not.toHaveBeenCalled()
  })

  it('EditFriendDialog toasts 友链已保存 and then closes with the saved friend', () => {
    const friend = makeAdminFriend({ id: 'f1' })
    let toastCountWhenSaved = 0
    const onSaved = vi.fn(() => {
      toastCountWhenSaved = toastSnapshots('success').length
    })
    render(wrapWithI18n(<EditFriendDialog friend={friend} onClose={() => undefined} onSaved={onSaved} />))

    act(() => {
      lastOptions().onSuccess?.({ friend }, {}, undefined)
    })
    expect(toastSnapshots('success')).toContainEqual(expect.objectContaining({ title: '友链已保存' }))
    expect(onSaved).toHaveBeenCalledWith(friend)
    expect(toastCountWhenSaved).toBe(1)
    expect(harness.invalidateQueries).not.toHaveBeenCalled()
  })
})
