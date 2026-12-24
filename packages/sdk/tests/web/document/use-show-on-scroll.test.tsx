import { describe, expect, it } from 'vitest'

import { useShowOnScroll } from '../../../src/document/use-show-on-scroll'
import { renderHookValue } from '../../utils/hook'

describe('useShowOnScroll', () => {
  it('returns false before any scroll event fires in SSR', () => {
    expect(renderHookValue(() => useShowOnScroll())).toBe(false)
  })

  it('returns false with a custom threshold before scroll fires', () => {
    expect(renderHookValue(() => useShowOnScroll(500))).toBe(false)
  })
})
