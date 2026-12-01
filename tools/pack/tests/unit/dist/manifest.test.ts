import { readTarballSha256, writeReleaseManifest } from '@kobato/pack/dist/manifest'
import { RELEASE_LAYOUT } from '@kobato/server/infra/distribution/layout'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kobato-dist-manifest-'))
  await mkdir(join(dir, 'server', 'assets'), { recursive: true })
  await writeFile(join(dir, 'server', 'cli.js'), 'export {};')
  await writeFile(join(dir, 'server', 'assets', 'chunk.js'), 'export {};')
  await mkdir(join(dir, 'bin'), { recursive: true })
  await writeFile(join(dir, 'bin', 'kobato'), '#!/bin/sh')
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('dist/manifest — writeReleaseManifest', () => {
  it('describes every staged file by sorted path, size, and sha256, never itself', async () => {
    const manifest = await writeReleaseManifest(dir, { app: 'kobato', version: '1.2.3' })

    expect(manifest).toMatchObject({ layout: 'kobato-release', app: 'kobato', version: '1.2.3' })
    expect(manifest.target).toBe(`${process.platform}-${process.arch}`)
    expect(manifest.files.map((file) => file.path)).toEqual(['bin/kobato', 'server/assets/chunk.js', 'server/cli.js'])
    for (const file of manifest.files) {
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/)
      const bytes = await readFile(join(dir, file.path))
      expect(file.size).toBe(bytes.byteLength)
    }
    const manifestText = await readFile(join(dir, RELEASE_LAYOUT.manifest), 'utf-8')
    const written: unknown = JSON.parse(manifestText)
    expect(written).toEqual(manifest)
  })

  it('hashes an archive for the sidecar', async () => {
    const archive = join(dir, 'x.tar.gz')
    await writeFile(archive, Buffer.from([1, 2, 3]))
    expect(await readTarballSha256(archive)).toBe('039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81')
  })
})
