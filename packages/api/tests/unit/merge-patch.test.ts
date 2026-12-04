import { adminUserUpdateInput as input } from '@kobato/api/contracts/admin/users'
import { splitMergePatch } from '@kobato/api/contracts/primitives'
import { describe, expect, it } from 'vitest'

describe('merge-patch input', () => {
  it('requires the identity key', () => {
    expect(input.safeParse({ name: 'Alice' }).success).toBe(false)
    expect(input.safeParse({ id: '' }).success).toBe(false)
    expect(input.safeParse({ id: 'abc' }).success).toBe(false)
    expect(input.safeParse({ id: '42' }).success).toBe(true)
  })

  it('accepts a value, null, and an absent key for a clearable column', () => {
    expect(input.parse({ id: '1', link: 'https://example.com' }).link).toBe('https://example.com')
    expect(input.parse({ id: '1', link: null }).link).toBeNull()
    expect('link' in input.parse({ id: '1' })).toBe(false)
  })

  it('still enforces the inner schema on values', () => {
    expect(input.safeParse({ id: '1', link: 'javascript:alert(1)' }).success).toBe(false)
  })
})

describe('splitMergePatch', () => {
  it('separates the identity id from the patch', () => {
    const { id, patch } = splitMergePatch(input.parse({ id: '7', name: 'Alice' }))
    expect(id).toBe('7')
    expect(patch).toEqual({ name: 'Alice' })
    expect('id' in patch).toBe(false)
  })

  it('drops absent keys but keeps explicit null so it clears the column', () => {
    const { patch } = splitMergePatch(input.parse({ id: '7', link: null }))
    expect(patch).toEqual({ link: null })
    expect('name' in patch).toBe(false)
  })
})
