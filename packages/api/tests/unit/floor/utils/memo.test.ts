import { describe, expect, it } from 'vitest'

import { createBoundedMap } from '../../../../src/floor/utils/memo'

describe('createBoundedMap', () => {
  it('stores and retrieves entries up to the cap', () => {
    const map = createBoundedMap<string, number>(2)
    map.set('a', 1)
    map.set('b', 2)

    expect(map.size).toBe(2)
    expect(map.get('a')).toBe(1)
    expect(map.get('b')).toBe(2)
  })

  it('evicts the oldest entry (FIFO) when inserting past the cap', () => {
    const map = createBoundedMap<string, number>(2)
    map.set('a', 1)
    map.set('b', 2)
    map.set('c', 3)

    expect(map.has('a')).toBe(false)
    expect(map.get('b')).toBe(2)
    expect(map.get('c')).toBe(3)
    expect(map.size).toBe(2)
  })

  it('evicts in insertion order across successive overflows', () => {
    const map = createBoundedMap<number, string>(3)
    for (let i = 0; i < 6; i++) {
      map.set(i, `v${i}`)
    }

    expect([...map.keys()]).toEqual([3, 4, 5])
  })

  it('re-setting an existing key updates in place without eviction', () => {
    const map = createBoundedMap<string, number>(2)
    map.set('a', 1)
    map.set('b', 2)
    map.set('a', 10)

    expect(map.get('a')).toBe(10)
    expect(map.has('b')).toBe(true)
    expect([...map.keys()]).toEqual(['a', 'b'])
    expect(map.size).toBe(2)
  })

  it('supports delete and key iteration', () => {
    const map = createBoundedMap<string, number>(4)
    map.set('a', 1)
    map.set('b', 2)

    expect(map.delete('a')).toBe(true)
    expect(map.get('a')).toBeUndefined()
    expect([...map.keys()]).toEqual(['b'])
  })
})
