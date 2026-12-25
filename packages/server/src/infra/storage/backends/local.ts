import type { Readable } from 'node:stream'

import { isPathInside, storageDir } from '@kobato/server/infra/data-paths'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import {
  MAX_OBJECT_BUFFER_SIZE,
  type PutObjectInput,
  type PutStreamInput,
  type StorageBackend,
  StorageObjectNotFound,
  type StoredObjectMeta,
} from '@kobato/server/infra/storage/backend'
import { randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { access, mkdir, readFile, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

const log = getLogger('storage.local')

// eslint-disable-next-line no-control-regex
const UNSAFE_KEY_CHARS = /[\x00-\x1f\x7f]/

function errnoCode(error: unknown): string | undefined {
  if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
    return error.code
  }
  return undefined
}

function metaFromStat(key: string, st: { size: number; mtimeMs: number; mtime: Date }): StoredObjectMeta {
  return { key, size: st.size, etag: `${st.size}-${Math.floor(st.mtimeMs)}`, lastModified: st.mtime }
}

export function resolveLocalPathIn(root: string, key: string): string {
  if (key === '' || key.startsWith('/') || UNSAFE_KEY_CHARS.test(key)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('storage.error.invalidPath', { key }))
  }
  const abs = path.resolve(root, key)
  if (!isPathInside(abs, root)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('storage.error.invalidPath', { key }))
  }
  return abs
}

const PRIVATE_FILE_MODE = 0o600
const PRIVATE_DIR_MODE = 0o700

function isPrivate(visibility: PutObjectInput['visibility']): boolean {
  return visibility === 'private'
}

async function atomicWrite(
  abs: string,
  visibility: PutObjectInput['visibility'],
  write: (tmp: string, mode: number | undefined) => Promise<void>,
): Promise<void> {
  const privateObject = isPrivate(visibility)
  await mkdir(path.dirname(abs), { recursive: true, ...(privateObject ? { mode: PRIVATE_DIR_MODE } : {}) })
  const tmp = `${abs}.tmp-${randomBytes(6).toString('hex')}`
  try {
    await write(tmp, privateObject ? PRIVATE_FILE_MODE : undefined)
    await rename(tmp, abs)
  } catch (error) {
    await rm(tmp, { force: true })
    throw error
  }
}

async function walk(dir: string, base: string): Promise<StoredObjectMeta[]> {
  let entries: import('node:fs').Dirent[]
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const out: StoredObjectMeta[] = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...(await walk(full, base)))
    } else if (entry.isFile()) {
      const st = await stat(full)
      const rel = path.relative(base, full).split(path.sep).join('/')
      out.push(metaFromStat(rel, st))
    }
  }
  return out
}

export function createLocalBackend(getRoot: () => string): StorageBackend {
  const self: StorageBackend = {
    driver: 'local',

    isAvailable(): boolean {
      return true
    },

    async put(input: PutObjectInput): Promise<StoredObjectMeta> {
      const abs = resolveLocalPathIn(getRoot(), input.key)
      await atomicWrite(abs, input.visibility, (tmp, mode) => writeFile(tmp, input.body, { mode }))
      return metaFromStat(input.key, await stat(abs))
    },

    async putStream(input: PutStreamInput): Promise<StoredObjectMeta> {
      const abs = resolveLocalPathIn(getRoot(), input.key)
      await atomicWrite(abs, input.visibility, (tmp, mode) => pipeline(input.body, createWriteStream(tmp, { mode })))
      return metaFromStat(input.key, await stat(abs))
    },

    async get(key: string): Promise<Buffer> {
      const abs = resolveLocalPathIn(getRoot(), key)
      let st
      try {
        st = await stat(abs)
      } catch (error) {
        throw errnoCode(error) === 'ENOENT' ? new StorageObjectNotFound(key) : error
      }
      if (!st.isFile()) {
        throw new StorageObjectNotFound(key)
      }
      if (st.size > MAX_OBJECT_BUFFER_SIZE) {
        throw new DomainError(
          'PAYLOAD_TOO_LARGE',
          descriptorFor('storage.error.localFileTooLarge', { size: st.size, max: MAX_OBJECT_BUFFER_SIZE }),
        )
      }
      return readFile(abs)
    },

    async getStream(key: string): Promise<Readable> {
      const abs = resolveLocalPathIn(getRoot(), key)
      let st
      try {
        st = await stat(abs)
      } catch (error) {
        throw errnoCode(error) === 'ENOENT' ? new StorageObjectNotFound(key) : error
      }
      if (!st.isFile()) {
        throw new StorageObjectNotFound(key)
      }
      return createReadStream(abs)
    },

    async exists(key: string): Promise<boolean> {
      try {
        await access(resolveLocalPath(key))
        return true
      } catch {
        return false
      }
    },

    async delete(key: string): Promise<void> {
      try {
        await unlink(resolveLocalPath(key))
      } catch (error) {
        if (errnoCode(error) !== 'ENOENT') {
          log.warn('Failed to delete local object', { key, error })
        }
      }
    },

    async deleteMany(keys: string[]): Promise<void> {
      await Promise.all(keys.map((key) => self.delete(key)))
    },

    async deletePrefix(prefix: string): Promise<void> {
      try {
        const root = getRoot()
        const dir = path.resolve(root, prefix)
        if (!isPathInside(dir, root)) {
          return
        }
        await rm(dir, { recursive: true, force: true })
      } catch (error) {
        log.warn('Failed to delete local prefix', { prefix, error })
      }
    },

    async list(prefix: string, opts?: { maxKeys?: number; startAfter?: string }): Promise<StoredObjectMeta[]> {
      const root = getRoot()
      const base = path.resolve(root, prefix)
      if (!isPathInside(base, root)) {
        return []
      }
      const walked = await walk(base, root)
      let items = walked.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      if (opts?.startAfter !== undefined) {
        const startAfter = opts.startAfter
        items = items.filter((item) => item.key > startAfter)
      }
      return opts?.maxKeys !== undefined ? items.slice(0, opts.maxKeys) : items
    },
  }
  return self
}

export function resolveLocalPath(key: string): string {
  return resolveLocalPathIn(storageDir(), key)
}

export const localBackend: StorageBackend = createLocalBackend(storageDir)
