import { parseTransformRequest } from '@kobato/server/domains/media/storage/transform-request'
import { describe, expect, it } from 'vitest'

describe('domains/media/storage/transform-request — parseTransformRequest', () => {
  it('reads width, height and quality from the search string', () => {
    expect(parseTransformRequest('?w=320&h=240&q=75')).toEqual({ width: 320, height: 240, quality: 75 })
    expect(parseTransformRequest('w=320&h=240&q=75&v=3')).toEqual({ width: 320, height: 240, quality: 75 })
  })

  it('leaves quality null when absent', () => {
    expect(parseTransformRequest('?w=1&h=1')).toEqual({ width: 1, height: 1, quality: null })
  })

  it('ignores the transform when either dimension is missing, zero, non-numeric, or above the ceiling', () => {
    expect(parseTransformRequest('?w=320')).toBeNull()
    expect(parseTransformRequest('?h=240')).toBeNull()
    expect(parseTransformRequest('?w=0&h=240')).toBeNull()
    expect(parseTransformRequest('?w=-1&h=240')).toBeNull()
    expect(parseTransformRequest('?w=320&h=240.5')).toBeNull()
    expect(parseTransformRequest('?w=320&h=abc')).toBeNull()
    expect(parseTransformRequest('?w=4096&h=4096')).toEqual({ width: 4096, height: 4096, quality: null })
    expect(parseTransformRequest('?w=4097&h=100')).toBeNull()
    expect(parseTransformRequest('?w=100&h=4097')).toBeNull()
  })

  it('treats an out-of-range quality as absent rather than rejecting the transform', () => {
    expect(parseTransformRequest('?w=320&h=240&q=0')).toEqual({ width: 320, height: 240, quality: null })
    expect(parseTransformRequest('?w=320&h=240&q=101')).toEqual({ width: 320, height: 240, quality: null })
    expect(parseTransformRequest('?w=320&h=240&q=100')).toEqual({ width: 320, height: 240, quality: 100 })
  })

  it('answers null for an empty or unrelated search', () => {
    expect(parseTransformRequest('')).toBeNull()
    expect(parseTransformRequest('?v=123')).toBeNull()
  })
})
