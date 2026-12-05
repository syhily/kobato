import { describe, expect, it } from 'vitest'

import { armBannerLegs, settleBannerLeg } from '@/ui/editor-shell/editor-shell-banner'

describe('editor-shell-banner — settleBannerLeg', () => {
  it('settling without a pending countdown is a no-op', () => {
    expect(settleBannerLeg(null, 'hello-world')).toEqual({ pending: null, banner: null })
  })

  it('a single-leg countdown settles into the banner on the first leg', () => {
    const settled = settleBannerLeg(armBannerLegs('published', 1), 'slug-1')
    expect(settled).toEqual({ pending: null, banner: { kind: 'published', slug: 'slug-1' } })
  })

  it('a two-leg countdown settles only after both legs land', () => {
    const first = settleBannerLeg(armBannerLegs('draft', 2), 'hello-world')
    expect(first.banner).toBeNull()
    expect(first.pending).toEqual({ kind: 'draft', remaining: 1 })

    const second = settleBannerLeg(first.pending, 'hello-world')
    expect(second).toEqual({ pending: null, banner: { kind: 'draft', slug: 'hello-world' } })
  })
})
