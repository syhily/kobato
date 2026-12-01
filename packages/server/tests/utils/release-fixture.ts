import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { gzipSync } from 'node:zlib'

const BLOCK_SIZE = 512

export interface TarEntry {
  path: string
  data?: Buffer | string
  mode?: number
  type?: 'file' | 'dir'
}

function octal(value: number, length: number): string {
  return `${value.toString(8).padStart(length - 1, '0')}\0`
}

export function tarHeader(entry: TarEntry): Buffer {
  const block = Buffer.alloc(BLOCK_SIZE)
  let name = entry.path
  let prefix = ''
  if (Buffer.byteLength(name) > 100) {
    const split = name.lastIndexOf('/', 100)
    prefix = name.slice(0, split)
    name = name.slice(split + 1)
  }
  block.write(name, 0, 100, 'utf-8')
  block.write(octal(entry.mode ?? 0o644, 8), 100)
  block.write(octal(0, 8), 108)
  block.write(octal(0, 8), 116)
  const size = entry.type === 'dir' ? 0 : Buffer.byteLength(entry.data ?? '')
  block.write(octal(size, 12), 124)
  block.write(octal(315532800, 12), 136)
  block.write('        ', 148)
  block.write(entry.type === 'dir' ? '5' : '0', 156)
  block.write('ustar\0', 257)
  block.write('00', 263)
  block.write(prefix, 345, 155, 'utf-8')
  let sum = 0
  for (const byte of block) {
    sum += byte
  }
  block.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148)
  return block
}

export function buildTar(entries: TarEntry[]): Buffer {
  const blocks: Buffer[] = []
  for (const entry of entries) {
    blocks.push(tarHeader(entry))
    if (entry.type === 'dir') {
      continue
    }
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data ?? '')
    blocks.push(data)
    const padding = (BLOCK_SIZE - (data.length % BLOCK_SIZE)) % BLOCK_SIZE
    if (padding > 0) {
      blocks.push(Buffer.alloc(padding))
    }
  }
  blocks.push(Buffer.alloc(BLOCK_SIZE * 2))
  const total = blocks.reduce((sum, block) => sum + block.length, 0)
  const tail = (1024 * 10 - (total % (1024 * 10))) % (1024 * 10)
  if (tail > 0) {
    blocks.push(Buffer.alloc(tail))
  }
  return Buffer.concat(blocks)
}

export function buildTarGz(entries: TarEntry[]): Buffer {
  return gzipSync(buildTar(entries))
}

export interface ReleaseFiles {
  [path: string]: string
}

export function releaseManifest(
  app: 'kobato' | 'sayaka',
  files: ReleaseFiles,
  overrides: Record<string, unknown> = {},
) {
  const entries = Object.keys(files)
    .sort()
    .map((path) => ({
      path,
      sha256: createHash('sha256').update(files[path]!).digest('hex'),
      size: Buffer.byteLength(files[path]!),
    }))
  return {
    layout: 'kobato-release',
    app,
    version: '9.9.9',
    target: `${process.platform}-${process.arch}`,
    minNodeVersion: '26.0.0',
    files: entries,
    ...overrides,
  }
}

export function releaseEntries(
  app: 'kobato' | 'sayaka',
  files: ReleaseFiles,
  options: { topLevelDir?: string; manifest?: Record<string, unknown> } = {},
): TarEntry[] {
  const root = options.topLevelDir ?? `${app}-9.9.9`
  return [
    { path: `${root}/`, type: 'dir', mode: 0o755 },
    ...Object.keys(files).map((path) => ({ path: `${root}/${path}`, data: files[path]!, mode: 0o644 })),
    {
      path: `${root}/manifest.json`,
      data: `${JSON.stringify(releaseManifest(app, files, options.manifest), null, 2)}\n`,
      mode: 0o644,
    },
  ]
}

export function buildReleaseTarGz(
  app: 'kobato' | 'sayaka',
  files: ReleaseFiles,
  options: { topLevelDir?: string; manifest?: Record<string, unknown> } = {},
): Buffer {
  return buildTarGz(releaseEntries(app, files, options))
}

export function writeReleaseDir(dir: string, app: 'kobato' | 'sayaka', files: ReleaseFiles, version = '9.9.9'): void {
  for (const [path, content] of Object.entries(files)) {
    const target = `${dir}/${path}`
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content)
  }
  writeFileSync(`${dir}/manifest.json`, `${JSON.stringify(releaseManifest(app, files, { version }), null, 2)}\n`)
}

export function sha256(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex')
}
