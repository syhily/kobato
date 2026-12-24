import { describe, expect, it, vi } from 'vitest'

import { createPromiseMemo } from '../../../../src/infra/memo'

describe('createPromiseMemo', () => {
  it('memoizes the resolved value and runs the loader once', async () => {
    const loader = vi.fn(() => Promise.resolve(42))
    const memo = createPromiseMemo(loader)

    expect(await memo()).toBe(42)
    expect(await memo()).toBe(42)
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('shares one in-flight promise across concurrent callers', async () => {
    let resolveLoader!: (value: string) => void
    const loader = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveLoader = resolve
        }),
    )
    const memo = createPromiseMemo(loader)

    const first = memo()
    const second = memo()
    expect(first).toBe(second)
    expect(loader).toHaveBeenCalledTimes(1)

    resolveLoader('x')
    await expect(first).resolves.toBe('x')
    await expect(second).resolves.toBe('x')
  })

  it('does not cache a rejection; the next call retries', async () => {
    let attempt = 0
    const loader = vi.fn(() => {
      attempt += 1
      return attempt === 1 ? Promise.reject(new Error('boom')) : Promise.resolve(attempt)
    })
    const memo = createPromiseMemo(loader)

    await expect(memo()).rejects.toThrow('boom')
    expect(await memo()).toBe(2)
    expect(loader).toHaveBeenCalledTimes(2)

    expect(await memo()).toBe(2)
    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('shares a rejection with concurrent callers, then retries on the next call', async () => {
    const loader = vi.fn(() => Promise.reject(new Error('nope')))
    const memo = createPromiseMemo(loader)

    await expect(Promise.all([memo(), memo()])).rejects.toThrow('nope')
    expect(loader).toHaveBeenCalledTimes(1)

    await expect(memo()).rejects.toThrow('nope')
    expect(loader).toHaveBeenCalledTimes(2)
  })
})
