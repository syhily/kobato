import { TarballError, extractTarGz, parseTarHeader } from '@kobato/server/infra/distribution/tarball'
import { buildTar, buildTarGz, type TarEntry } from '@kobato/server/tests/utils/release-fixture'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kobato-tarball-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function archivePath(entries: TarEntry[]): string {
  const path = join(dir, 'release.tar.gz')
  writeFileSync(path, buildTarGz(entries))
  return path
}

function mode(path: string): number {
  return statSync(path).mode & 0o777
}

describe('distribution/tarball — parseTarHeader', () => {
  it('returns null for the all-zero end-of-archive block', () => {
    expect(parseTarHeader(Buffer.alloc(512))).toBeNull()
  })

  it('parses a ustar header with a split prefix', () => {
    const long = `kobato-9.9.9/${'node_modules/@img/sharp-libvips-linux-x64/lib/'.repeat(3)}libvips.so`
    const header = parseTarHeader(buildTar([{ path: long, data: 'x', mode: 0o755 }]).subarray(0, 512))
    expect(header).toEqual({ path: long, size: 1, mode: 0o755, type: 'file' })
  })

  it('rejects a header whose checksum does not match', () => {
    const block = buildTar([{ path: 'a', data: 'b' }]).subarray(0, 512)
    block.write('999', 0)
    expect(() => parseTarHeader(block)).toThrow(TarballError)
    expect(() => parseTarHeader(block)).toThrow('checksum mismatch')
  })
})

