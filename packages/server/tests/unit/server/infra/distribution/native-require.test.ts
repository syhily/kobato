import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

import {
  canvasTriple,
  duckdbPlatformArch,
  fontShardBindingSpec,
  NATIVE_BINDING_SPECIFIERS,
  releaseNativeBindingRoutes,
  requiredPlatformPackages,
  sharpPlatform,
} from '../../../../../src/infra/distribution/native-bindings'
import { nativeBindingFamilies, nativeRequire } from '../../../../../src/infra/distribution/native-require'

const here = createRequire(import.meta.url)

describe('infra/distribution/native-bindings', () => {
  it('names the font-shard addon by its platform package specifier', () => {
    expect(fontShardBindingSpec()).toBe(`font-shard-${canvasTriple()}`)
  })

  it('derives the platform packages this machine needs', () => {
    const required = requiredPlatformPackages()
    expect(required).toContain(`@img/sharp-${sharpPlatform()}`)
    expect(required).toContain(`@napi-rs/canvas-${canvasTriple()}`)
    expect(required).toContain(`@duckdb/node-bindings-${duckdbPlatformArch()}`)
    expect(required).toContain(fontShardBindingSpec())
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
      { specifier: fontShardBindingSpec(), path: 'font-shard.node' },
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
    expect(NATIVE_BINDING_SPECIFIERS).not.toContain(fontShardBindingSpec())
  })
})

describe('infra/distribution/native-require', () => {
  it('loads a CommonJS module by specifier through plain Node resolution', () => {
    const fixture = nativeRequire('node:os')
    expect(typeof fixture).toBe('object')
  })

  it('throws when the specifier resolves to nothing', () => {
    expect(() => nativeRequire('font-shard/does-not-exist.node')).toThrow()
    expect(() => nativeRequire('@img/does-not-exist-sharp-thing')).toThrow()
  })

  it('anchors every binding family on the entry of its wrapper package, whatever that wrapper exports', () => {
    expect(nativeBindingFamilies()).toEqual([
      { prefix: '@img/sharp-', wrapperEntry: here.resolve('sharp') },
      { prefix: '@napi-rs/canvas-', wrapperEntry: here.resolve('@napi-rs/canvas') },
      {
        prefix: '@duckdb/node-bindings-',
        wrapperEntry: createRequire(here.resolve('@duckdb/node-api')).resolve('@duckdb/node-bindings'),
      },
      { prefix: 'font-shard-', wrapperEntry: here.resolve('font-shard') },
    ])
  })

  it('loads every platform binding of the machine beside its wrapper package', () => {
    const bindings = [
      `@img/sharp-${sharpPlatform()}/sharp.node`,
      `@napi-rs/canvas-${canvasTriple()}`,
      `@duckdb/node-bindings-${duckdbPlatformArch()}/duckdb.node`,
      fontShardBindingSpec(),
    ]
    for (const specifier of bindings) {
      expect(typeof nativeRequire(specifier), specifier).toBe('object')
    }
  })
})
