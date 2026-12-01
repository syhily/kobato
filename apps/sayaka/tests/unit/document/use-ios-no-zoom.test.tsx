// @vitest-environment happy-dom

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { renderHook } from '@tests/utils/hook'
import { describe, expect, it } from 'vitest'

import { useIosNoZoomOnFocus } from '@/document/use-ios-no-zoom'

function stubWindow(userAgent: string): void {
  globalThis.window = unsafeCast<Window & typeof globalThis>({ navigator: { userAgent } })
}

describe('useIosNoZoomOnFocus', () => {
  it('renders without error in SSR (window undefined)', () => {
    expect(() => renderHook(() => useIosNoZoomOnFocus())).not.toThrow()
  })

  it('no-ops on non-iOS user agents when window is present', () => {
    const originalWindow = globalThis.window
    stubWindow('Mozilla/5.0 (Android 10)')
    try {
      expect(() => renderHook(() => useIosNoZoomOnFocus())).not.toThrow()
    } finally {
      globalThis.window = originalWindow
    }
  })

  it('no-ops when viewport meta is missing on iOS', () => {
    const originalWindow = globalThis.window
    stubWindow('Mozilla/5.0 (iPhone; CPU iPhone OS 14_0)')
    try {
      expect(() => renderHook(() => useIosNoZoomOnFocus())).not.toThrow()
    } finally {
      globalThis.window = originalWindow
    }
  })
})
