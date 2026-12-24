import { describe, expect, it } from 'vitest'

import { isRecord } from '../../../src/floor/utils/type-guards'

describe('floor/utils/type-guards — isRecord', () => {
  it('accepts plain objects, null-prototype objects, and class instances such as Error', () => {
    expect(isRecord({})).toBe(true)
    expect(isRecord({ a: 1 })).toBe(true)
    expect(isRecord(Object.create(null))).toBe(true)
    expect(isRecord(new Error('tus failure'))).toBe(true)
  })

  it('accepts objects created in another realm (VM contexts, iframes, workers)', () => {
    const crossRealm: unknown = structuredClone({ nested: { ok: true } })
    expect(isRecord(crossRealm)).toBe(true)
    if (isRecord(crossRealm)) {
      expect(isRecord(crossRealm.nested)).toBe(true)
    }
  })

  it('rejects null, undefined, primitives, and arrays', () => {
    expect(isRecord(null)).toBe(false)
    expect(isRecord(undefined)).toBe(false)
    expect(isRecord(0)).toBe(false)
    expect(isRecord('str')).toBe(false)
    expect(isRecord(true)).toBe(false)
    expect(isRecord([])).toBe(false)
    expect(isRecord([1, 2])).toBe(false)
  })
})
