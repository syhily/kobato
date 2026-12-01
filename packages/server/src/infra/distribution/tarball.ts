import { createReadStream } from 'node:fs'
import { mkdir, open, type FileHandle } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createGunzip } from 'node:zlib'

const BLOCK_SIZE = 512

export const TARBALL_LIMITS = {
  entries: 50_000,
  totalBytes: 1024 * 1024 * 1024,
  fileBytes: 512 * 1024 * 1024,
} as const

export class TarballError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'TarballError'
  }
}

export interface TarballLimits {
  entries: number
  totalBytes: number
  fileBytes: number
}

export interface ExtractTarGzOptions extends Partial<TarballLimits> {
  stripComponents?: number
}

export interface ExtractTarGzResult {
  entries: number
  files: number
  bytes: number
}

type TarEntryType = 'file' | 'directory'

interface TarHeader {
  path: string
  size: number
  mode: number
  type: TarEntryType
}

function parseOctal(field: Buffer): number | null {
  const text = field
    .toString('latin1')
    .replace(/\0[\s\S]*$/, '')
    .trim()
  if (text.length === 0) {
    return 0
  }
  if (!/^[0-7]+$/.test(text)) {
    return null
  }
  return Number.parseInt(text, 8)
}

function readString(field: Buffer): string {
  return field.toString('utf-8').replace(/\0[\s\S]*$/, '')
}

export function parseTarHeader(block: Buffer): TarHeader | null {
  if (block.every((byte) => byte === 0)) {
    return null
  }
  const storedChecksum = parseOctal(block.subarray(148, 156))
  let checksum = 0
  for (let index = 0; index < BLOCK_SIZE; index += 1) {
    checksum += index >= 148 && index < 156 ? 0x20 : (block[index] ?? 0)
  }
  if (storedChecksum === null || storedChecksum !== checksum) {
    throw new TarballError('tar header checksum mismatch')
  }
  const magic = block.subarray(257, 263).toString('latin1')
  if (!magic.startsWith('ustar')) {
    throw new TarballError(`unsupported tar format (magic ${JSON.stringify(magic)})`)
  }
  const size = parseOctal(block.subarray(124, 136))
  const mode = parseOctal(block.subarray(100, 108))
  if (size === null || mode === null) {
    throw new TarballError('unsupported tar numeric encoding')
  }
  const name = readString(block.subarray(0, 100))
  const prefix = readString(block.subarray(345, 500))
  const path = prefix === '' ? name : `${prefix}/${name}`
  const typeFlag = String.fromCharCode(block[156] ?? 0)
  let type: TarEntryType
  if (typeFlag === '0' || typeFlag === '\0') {
    type = 'file'
  } else if (typeFlag === '5') {
    type = 'directory'
  } else {
    throw new TarballError(`unsupported tar entry type "${typeFlag}" for ${path}`)
  }
  return { path, size, mode, type }
}

function resolveTarget(destDir: string, path: string, stripComponents: number): string | null {
  if (path.startsWith('/') || path.includes('\0')) {
    throw new TarballError(`unsafe tar entry path ${JSON.stringify(path)}`)
  }
  const segments = path.split('/').slice(stripComponents)
  const kept = segments.filter((segment) => segment !== '' && segment !== '.')
  if (kept.includes('..')) {
    throw new TarballError(`unsafe tar entry path ${JSON.stringify(path)}`)
  }
  return kept.length === 0 ? null : join(destDir, ...kept)
}

function paddingSize(size: number): number {
  return (BLOCK_SIZE - (size % BLOCK_SIZE)) % BLOCK_SIZE
}

function normalizeMode(mode: number): number {
  return mode & 0o777 || 0o644
}

interface PendingFile {
  header: TarHeader
  handle: FileHandle
  remaining: number
  position: number
}

interface ExtractionState {
  pending: PendingFile | null
  skip: number
  ended: boolean
  entries: number
  files: number
  bytes: number
  declaredBytes: number
}

export async function extractTarGz(
  archivePath: string,
  destDir: string,
  options: ExtractTarGzOptions = {},
): Promise<ExtractTarGzResult> {
  const limits: TarballLimits = { ...TARBALL_LIMITS, ...options }
  const stripComponents = options.stripComponents ?? 0
  await mkdir(destDir, { recursive: true })

  const fileStream = createReadStream(archivePath)
  const gunzip = createGunzip()
  fileStream.on('error', (error) => gunzip.destroy(error))
  fileStream.pipe(gunzip)
  const source: AsyncIterable<Buffer> = gunzip
  const state: ExtractionState = {
    pending: null,
    skip: 0,
    ended: false,
    entries: 0,
    files: 0,
    bytes: 0,
    declaredBytes: 0,
  }
  let buffer: Buffer = Buffer.alloc(0)

  const processBuffer = async (): Promise<void> => {
    for (;;) {
      const pending = state.pending
      if (pending !== null) {
        if (buffer.length === 0) {
          return
        }
        const take = Math.min(buffer.length, pending.remaining)
        await pending.handle.write(buffer, 0, take, pending.position)
        pending.position += take
        pending.remaining -= take
        state.bytes += take
        buffer = buffer.subarray(take)
        if (pending.remaining === 0) {
          await pending.handle.close()
          state.skip = paddingSize(pending.header.size)
          state.pending = null
        }
        continue
      }
      if (state.skip > 0) {
        const take = Math.min(buffer.length, state.skip)
        state.skip -= take
        buffer = buffer.subarray(take)
        if (buffer.length === 0) {
          return
        }
        continue
      }
      if (buffer.length < BLOCK_SIZE) {
        return
      }
      const block = buffer.subarray(0, BLOCK_SIZE)
      buffer = buffer.subarray(BLOCK_SIZE)
      const header = parseTarHeader(block)
      if (header === null) {
        state.ended = true
        return
      }
      state.entries += 1
      if (state.entries > limits.entries) {
        throw new TarballError(`tar archive exceeds ${limits.entries} entries`)
      }
      const target = resolveTarget(destDir, header.path, stripComponents)
      if (header.type === 'directory') {
        if (target !== null) {
          await mkdir(target, { recursive: true, mode: normalizeMode(header.mode) | 0o700 })
        }
        continue
      }
      if (header.size > limits.fileBytes) {
        throw new TarballError(`tar entry ${header.path} exceeds ${limits.fileBytes} bytes`)
      }
      state.declaredBytes += header.size
      if (state.declaredBytes > limits.totalBytes) {
        throw new TarballError(`tar archive exceeds ${limits.totalBytes} bytes`)
      }
      if (target === null) {
        state.skip = header.size + paddingSize(header.size)
        continue
      }
      await mkdir(dirname(target), { recursive: true })
      state.pending = {
        header,
        handle: await open(target, 'w', normalizeMode(header.mode)),
        remaining: header.size,
        position: 0,
      }
      state.files += 1
    }
  }

  try {
    for await (const chunk of source) {
      buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk])
      await processBuffer()
    }
    if (!state.ended) {
      throw new TarballError('tar archive is truncated: no end-of-archive marker')
    }
  } catch (error) {
    const pending = state.pending
    if (pending !== null) {
      state.pending = null
      await pending.handle.close().catch(() => undefined)
    }
    if (error instanceof TarballError) {
      throw error
    }
    throw new TarballError(`tar archive could not be read: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    })
  }
  return { entries: state.entries, files: state.files, bytes: state.bytes }
}
