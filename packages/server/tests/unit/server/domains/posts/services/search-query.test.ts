import { describe, expect, it } from 'vitest'

import { likeCacheKeyParts } from '../../../../../../src/domains/posts/services/search-query'

describe('posts/search-query — cache key parts', () => {
  it('hashes only the query', () => {
    expect(likeCacheKeyParts('hello')).toEqual(['hello'])
  })
})
