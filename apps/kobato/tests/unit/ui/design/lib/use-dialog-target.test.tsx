// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { useDialogTarget } from '@/ui/design/lib/use-dialog-target'

interface FakeEntity {
  id: string
  name: string
}

const A: FakeEntity = { id: 'a', name: 'A' }
const B: FakeEntity = { id: 'b', name: 'B' }
const B_CLONE: FakeEntity = { id: 'b', name: 'B-refetched' }

type Target = FakeEntity | null

interface FakeOptions {
  keyOf?: (entity: FakeEntity) => string | number
  seed?: (next: Target) => void
}

function renderTarget(target: Target, options: FakeOptions = {}) {
  return renderHook(({ next }: { next: Target }) => useDialogTarget(next, options), {
    initialProps: { next: target },
  })
}

describe('useDialogTarget', () => {
  it('is open for an entity and closed for null', () => {
    const { result, rerender } = renderTarget(A)
    expect(result.current.open).toBe(true)

    rerender({ next: null })
    expect(result.current.open).toBe(false)

    rerender({ next: B })
    expect(result.current.open).toBe(true)
  })

  it('seeds when the target identity changes and not on plain re-renders', () => {
    const seed = vi.fn()
    const { rerender } = renderTarget(A, { seed })

    expect(seed).not.toHaveBeenCalled()
    rerender({ next: A })
    expect(seed).not.toHaveBeenCalled()

    rerender({ next: B })
    expect(seed).toHaveBeenCalledTimes(1)
    expect(seed).toHaveBeenCalledWith(B)

    rerender({ next: null })
    expect(seed).toHaveBeenCalledTimes(2)
    expect(seed).toHaveBeenCalledWith(null)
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

  it('reports a numeric keyOf without colliding with the closed null', () => {
    interface NumberedEntity {
      id: number
      name: string
    }
    const seed = vi.fn()
    const { rerender } = renderHook(
      ({ next }: { next: NumberedEntity | null }) => useDialogTarget(next, { keyOf: (entity) => entity.id, seed }),
      { initialProps: { next: { id: 1, name: 'A' } } },
    )

    rerender({ next: { id: 1, name: 'A-refetched' } })
    expect(seed).not.toHaveBeenCalled()

    rerender({ next: { id: 2, name: 'B' } })
    expect(seed).toHaveBeenCalledTimes(1)
  })
})
