import { likeCacheKeyParts } from '@kobato/server/domains/publishing/search-query'
import { describe, expect, it } from 'vitest'

describe('posts/search-query — cache key parts', () => {
  it('hashes only the query', () => {
    expect(likeCacheKeyParts('hello')).toEqual(['hello'])
  })
})
