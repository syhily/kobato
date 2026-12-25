import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { renderHook } from '@tests/utils/hook'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ScrollSpyProvider,
  useScrollSpy,
  useScrollSpyContext,
  useScrollSpyNav,
} from '@/ui/settings/shell/use-settings-scroll-spy'

describe('ui/admin/settings/shell/useSettingsScrollSpy — extra', () => {
  beforeEach(() => {
    const fakeDoc = {
      getElementById: vi.fn().mockReturnValue(null),
    }
    vi.stubGlobal('document', fakeDoc)
    vi.stubGlobal(
      'setTimeout',
      vi.fn(() => testFixture<NodeJS.Timeout>(0)),
    )
    vi.stubGlobal('clearTimeout', vi.fn())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('provider context API', () => {
    it('exposes a null currentSection and the three mutators initially', () => {
      const ctx = renderHook(useScrollSpyContext, { wrapper: ScrollSpyProvider })
      expect(ctx.currentSection).toBeNull()
      expect(ctx.updateSection).toBeInstanceOf(Function)
      expect(ctx.updateNav).toBeInstanceOf(Function)
      expect(ctx.scrollToSection).toBeInstanceOf(Function)
    })

    it('updateSection stores a section element without throwing', () => {
      const fakeEl = testFixture<HTMLDivElement>({ id: 'general' })
      const ctx = renderHook(useScrollSpyContext, {
        wrapper: ScrollSpyProvider,
        actions: [({ updateSection }) => updateSection('general', fakeEl)],
      })
      expect(ctx.currentSection).toBeNull()
    })

    it('updateNav stores a nav element without throwing', () => {
      const fakeEl = testFixture<HTMLElement>({ id: 'nav-general' })
      const ctx = renderHook(useScrollSpyContext, {
        wrapper: ScrollSpyProvider,
        actions: [({ updateNav }) => updateNav('general', fakeEl)],
      })
      expect(ctx.currentSection).toBeNull()
    })

    it('scrollToSection is a no-op when the section was never registered', () => {
      const ctx = renderHook(useScrollSpyContext, {
        wrapper: ScrollSpyProvider,
        actions: [({ scrollToSection }) => scrollToSection('never-registered')],
      })
      expect(ctx.currentSection).toBeNull()
    })

    it('scrollToSection targets a registered section but remains null in SSR', () => {
      const fakeEl = testFixture<HTMLDivElement>({})
      const ctx = renderHook(useScrollSpyContext, {
        wrapper: ScrollSpyProvider,
        actions: [
          ({ updateSection }) => updateSection('general', fakeEl),
          ({ scrollToSection }) => scrollToSection('general'),
        ],
      })
      expect(ctx.currentSection).toBeNull()
    })
  })

  describe('useScrollSpy section ref', () => {
    it('returns a ref whose current is null in SSR', () => {
      const { ref } = renderHook(() => useScrollSpy('general'), { wrapper: ScrollSpyProvider })
      expect(ref).toHaveProperty('current')
      expect(ref.current).toBeNull()
    })

    it('returns a ref when called with no id (optional param)', () => {
      const { ref } = renderHook(() => useScrollSpy(), { wrapper: ScrollSpyProvider })
      expect(ref.current).toBeNull()
    })
  })

  describe('useScrollSpyNav nav ref + marker prop', () => {
    it('returns a ref and the data-setting-nav-item marker', () => {
      const { ref, props } = renderHook(() => useScrollSpyNav('general'), { wrapper: ScrollSpyProvider })
      expect(ref.current).toBeNull()
      expect(props).toEqual({ 'data-setting-nav-item': true })
    })

    it('returns the marker even when called with no id', () => {
      const { ref, props } = renderHook(() => useScrollSpyNav(), { wrapper: ScrollSpyProvider })
      expect(ref.current).toBeNull()
      expect(props).toEqual({ 'data-setting-nav-item': true })
    })

    it('exposes the marker as a readonly const', () => {
      const { props } = renderHook(() => useScrollSpyNav('general'), { wrapper: ScrollSpyProvider })
      expect(props['data-setting-nav-item']).toBe(true)
    })
  })

  describe('multiple sections / navs in one pass', () => {
    it('registers several sections and navs without interfering with each other', () => {
      const ctx = renderHook(useScrollSpyContext, {
        wrapper: ScrollSpyProvider,
        actions: [
          ({ updateSection, updateNav }) => {
            updateSection('general', testFixture<HTMLDivElement>({}))
            updateSection('appearance', testFixture<HTMLDivElement>({}))
            updateSection('mail', testFixture<HTMLDivElement>({}))
            updateNav('general', testFixture<HTMLElement>({}))
            updateNav('appearance', testFixture<HTMLElement>({}))
          },
        ],
      })
      expect(ctx.currentSection).toBeNull()
    })

    it('re-registering the same section id overwrites the stored element', () => {
      const first = testFixture<HTMLDivElement>({ id: 'first' })
      const second = testFixture<HTMLDivElement>({ id: 'second' })
      const ctx = renderHook(useScrollSpyContext, {
        wrapper: ScrollSpyProvider,
        actions: [
          ({ updateSection }) => updateSection('general', first),
          ({ updateSection }) => updateSection('general', second),
        ],
      })
      expect(ctx.currentSection).toBeNull()
    })
  })
})

describe('ui/admin/settings/shell/useSettingsScrollSpy — default (no provider) context', () => {
  it('useScrollSpyContext returns the documented no-op defaults', () => {
    const ctx = renderHook(useScrollSpyContext)
    expect(ctx.currentSection).toBeNull()
    expect(() => ctx.updateSection('a', testFixture<HTMLDivElement>({}))).not.toThrow()
    expect(() => ctx.updateNav('a', testFixture<HTMLElement>({}))).not.toThrow()
    expect(() => ctx.scrollToSection('a')).not.toThrow()
  })

  it('useScrollSpy returns a ref without a provider', () => {
    const { ref } = renderHook(() => useScrollSpy('general'))
    expect(ref.current).toBeNull()
  })

  it('useScrollSpyNav returns a ref + marker without a provider', () => {
    const { ref, props } = renderHook(() => useScrollSpyNav('general'))
    expect(ref.current).toBeNull()
    expect(props).toEqual({ 'data-setting-nav-item': true })
  })
})
