import type { BrandingObjectRef, SidebarSettings } from '@kobato/api/floor/settings/types'

import { brandingVersionSuffix, extractXHandle, isSidebarWidgetEnabled } from '@kobato/api/floor/settings/presentation'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { describe, expect, it } from 'vitest'

function sidebarSettings(widgets: SidebarSettings['sidebar']['widgets']): SidebarSettings {
  return { sidebar: { widgets, dailyQuote: { source: 'shanbay', customQuotes: [] } } }
}

describe('settings/presentation — isSidebarWidgetEnabled', () => {
  it('returns true when a matching enabled widget exists', () => {
    expect(
      isSidebarWidgetEnabled(
        sidebarSettings([
          { type: 'search', enabled: false },
          { type: 'randomTags', enabled: true },
        ]),
        'randomTags',
      ),
    ).toBe(true)
  })

  it('returns false when the widget is disabled or missing', () => {
    expect(isSidebarWidgetEnabled(sidebarSettings([{ type: 'search', enabled: false }]), 'search')).toBe(false)
    expect(isSidebarWidgetEnabled(sidebarSettings([]), 'todayCalendar')).toBe(false)
  })
})

describe('settings/presentation — extractXHandle', () => {
  it('returns undefined when no X network is present', () => {
    expect(extractXHandle([])).toBeUndefined()
    expect(extractXHandle([{ network: 'github', link: 'https://github.com/x' }])).toBeUndefined()
  })

  it('returns undefined when X is present but link is empty', () => {
    expect(extractXHandle([{ network: 'x', link: '' }])).toBeUndefined()
  })

  it('returns undefined when the link is not a valid URL', () => {
    expect(extractXHandle([{ network: 'x', link: 'not a url' }])).toBeUndefined()
  })

  it('returns undefined when the URL pathname is empty (root only)', () => {
    expect(extractXHandle([{ network: 'x', link: 'https://x.com/' }])).toBeUndefined()
  })

  it('prepends @ to the handle when missing', () => {
    expect(extractXHandle([{ network: 'x', link: 'https://x.com/elonmusk' }])).toBe('@elonmusk')
  })

  it('preserves a leading @ in the handle', () => {
    expect(extractXHandle([{ network: 'x', link: 'https://x.com/@elonmusk' }])).toBe('@elonmusk')
  })
})

describe('settings/presentation — brandingVersionSuffix', () => {
  it('returns empty string when the ref is null / undefined', () => {
    expect(brandingVersionSuffix(null)).toBe('')
    expect(brandingVersionSuffix(undefined)).toBe('')
  })

  it('returns empty string when updatedAt is missing or unparseable', () => {
    expect(brandingVersionSuffix(testFixture<BrandingObjectRef>({ updatedAt: '' }))).toBe('')
    expect(brandingVersionSuffix(testFixture<BrandingObjectRef>({ updatedAt: 'not-a-date' }))).toBe('')
  })

  it('appends the updatedAt ms timestamp as ?v=', () => {
    const ref = testFixture<BrandingObjectRef>({ updatedAt: '2026-07-15T11:14:00.817Z' })
    expect(brandingVersionSuffix(ref)).toBe(`?v=${Date.parse('2026-07-15T11:14:00.817Z')}`)
  })

  it('changes when the ref is re-uploaded (new updatedAt)', () => {
    const before = testFixture<BrandingObjectRef>({ updatedAt: '2026-07-15T11:14:00.817Z' })
    const after = testFixture<BrandingObjectRef>({ updatedAt: '2026-11-07T01:00:00.000Z' })
    expect(brandingVersionSuffix(before)).not.toBe(brandingVersionSuffix(after))
  })
})