describe('distribution/tarball — extractTarGz', () => {
  it('extracts files, nested directories, and executable modes', async () => {
    const binary = Buffer.alloc(3 * 512 + 17)
    for (const index of binary.keys()) {
      binary[index] = index % 251
    }
    const path = archivePath([
      { path: 'kobato-9.9.9/', type: 'dir', mode: 0o755 },
      { path: 'kobato-9.9.9/bin/', type: 'dir', mode: 0o755 },
      { path: 'kobato-9.9.9/bin/kobato', data: '#!/bin/sh\n', mode: 0o755 },
      { path: 'kobato-9.9.9/server/index.js', data: 'export {};\n', mode: 0o644 },
      { path: 'kobato-9.9.9/server/assets/payload.bin', data: binary, mode: 0o644 },
      { path: 'kobato-9.9.9/server/empty', data: '', mode: 0o600 },
    ])
    const dest = join(dir, 'out')

    const result = await extractTarGz(path, dest, { stripComponents: 1 })

    expect(result).toEqual({ entries: 6, files: 4, bytes: binary.length + 10 + 11 })
    expect(readdirSync(dest).sort()).toEqual(['bin', 'server'])
    expect(readFileSync(join(dest, 'bin', 'kobato'), 'utf-8')).toBe('#!/bin/sh\n')
    expect(mode(join(dest, 'bin', 'kobato'))).toBe(0o755)
    expect(mode(join(dest, 'server', 'index.js'))).toBe(0o644)
    expect(mode(join(dest, 'server', 'empty'))).toBe(0o600)
    expect(readFileSync(join(dest, 'server', 'assets', 'payload.bin')).equals(binary)).toBe(true)
  })

  it('keeps the archive paths verbatim without stripComponents', async () => {
    const path = archivePath([{ path: 'kobato-9.9.9/manifest.json', data: '{}' }])
    const dest = join(dir, 'out')
    await extractTarGz(path, dest)
    expect(existsSync(join(dest, 'kobato-9.9.9', 'manifest.json'))).toBe(true)
  })

  it('rejects entries that escape the destination', async () => {
    const traversal = archivePath([{ path: '../escape', data: 'x' }])
    await expect(extractTarGz(traversal, join(dir, 'a'))).rejects.toThrow('unsafe tar entry path')

    const absolute = archivePath([{ path: '/etc/passwd', data: 'x' }])
    await expect(extractTarGz(absolute, join(dir, 'b'))).rejects.toThrow('unsafe tar entry path')
    expect(existsSync(join(dir, 'escape'))).toBe(false)
  })

  it('rejects symlink, hard-link, and pax entries', async () => {
    const entries: TarEntry[] = [{ path: 'link', data: 'target', type: 'file' }]
    const tar = buildTar(entries)
    tar[156] = '2'.charCodeAt(0)
    let sum = 0
    for (const [index, byte] of tar.subarray(0, 512).entries()) {
      sum += index >= 148 && index < 156 ? 0x20 : (byte ?? 0)
    }
    tar.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148)
    const path = join(dir, 'symlink.tar.gz')
    writeFileSync(path, gzipSync(tar))
    await expect(extractTarGz(path, join(dir, 'a'))).rejects.toThrow('unsupported tar entry type "2"')
  })

  it('rejects non-ustar archives and corrupt gzip streams', async () => {
    const v7 = buildTar([{ path: 'a', data: 'b' }])
    v7.fill(0, 257, 265)
    let sum = 0
    for (const [index, byte] of v7.subarray(0, 512).entries()) {
      sum += index >= 148 && index < 156 ? 0x20 : (byte ?? 0)
    }
    v7.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148)
    const v7Path = join(dir, 'v7.tar.gz')
    writeFileSync(v7Path, gzipSync(v7))
    await expect(extractTarGz(v7Path, join(dir, 'a'))).rejects.toThrow('unsupported tar format')

    const corrupt = join(dir, 'corrupt.tar.gz')
    writeFileSync(corrupt, Buffer.from('not a gzip stream'))
    await expect(extractTarGz(corrupt, join(dir, 'b'))).rejects.toThrow('could not be read')
  })

  it('rejects an archive path that cannot be read instead of crashing or hanging', async () => {
    await expect(extractTarGz(dir, join(dir, 'a'))).rejects.toThrow('could not be read')
    await expect(extractTarGz(join(dir, 'missing.tar.gz'), join(dir, 'b'))).rejects.toThrow('could not be read')
  })

  it('rejects a truncated archive without an end-of-archive marker', async () => {
    const tar = buildTar([{ path: 'a', data: 'b' }])
    const truncated = join(dir, 'truncated.tar.gz')
    writeFileSync(truncated, gzipSync(tar.subarray(0, 512)))
    await expect(extractTarGz(truncated, join(dir, 'out'))).rejects.toThrow('truncated')
  })

  it('enforces the entry, file-size, and total-size limits', async () => {
    const entries: TarEntry[] = [
      { path: 'a', data: 'a' },
      { path: 'b', data: 'b' },
    ]
    await expect(extractTarGz(archivePath(entries), join(dir, 'a'), { entries: 1 })).rejects.toThrow(
      'exceeds 1 entries',
    )
    await expect(extractTarGz(archivePath(entries), join(dir, 'b'), { fileBytes: 0 })).rejects.toThrow(
      'exceeds 0 bytes',
    )
    await expect(extractTarGz(archivePath(entries), join(dir, 'c'), { totalBytes: 0 })).rejects.toThrow(
      'exceeds 0 bytes',
    )
  })

  it('reads an archive produced by the system tar when it is ustar', async () => {
    const source = join(dir, 'src')
    const nested = join(source, 'kobato-9.9.9', 'server', 'assets')
    mkdirSync(nested, { recursive: true })
    writeFileSync(join(nested, 'chunk.js'), 'export {};')
    const tarPath = join(dir, 'system.tar.gz')
    execFileSync('tar', ['-czf', tarPath, '-C', source, '--format=ustar', 'kobato-9.9.9'])
    const dest = join(dir, 'out')
    const result = await extractTarGz(tarPath, dest, { stripComponents: 1 })
    expect(result.files).toBe(1)
    expect(readFileSync(join(dest, 'server', 'assets', 'chunk.js'), 'utf-8')).toBe('export {};')
  })
})
