import { afterEach, describe, expect, it, vi } from 'vitest'

async function load() {
  return import('../../../../src/infra/test-state')
}

describe('infra/test-state', () => {
  afterEach(() => {
    vi.resetModules()
  })

  it('an empty registry turns the door into a no-op', async () => {
    const { resetProductStateForTests } = await load()

    expect(() => resetProductStateForTests()).not.toThrow()
  })

  it('registration is idempotent by function identity and the door runs resets in registration order', async () => {
    const { registerProductStateReset, resetProductStateForTests } = await load()
    const order: string[] = []
    const first = (): void => {
      order.push('first')
    }
    const second = vi.fn((): void => {
      order.push('second')
    })

    registerProductStateReset(first)
    registerProductStateReset(second)
    registerProductStateReset(first)
    registerProductStateReset(second)

    resetProductStateForTests()

    expect(order).toEqual(['first', 'second'])
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('a throwing reset never blocks the resets registered after it', async () => {
    const { registerProductStateReset, resetProductStateForTests } = await load()
    const survivor = vi.fn()

    registerProductStateReset(() => {
      throw new Error('reset exploded')
    })
    registerProductStateReset(survivor)

    expect(() => resetProductStateForTests()).not.toThrow()
    expect(survivor).toHaveBeenCalledTimes(1)
  })
})
