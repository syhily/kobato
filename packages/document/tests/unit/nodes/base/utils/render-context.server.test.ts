import { describe, expect, it } from 'vitest'

// @vitest-environment node
import { createRenderContext } from '../../../../../src/nodes/base/render-context'

describe('createRenderContext (server)', () => {
  it('throws the exact non-browser error without any document source', () => {
    expect(() => createRenderContext({})).toThrow(
      /^Must be passed a `createDocument` function as an option when used in a non-browser environment$/,
    )
  })
})
