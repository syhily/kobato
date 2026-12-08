import { locatePackage, NATIVE_ROOT_PACKAGES, stageNativeBinaries } from '@kobato/pack/dist/natives'
import { releaseNativeBindingRoutes, sharpPlatform } from '@kobato/server/infra/distribution/native-bindings'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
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

async function listFiles(root: string, prefix = ''): Promise<string[]> {
  const out: string[] = []
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) {
      out.push(...(await listFiles(join(root, entry.name), relative)))
    } else {
      out.push(relative)
    }
  }
  return out
}

describe('dist/natives — platform identifiers', () => {
  it('names the four packages the runtime closure grows from', () => {
    expect(NATIVE_ROOT_PACKAGES).toEqual(['sharp', '@napi-rs/canvas', '@duckdb/node-api', 'font-shard'])
  })

  it('locates a package next to its dependent and returns null for an unknown name', async () => {
    const sharp = await locatePackage('sharp', REPO_ROOT)
    if (sharp === null) {
      throw new Error('sharp is not installed')
    }
    expect(await locatePackage('detect-libc', sharp)).toContain('detect-libc')
    expect(await locatePackage('@img/does-not-exist', sharp)).toBeNull()
    expect(await locatePackage('sharp', REPO_ROOT)).toContain('sharp')
  })
})

describe('dist/natives — stageNativeBinaries', () => {
  it('stages only the dynamic libraries, at the paths the runtime locator routes to', async () => {
    const dest = join(dir, 'natives')
    const staged = await stageNativeBinaries(dest)
    const paths = staged.map((file) => file.path)

    expect(paths).toContain('sharp/lib/sharp.node')
    expect(paths).toContain('canvas.node')
    expect(paths).toContain('duckdb/duckdb.node')
    expect(paths).toContain('font-shard.node')
    expect(paths.some((path) => path.startsWith(`sharp-libvips-${sharpPlatform()}/lib/`))).toBe(
      process.platform !== 'win32',
    )
    expect(staged.map((file) => file.source.length > 0)).not.toContain(false)

    for (const route of releaseNativeBindingRoutes()) {
      const info = await stat(join(dest, route.path)).catch(() => null)
      expect(info, route.path).not.toBeNull()
      expect(info?.size, route.path).toBeGreaterThan(0)
    }

    const duckdbFiles = await readdir(join(dest, 'duckdb'))
    expect(duckdbFiles).toContain('duckdb.node')
    expect(duckdbFiles.some((name) => name.startsWith('libduckdb.'))).toBe(true)
  })

  it('keeps package metadata and documentation out of the natives tree', async () => {
    const dest = join(dir, 'natives')
    await stageNativeBinaries(dest)
    for (const file of await listFiles(dest)) {
      expect(file, `${file} is not a dynamic library`).toMatch(/\.(node|dylib)$|\.so(\.\d+)*$/)
    }
  })
})
