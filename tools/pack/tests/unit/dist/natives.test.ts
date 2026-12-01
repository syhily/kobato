import {
  NATIVE_ROOT_PACKAGES,
  canvasTriple,
  duckdbPlatformArch,
  locatePackage,
  requiredPlatformPackages,
  resolveNativeClosure,
  sharpPlatform,
  stageNativeModules,
} from '@kobato/pack/dist/natives'
import { FONTS_ADDON_SPEC } from '@kobato/server/infra/distribution/native-require'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kobato-dist-natives-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('dist/natives — platform identifiers', () => {
  it('names the four packages the runtime closure grows from', () => {
    expect(NATIVE_ROOT_PACKAGES).toEqual(['sharp', '@napi-rs/canvas', '@duckdb/node-api', '@kobato/fonts'])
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
})

describe('dist/natives — resolveNativeClosure', () => {
  it('collects every root package, its JavaScript dependencies, and the installed platform packages', async () => {
    const closure = await resolveNativeClosure()
    const names = [...closure.keys()].sort()
    for (const required of requiredPlatformPackages()) {
      expect(names, required).toContain(required)
    }
    expect(names).toEqual(
      expect.arrayContaining([
        '@duckdb/node-api',
        '@duckdb/node-bindings',
        '@kobato/fonts',
        '@napi-rs/canvas',
        'detect-libc',
        'semver',
        'sharp',
      ]),
    )
    for (const [name, pkg] of closure) {
      expect(pkg.name).toBe(name)
      expect(pkg.version).toMatch(/^\d+\.\d+\.\d+/)
      expect(pkg.dir.startsWith(REPO_ROOT)).toBe(true)
    }
    expect(names.some((name) => name.includes('linux') && process.platform !== 'linux')).toBe(false)
  })

  it('locates a package next to its dependent and returns null for an unknown name', async () => {
    const closure = await resolveNativeClosure()
    const sharp = closure.get('sharp')
    if (sharp === undefined) {
      throw new Error('sharp is not in the closure')
    }
    expect(await locatePackage('detect-libc', sharp.dir)).toContain('detect-libc')
    expect(await locatePackage('@img/does-not-exist', sharp.dir)).toBeNull()
    expect(await locatePackage('sharp', REPO_ROOT)).toContain('sharp')
  })
})

describe('dist/natives — stageNativeModules', () => {
  it('copies the closure into a flat node_modules tree with the workspace addon trimmed to its two files', async () => {
    const dest = join(dir, 'node_modules')
    const staged = await stageNativeModules(dest)

    expect(staged.map((pkg) => pkg.name)).toContain('sharp')
    const packageJson: unknown = JSON.parse(await readFile(join(dest, '@kobato/fonts', 'package.json'), 'utf-8'))
    expect(packageJson).toMatchObject({
      name: '@kobato/fonts',
      private: true,
      type: 'module',
      exports: { './fonts.node': './fonts.node', './package.json': './package.json' },
    })
    const addonFiles = await readdir(join(dest, '@kobato/fonts'))
    expect(addonFiles.sort()).toEqual(['fonts.node', 'package.json'])
    expect(FONTS_ADDON_SPEC).toBe('@kobato/fonts/fonts.node')
    const addon = await stat(join(dest, '@kobato/fonts', 'fonts.node'))
    expect(addon.size).toBeGreaterThan(0)
    const scopes = await readdir(dest)
    expect(scopes).toEqual(expect.arrayContaining(['@duckdb', '@img', '@kobato', '@napi-rs', 'sharp']))
    expect(scopes).not.toContain('.pnpm')
  })
})
