import { describe, expect, it } from 'vitest'

import {
  fromKeyValues,
  isDefined,
  isNonEmptyArray,
  isRecord,
  typedEntries,
  typedKeys,
} from '../../../src/floor/utils/type-guards'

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

describe('type-guards', () => {
  it('isRecord accepts plain objects and rejects null, arrays, and primitives', () => {
    expect(isRecord({ a: 1 })).toBe(true)
    expect(isRecord({})).toBe(true)
    expect(isRecord(null)).toBe(false)
    expect(isRecord([1, 2])).toBe(false)
    expect(isRecord('x')).toBe(false)
    expect(isRecord(undefined)).toBe(false)
  })

  it('isDefined narrows away undefined while keeping null', () => {
    expect(isDefined(null)).toBe(true)
    expect(isDefined(0)).toBe(true)
    expect(isDefined(undefined)).toBe(false)
  })

  it('isNonEmptyArray narrows empty and non-empty arrays', () => {
    expect(isNonEmptyArray([])).toBe(false)
    expect(isNonEmptyArray([1])).toBe(true)
  })

  it('typedKeys and typedEntries preserve key types and values', () => {
    const obj = { alpha: 1, beta: 'two' } as const
    expect(typedKeys(obj)).toEqual(['alpha', 'beta'])
    expect(typedEntries(obj)).toEqual([
      ['alpha', 1],
      ['beta', 'two'],
    ])
  })

  it('fromKeyValues rebuilds a typed record from typed entries', () => {
    const record = fromKeyValues([
      ['a', 1],
      ['b', 'two'],
    ] as const)
    const check: { a: number; b: string } = record
    expect(check).toEqual({ a: 1, b: 'two' })
  })
})
