import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { createInflight } from '@kobato/server/infra/cache/inflight'
import { describe, expect, it } from 'vitest'
import z from 'zod'

const zodSchema1 = z.number()
const zodSchema2 = verbatimStringSchema

describe('infra/cache/inflight — createInflight', () => {
  it('dedupes concurrent calls for the same key into a single promise', async () => {
    const inflight = createInflight()
    let runs = 0
    let resolveLoader: ((value: number) => void) | undefined
    const loader = () =>
      new Promise<number>((resolve) => {
        runs += 1
        resolveLoader = resolve
      })

    const a = inflight.run('k', loader, zodSchema1)
    const b = inflight.run('k', loader, zodSchema1)
    expect(runs).toBe(1)
    expect(inflight.size()).toBe(1)

    resolveLoader!(42)
    await Promise.all([a, b])
    expect(runs).toBe(1)
    expect(await a).toBe(42)
    expect(await b).toBe(42)
  })

  it('releases the entry once the underlying promise settles', async () => {
    const inflight = createInflight()
    const result = inflight.run('k', () => Promise.resolve(7), zodSchema1)
    expect(inflight.size()).toBe(1)
    await result
    expect(inflight.size()).toBe(0)
  })

  it('releases the entry on rejection too (no permanent stickiness)', async () => {
    const inflight = createInflight()
    const failing = inflight.run('k', () => Promise.reject(new Error('boom')), zodSchema1)
    await expect(failing).rejects.toThrow('boom')
    expect(inflight.size()).toBe(0)
  })

  it('treats different keys as independent', async () => {
    const inflight = createInflight()
    let aRuns = 0
    let bRuns = 0
    await Promise.all([
      inflight.run(
        'a',
        async () => {
          aRuns += 1
          return 'A'
        },
        zodSchema2.trim(),
      ),
      inflight.run(
        'b',
        async () => {
          bRuns += 1
          return 'B'
        },
        zodSchema2.trim(),
      ),
    ])
    expect(aRuns).toBe(1)
    expect(bRuns).toBe(1)
  })
})
