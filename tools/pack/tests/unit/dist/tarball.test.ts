import { tarHeader, writeTarGz } from '@kobato/pack/dist/tarball'
import { extractTarGz } from '@kobato/server/infra/distribution/tarball'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

let dir: string
let source: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kobato-dist-tarball-'))
  source = join(dir, 'source')
  await mkdir(join(source, 'bin'), { recursive: true })
  await mkdir(join(source, 'server', 'assets'), { recursive: true })
  await writeFile(join(source, 'bin', 'kobato'), '#!/bin/sh\n', { mode: 0o755 })
  await writeFile(join(source, 'server', 'cli.js'), 'export {};\n', { mode: 0o644 })
  await writeFile(join(source, 'server', 'assets', 'chunk.js'), 'export {};\n', { mode: 0o644 })
  await writeFile(join(source, 'manifest.json'), '{}\n', { mode: 0o644 })
  await mkdir(join(source, 'empty'), { recursive: true })
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

async function modeOf(path: string): Promise<number> {
  const info = await stat(path)
  return info.mode & 0o777
}

async function tree(root: string, prefix = ''): Promise<string[]> {
  const out: string[] = []
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    out.push(rel)
    if (entry.isDirectory()) {
      out.push(...(await tree(join(root, entry.name), rel)))
    }
  }
  return out.sort()
}

describe('dist/tarball — writeTarGz', () => {
  it('writes a ustar+gzip archive the release reader extracts with modes and empty directories intact', async () => {
    const out = join(dir, 'release.tar.gz')
    const result = await writeTarGz(source, out, { topLevelDir: 'kobato-1.0.0' })
    expect(result.entries).toBe(9)
    const dest = join(dir, 'out')
    const extracted = await extractTarGz(out, dest, { stripComponents: 1 })
    expect(extracted.files).toBe(4)
    expect(await tree(dest)).toEqual([
      'bin',
      'bin/kobato',
      'empty',
      'manifest.json',
      'server',
      'server/assets',
      'server/assets/chunk.js',
      'server/cli.js',
    ])
    expect(await modeOf(join(dest, 'bin', 'kobato'))).toBe(0o755)
    expect(await modeOf(join(dest, 'server', 'cli.js'))).toBe(0o644)
    expect(await readFile(join(dest, 'server', 'assets', 'chunk.js'), 'utf-8')).toBe('export {};\n')
  })

  it('is byte-for-byte reproducible for the same input', async () => {
    const first = join(dir, 'a.tar.gz')
    const second = join(dir, 'b.tar.gz')
    await writeTarGz(source, first, { topLevelDir: 'kobato-1.0.0' })
    await new Promise((resolve) => setTimeout(resolve, 1100))
    await writeTarGz(source, second, { topLevelDir: 'kobato-1.0.0' })
    expect(await readFile(first)).toEqual(await readFile(second))
  })

  it('round-trips through the system tar', async () => {
    const out = join(dir, 'release.tar.gz')
    await writeTarGz(source, out, { topLevelDir: 'kobato-1.0.0' })
    const listing = execFileSync('tar', ['-tzf', out], { encoding: 'utf-8' })
    const listed = listing
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => line.replace(/\/+$/, ''))
      .sort()
    expect(listed).toEqual([
      'kobato-1.0.0',
      'kobato-1.0.0/bin',
      'kobato-1.0.0/bin/kobato',
      'kobato-1.0.0/empty',
      'kobato-1.0.0/manifest.json',
      'kobato-1.0.0/server',
      'kobato-1.0.0/server/assets',
      'kobato-1.0.0/server/assets/chunk.js',
      'kobato-1.0.0/server/cli.js',
    ])
    const dest = join(dir, 'system')
    await mkdir(dest, { recursive: true })
    execFileSync('tar', ['-xzf', out, '-C', dest])
    expect(await modeOf(join(dest, 'kobato-1.0.0', 'bin', 'kobato'))).toBe(0o755)
  })

  it('splits long paths into the ustar prefix field and rejects paths the format cannot hold', () => {
    const long = `kobato-9.9.9/${'node_modules/@img/sharp-libvips-linux-x64/lib/'.repeat(3)}libvips-cpp.so.42`
    const header = tarHeader({ path: long, type: 'file', mode: 0o644, size: 1 })
    expect(
      header
        .subarray(345, 345 + 155)
        .toString('utf-8')
        .replace(/\0[\s\S]*$/, ''),
    ).toBe(long.slice(0, long.lastIndexOf('/', 100)))
    expect(() => tarHeader({ path: `${'a'.repeat(120)}/x`, type: 'file', mode: 0o644, size: 1 })).toThrow(
      /cannot be split/,
    )
  })
})
