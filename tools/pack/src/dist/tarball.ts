import { once } from 'node:events'
import { createReadStream, createWriteStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'

const BLOCK_SIZE = 512
const RECORD_SIZE = 20 * BLOCK_SIZE
const FIXED_MTIME_SECONDS = Math.floor(Date.UTC(1980, 0, 1) / 1000)

type TarEntryType = 'file' | 'directory'

interface TarEntry {
  path: string
  type: TarEntryType
  mode: number
  size: number
  source: string
}

function octal(value: number, length: number): string {
  return `${value.toString(8).padStart(length - 1, '0')}\0`
}

function normalizeMode(mode: number, type: TarEntryType): number {
  const permission = mode & 0o777
  if (type === 'directory') {
    return 0o755
  }
  return (permission & 0o111) === 0 ? 0o644 : 0o755
}

export function tarHeader(entry: { path: string; type: TarEntryType; mode: number; size: number }): Buffer {
  const block = Buffer.alloc(BLOCK_SIZE)
  let name = entry.path
  let prefix = ''
  if (Buffer.byteLength(name) > 100) {
    const split = name.lastIndexOf('/', 100)
    if (split <= 0) {
      throw new Error(`tar entry path cannot be split into ustar prefix and name: ${name}`)
    }
    prefix = name.slice(0, split)
    name = name.slice(split + 1)
    if (Buffer.byteLength(prefix) > 155 || Buffer.byteLength(name) > 100) {
      throw new Error(`tar entry path is too long for the ustar format: ${entry.path}`)
    }
  }
  block.write(name, 0, 100, 'utf-8')
  block.write(octal(entry.mode, 8), 100)
  block.write(octal(0, 8), 108)
  block.write(octal(0, 8), 116)
  block.write(octal(entry.size, 12), 124)
  block.write(octal(FIXED_MTIME_SECONDS, 12), 136)
  block.write('        ', 148)
  block.write(entry.type === 'directory' ? '5' : '0', 156)
  block.write('ustar\0', 257)
  block.write('00', 263)
  block.write(prefix, 345, 155, 'utf-8')
  let checksum = 0
  for (const byte of block) {
    checksum += byte
  }
  block.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148)
  return block
}

function comparePaths(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}

async function walk(dir: string, prefix: string): Promise<TarEntry[]> {
  const entries: TarEntry[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const source = join(dir, entry.name)
    const path = posix.join(prefix, entry.name)
    const info = await stat(source)
    if (info.isDirectory()) {
      entries.push({ path, type: 'directory', mode: 0o755, size: 0, source })
      entries.push(...(await walk(source, path)))
    } else if (info.isFile()) {
      entries.push({ path, type: 'file', mode: normalizeMode(info.mode, 'file'), size: info.size, source })
    } else {
      throw new Error(`unsupported file system entry in the release: ${source}`)
    }
  }
  return entries.sort((left, right) => comparePaths(left.path, right.path))
}

function padding(size: number): Buffer {
  const length = (BLOCK_SIZE - (size % BLOCK_SIZE)) % BLOCK_SIZE
  return length === 0 ? Buffer.alloc(0) : Buffer.alloc(length)
}

export interface WriteTarGzResult {
  entries: number
  bytes: number
}

export async function writeTarGz(
  sourceDir: string,
  outPath: string,
  options: { topLevelDir: string },
): Promise<WriteTarGzResult> {
  const entries: TarEntry[] = [
    { path: `${options.topLevelDir}/`, type: 'directory', mode: 0o755, size: 0, source: sourceDir },
    ...(await walk(sourceDir, options.topLevelDir)),
  ]
  const gzip = createGzip()
  const output = createWriteStream(outPath, { flags: 'w' })
  const drained = pipeline(gzip, output)
  let bytes = 0

  const write = async (chunk: Buffer): Promise<void> => {
    bytes += chunk.byteLength
    if (!gzip.write(chunk)) {
      await once(gzip, 'drain')
    }
  }

  for (const entry of entries) {
    await write(tarHeader(entry))
    if (entry.type === 'directory') {
      continue
    }
    const stream: AsyncIterable<Buffer> = createReadStream(entry.source)
    for await (const chunk of stream) {
      await write(chunk)
    }
    await write(padding(entry.size))
  }
  const endBlocks = Buffer.alloc(BLOCK_SIZE * 2)
  await write(endBlocks)
  const tail = (RECORD_SIZE - (bytes % RECORD_SIZE)) % RECORD_SIZE
  if (tail > 0) {
    await write(Buffer.alloc(tail))
  }
  gzip.end()
  await drained
  const written = await stat(outPath)
  return { entries: entries.length, bytes: written.size }
}
