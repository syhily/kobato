// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { useEditDialogTarget } from '@/ui/design/lib/use-edit-dialog-target'

interface FakeEntity {
  id: string
  name: string
}

const A: FakeEntity = { id: 'a', name: 'A' }
const B: FakeEntity = { id: 'b', name: 'B' }
const B_CLONE: FakeEntity = { id: 'b', name: 'B-refetched' }

type Target = FakeEntity | null | undefined

interface FakeOptions {
  keyOf?: (entity: FakeEntity) => string | number
  seed?: (next: Target) => void
  onSaved?: (saved: FakeEntity) => void
}

function renderTarget(target: Target, options: FakeOptions = {}) {
  return renderHook(({ next }: { next: Target }) => useEditDialogTarget(next, options), {
    initialProps: { next: target },
  })
}

describe('useEditDialogTarget', () => {
  it('derives open and isEditing from the tri-state target', () => {
    const { result, rerender } = renderTarget(undefined)
    expect(result.current.open).toBe(false)
    expect(result.current.isEditing).toBe(false)

    rerender({ next: null })
    expect(result.current.open).toBe(true)
    expect(result.current.isEditing).toBe(false)

    rerender({ next: A })
    expect(result.current.open).toBe(true)
    expect(result.current.isEditing).toBe(true)

    rerender({ next: undefined })
    expect(result.current.open).toBe(false)
    expect(result.current.isEditing).toBe(false)
  })

  it('seeds when the target identity changes, hands close to the seed, and skips plain re-renders', () => {
    const seed = vi.fn()
    const { rerender } = renderTarget(A, { seed })

    expect(seed).not.toHaveBeenCalled()
    rerender({ next: A })
    expect(seed).not.toHaveBeenCalled()

    rerender({ next: B })
    expect(seed).toHaveBeenCalledTimes(1)
    expect(seed).toHaveBeenCalledWith(B)

    rerender({ next: undefined })
    expect(seed).toHaveBeenCalledTimes(2)
    expect(seed).toHaveBeenCalledWith(undefined)
  })

  it('seeds null when entering create mode from closed, and hands the close to the seed', () => {
    const seed = vi.fn()
    const { rerender } = renderTarget(undefined, { seed })

    rerender({ next: null })
    expect(seed).toHaveBeenCalledTimes(1)
    expect(seed).toHaveBeenCalledWith(null)

    rerender({ next: undefined })
    expect(seed).toHaveBeenCalledTimes(2)
    expect(seed).toHaveBeenCalledWith(undefined)
  })

  it('seeds through keyOf so a re-fetched row with the same id keeps the draft', () => {
    const seed = vi.fn()
    const { rerender } = renderTarget(B, { keyOf: (entity) => entity.id, seed })

    rerender({ next: B_CLONE })
    expect(seed).not.toHaveBeenCalled()

    rerender({ next: A })
    expect(seed).toHaveBeenCalledWith(A)
    expect(seed).toHaveBeenCalledTimes(1)
  })

  it('reports the inline error through fail and clears it on complete', () => {
    const onSaved = vi.fn()
    const { result } = renderTarget(A, { onSaved })

    expect(result.current.errorMessage).toBe(null)
    act(() => {
      result.current.fail('slug 已被占用')
    })
    expect(result.current.errorMessage).toBe('slug 已被占用')

    act(() => {
      result.current.complete(A)
    })
    expect(result.current.errorMessage).toBe(null)
    expect(onSaved).toHaveBeenCalledWith(A)
  })

  it('clears the inline error before onSaved runs when complete saves', () => {
    const onSaved = vi.fn(() => {
      view.result.current.fail('保存后又失败')
    })
    const view = renderTarget(A, { onSaved })

    act(() => {
      view.result.current.fail('boom')
    })
    expect(view.result.current.errorMessage).toBe('boom')

    act(() => {
      view.result.current.complete(A)
    })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(view.result.current.errorMessage).toBe('保存后又失败')
  })

  it('clears the inline error when the target changes', () => {
    const { result, rerender } = renderTarget(A, {})

    act(() => {
      result.current.fail('boom')
    })
    expect(result.current.errorMessage).toBe('boom')

    rerender({ next: B })
    expect(result.current.errorMessage).toBe(null)
  })

  it('completes without a saved payload when the hook defaults TSaved to void', () => {
    const onSaved = vi.fn()
    const { result } = renderHook(
      ({ next }: { next: Target }) =>
        useEditDialogTarget(next, {
          onSaved: () => {
            onSaved()
          },
        }),
      { initialProps: { next: null } },
    )

    act(() => {
      result.current.complete()
    })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(result.current.errorMessage).toBe(null)
  })
})
