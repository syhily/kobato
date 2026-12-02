import {
  canvasTriple,
  duckdbPlatformArch,
  FONTS_ADDON_SPEC,
  NATIVE_BINDING_SPECIFIERS,
  releaseNativeBindingRoutes,
  requiredPlatformPackages,
  sharpPlatform,
} from '@kobato/server/infra/distribution/native-bindings'
import { nativeRequire } from '@kobato/server/infra/distribution/native-require'
import { describe, expect, it } from 'vitest'

describe('infra/distribution/native-bindings', () => {
  it('names the fonts addon by its package specifier', () => {
    expect(FONTS_ADDON_SPEC).toBe('@kobato/fonts/fonts.node')
  })

  it('derives the platform packages this machine needs', () => {
    const required = requiredPlatformPackages()
    expect(required).toContain(`@img/sharp-${sharpPlatform()}`)
    expect(required).toContain(`@napi-rs/canvas-${canvasTriple()}`)
    expect(required).toContain(`@duckdb/node-bindings-${duckdbPlatformArch()}`)
    expect(required.filter((name) => name.startsWith('@img/sharp-libvips-'))).toHaveLength(
      process.platform === 'win32' ? 0 : 1,
    )
    expect(sharpPlatform()).toMatch(/^(darwin|linux|linuxmusl|win32)-(x64|arm64)$/)
  })

  it('routes the current platform bindings and the fonts addon into the natives tree', () => {
    expect(releaseNativeBindingRoutes()).toEqual([
      { specifier: `@img/sharp-${sharpPlatform()}/sharp.node`, path: 'sharp/lib/sharp.node' },
      { specifier: `@napi-rs/canvas-${canvasTriple()}`, path: 'canvas.node' },
      { specifier: `@duckdb/node-bindings-${duckdbPlatformArch()}/duckdb.node`, path: 'duckdb/duckdb.node' },
      { specifier: FONTS_ADDON_SPEC, path: 'fonts.node' },
    ])
  })

  it('lists every runtime require literal the bundled native wrappers can issue, sorted and unique', () => {
    expect(new Set(NATIVE_BINDING_SPECIFIERS).size).toBe(NATIVE_BINDING_SPECIFIERS.length)
    expect(NATIVE_BINDING_SPECIFIERS).toEqual([...NATIVE_BINDING_SPECIFIERS].sort())
    expect(NATIVE_BINDING_SPECIFIERS).toContain(`@img/sharp-${sharpPlatform()}/sharp.node`)
    expect(NATIVE_BINDING_SPECIFIERS).toContain(`@napi-rs/canvas-${canvasTriple()}`)
    expect(NATIVE_BINDING_SPECIFIERS).toContain(`@duckdb/node-bindings-${duckdbPlatformArch()}/duckdb.node`)
    expect(NATIVE_BINDING_SPECIFIERS).toContain('@img/sharp-wasm32/sharp.node')
    expect(NATIVE_BINDING_SPECIFIERS).toContain('@napi-rs/canvas-wasm32-wasi')
    expect(NATIVE_BINDING_SPECIFIERS).toContain('./skia.darwin-x64.node')
    expect(NATIVE_BINDING_SPECIFIERS).not.toContain(FONTS_ADDON_SPEC)
  })
})

describe('infra/distribution/native-require', () => {
  it('loads a CommonJS module by specifier through plain Node resolution', () => {
    const fixture = nativeRequire('node:os')
    expect(typeof fixture).toBe('object')
  })

  it('throws when the specifier resolves to nothing', () => {
    expect(() => nativeRequire('@kobato/fonts/does-not-exist.node')).toThrow()
  })

  it('resolves a platform binding require through the installed wrapper packages', () => {
    const binding = nativeRequire(`@img/sharp-${sharpPlatform()}/sharp.node`)
    expect(typeof binding).toBe('object')
  })

  it('leaves requires outside the binding families untouched', () => {
    expect(() => nativeRequire('@img/does-not-exist-sharp-thing')).toThrow()
  })
})
