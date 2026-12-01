import { FONTS_ADDON_SPEC, nativeRequire } from '@kobato/server/infra/distribution/native-require'
import { describe, expect, it } from 'vitest'

describe('infra/distribution/native-require', () => {
  it('names the fonts addon by its package specifier', () => {
    expect(FONTS_ADDON_SPEC).toBe('@kobato/fonts/fonts.node')
  })

  it('loads a CommonJS module by specifier through plain Node resolution', () => {
    const fixture = nativeRequire('node:os')
    expect(typeof fixture).toBe('object')
  })

  it('throws when the specifier resolves to nothing', () => {
    expect(() => nativeRequire('@kobato/fonts/does-not-exist.node')).toThrow()
  })
})
