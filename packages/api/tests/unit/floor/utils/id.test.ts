import { idFromString } from '@kobato/api/floor/utils/id'
import { describe, expect, it } from 'vitest'

describe('utils/id — idFromString', () => {
  it('parses numeric strings and numbers into safe integer ids', () => {
    expect(idFromString('42')).toBe(42)
    expect(idFromString(42)).toBe(42)
  })

  it('rejects malformed or unsafe ids', () => {
    expect(() => idFromString('abc')).toThrow(TypeError)
    expect(() => idFromString(-1)).toThrow(TypeError)
    expect(() => idFromString('9007199254740993')).toThrow(TypeError)
  })
})
