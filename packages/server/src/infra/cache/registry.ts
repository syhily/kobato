import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { CacheBucketId } from '@kobato/api/floor/settings/cache-bucket'
import type z from 'zod'

import { isTunableCacheBucket } from '@kobato/api/floor/settings/cache-bucket'
import { CACHE_DECLARATIONS } from '@kobato/api/floor/settings/cache-registry'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'

import type { JsonValue } from '../json'

import { getBlogSettingsBundleSync } from '../../floor/settings/snapshot'
import { getLogger } from '../logger'
import { registerProductStateReset } from '../test-state'
import { withSpanAsync } from '../trace/facade'
import { recordCacheLookup } from '../trace/metrics'
import {
  bumpGeneration,
  getItemRawWithExpiry,
  getItemWithExpiry,
  readGeneration,
  removeItem,
  setItem,
  setItemRaw,
  trashBucketSync,
  unlinkBucketEntriesSync,
  wipeCache as wipeFileCache,
} from './file-store'
import { createInflight } from './inflight'
import { clearMemoryBucket, getMemoryItem, setMemoryItem, wipeMemoryCache } from './memory-store'
import { resetRpcCacheStore } from './rpc-store'

const log = getLogger('cache')

interface CacheParamsMap {
  og: { slug: string; title: string; summary: string; cover: string; settingsRevision: string }
  calendar: {
    date: string
    theme: 'light' | 'dark'
    locale: AppLocale
    version: string
    settingsRevision: string
  }
  avatar: { size: number; email: string }
  searchResult: { generation: number; parts: readonly string[] }
  feed: { scope: string; locale: AppLocale; version: string; settingsRevision: string }
  sitemap: { settingsRevision: string }
  githubRelease: { owner: string; repo: string; endpoint: string }
  githubAvatar: Record<string, never>
  imageVariant: { source: string; variant: string }
}

interface CacheBehavior<P> {
  kind: 'json' | 'binary'
  key: (params: P) => string
  schema?: z.ZodType
  encode?: (value: unknown) => Buffer
  decode?: (raw: Buffer) => unknown
  cacheWhen?: (value: unknown) => boolean
  ttlFor?: (value: unknown) => number | undefined
  devBypass?: boolean
  counter?: boolean
}

export enum AvatarStatus {
  HAVE_AVATAR = 0,
  NO_AVATAR = 1,
}

export interface AvatarEntry {
  status: AvatarStatus
  buffer: Buffer | null
}

function isAvatarEntry(value: unknown): value is AvatarEntry {
  if (typeof value !== 'object' || value === null || !('status' in value) || !('buffer' in value)) {
    return false
  }
  const status = value.status
  const buffer = value.buffer
  return (
    (status === AvatarStatus.NO_AVATAR || status === AvatarStatus.HAVE_AVATAR) &&
    (buffer === null || Buffer.isBuffer(buffer))
  )
}

function encodeAvatar(value: unknown): Buffer {
  if (!isAvatarEntry(value) || value.status === AvatarStatus.NO_AVATAR || value.buffer === null) {
    return Buffer.from([AvatarStatus.NO_AVATAR])
  }
  const out = Buffer.allocUnsafe(value.buffer.length + 1)
  out[0] = AvatarStatus.HAVE_AVATAR
  value.buffer.copy(out, 1)
  return out
}

function decodeAvatar(raw: Buffer): AvatarEntry | null {
  if (raw.length === 0) {
    return null
  }
  const sentinel: number = raw[0]!
  if (sentinel === AvatarStatus.NO_AVATAR) {
    return { status: AvatarStatus.NO_AVATAR, buffer: null }
  }
  if (sentinel === AvatarStatus.HAVE_AVATAR) {
    return { status: AvatarStatus.HAVE_AVATAR, buffer: Buffer.from(raw.subarray(1)) }
  }
  return null
}

const BEHAVIORS: { [K in CacheBucketId]: CacheBehavior<CacheParamsMap[K]> } = {
  og: {
    kind: 'binary',
    devBypass: true,
    key: ({ slug, title, summary, cover, settingsRevision }) =>
      `${settingsRevision}:${slug}-${createHash('sha1').update(`${title}\u0001${summary}\u0001${cover}`).digest('hex').slice(0, 16)}`,
  },
  calendar: {
    kind: 'binary',
    devBypass: true,
    key: ({ date, theme, locale, version, settingsRevision }) =>
      `${locale}:${version}:${settingsRevision}:${date}${theme === 'dark' ? '-dark' : ''}`,
  },
  avatar: {
    kind: 'binary',
    key: ({ size, email }) => `${size}:${email}`,
    encode: encodeAvatar,
    decode: decodeAvatar,
  },
  searchResult: {
    kind: 'json',
    counter: true,
    key: ({ generation, parts }) => `${generation}:${createHash('sha256').update(parts.join('|')).digest('hex')}`,
    cacheWhen: (value) => Array.isArray(value) && value.length > 0,
  },
  feed: {
    kind: 'json',
    key: ({ scope, locale, version, settingsRevision }) => `${locale}:${version}:${settingsRevision}:${scope}`,
  },
  sitemap: {
    kind: 'json',
    key: ({ settingsRevision }) => settingsRevision,
  },
  githubRelease: {
    kind: 'json',
    key: ({ owner, repo, endpoint }) => `${owner}/${repo}/${endpoint}`,
  },
  githubAvatar: {
    kind: 'json',
    key: () => '',
    ttlFor: (value) => (value === '' ? 300 : undefined),
  },
  imageVariant: {
    kind: 'binary',
    key: ({ source, variant }) => `${source}:${variant}`,
  },
}

const DECLARATION_BY_ID = new Map(CACHE_DECLARATIONS.map((entry) => [entry.id, entry]))

interface ResolvedSlot {
  prefix: string
  ttlSeconds: number
}

export function resolveCacheSlot(id: CacheBucketId): ResolvedSlot {
  const declaration = DECLARATION_BY_ID.get(id)
  if (declaration === undefined) {
    throw new Error(`unknown cache bucket: ${id}`)
  }
  const fallback: ResolvedSlot = {
    prefix: declaration.defaultPrefix,
    ttlSeconds: declaration.defaultTtlSeconds,
  }
  if (!isTunableCacheBucket(id)) {
    return fallback
  }
  const slot = getBlogSettingsBundleSync()?.cache?.cache[id]
  return {
    prefix: typeof slot?.prefix === 'string' ? slot.prefix : fallback.prefix,
    ttlSeconds: typeof slot?.ttlSeconds === 'number' ? slot.ttlSeconds : fallback.ttlSeconds,
  }
}

function keyFor<K extends CacheBucketId>(id: K, params: CacheParamsMap[K]): { key: string; slot: ResolvedSlot } {
  const slot = resolveCacheSlot(id)
  return { key: `${slot.prefix}${BEHAVIORS[id].key(params)}`, slot }
}

function decodeAndMirrorBinary(
  id: CacheBucketId,
  key: string,
  decode: ((raw: Buffer) => unknown) | undefined,
  encoded: Buffer,
  expiresAtMs: number,
): unknown {
  const decodeFn = decode ?? ((blob: Buffer) => blob)
  const value = decodeFn(encoded)
  if (value !== null) {
    setMemoryItem(id, key, value, { expiresAtMs, bytes: encoded.byteLength })
  }
  return value
}

async function readEntry<V = unknown>(id: CacheBucketId, key: string): Promise<V | null> {
  const behavior = BEHAVIORS[id]
  const memoryHit = getMemoryItem(id, key)
  if (memoryHit !== undefined) {
    // Cache boundary erases types per bucket; V is the caller's bucket type parameter.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return memoryHit as V
  }
  try {
    if (behavior.kind === 'binary') {
      const stored = await getItemRawWithExpiry(id, key)
      if (stored === null) {
        return null
      }
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- decoded binary matches the bucket's cached value type
      return decodeAndMirrorBinary(id, key, behavior.decode, stored.value, stored.expiresAtMs) as V | null
    }
    const stored = await getItemWithExpiry<JsonValue>(id, key)
    if (stored === null) {
      return null
    }
    const parsed = stored.value
    if (parsed === null) {
      return null
    }
    if (behavior.schema !== undefined) {
      const result = behavior.schema.safeParse(parsed)
      if (!result.success) {
        await removeItem(id, key)
        return null
      }
      setMemoryItem(id, key, result.data, { expiresAtMs: stored.expiresAtMs })
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- schema-validated value matches the bucket's cached value type
      return result.data as V
    }
    setMemoryItem(id, key, parsed, { expiresAtMs: stored.expiresAtMs })
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- JSON-decoded value matches the bucket's cached value type
    return parsed as V
  } catch (error) {
    log.warn('cache read failed; treating as a miss', { bucket: id, error })
    return null
  }
}

async function writeEntry(id: CacheBucketId, key: string, slot: ResolvedSlot, value: unknown) {
  const behavior = BEHAVIORS[id]
  try {
    const ttlSeconds = behavior.ttlFor?.(value) ?? slot.ttlSeconds
    const expiresAtMs = ttlSeconds ? Math.round(Date.now() + ttlSeconds * 1000) : 0
    const schemaValidated = behavior.schema !== undefined
    if (behavior.kind === 'binary') {
      const encode =
        behavior.encode ??
        ((blob: unknown): Buffer =>
          Buffer.isBuffer(blob)
            ? blob
            : (() => {
                throw new Error('binary cache bucket requires an encode function')
              })())
      const encoded = encode(value)
      await setItemRaw(id, key, encoded, { expiresAtMs })
      if (!schemaValidated) {
        decodeAndMirrorBinary(id, key, behavior.decode, encoded, expiresAtMs)
      }
      return
    }
    const text = await setItem(id, key, value, { expiresAtMs })
    if (!schemaValidated) {
      const parsedJson: unknown = JSON.parse(text)
      setMemoryItem(id, key, parsedJson, {
        expiresAtMs,
        bytes: Buffer.byteLength(text, 'utf8'),
      })
    }
  } catch (error) {
    log.warn('cache write failed; continuing without warmth', { bucket: id, error })
  }
}

const inflight = createInflight()

const pendingWrites = new Map<string, Promise<void>>()

function writeAfterLoad(id: CacheBucketId, key: string, slot: ResolvedSlot, joinKey: string, value: unknown): void {
  const write = writeEntry(id, key, slot, value).finally(() => {
    if (pendingWrites.get(joinKey) === write) {
      pendingWrites.delete(joinKey)
    }
  })
  pendingWrites.set(joinKey, write)
}

export async function __flushCacheWritesForTests(): Promise<void> {
  while (pendingWrites.size > 0) {
    await Promise.all(pendingWrites.values())
  }
}

export async function through<K extends CacheBucketId, V>(
  id: K,
  params: CacheParamsMap[K],
  loader: () => Promise<V>,
  options: { onHit?: (value: V) => void } = {},
): Promise<V> {
  const behavior = BEHAVIORS[id]
  const { key, slot } = keyFor(id, params)
  const bypassRead = behavior.devBypass === true && !import.meta.env.PROD
  const joinKey = `${id}:${key}`
  let result: 'hit' | 'miss' = 'miss'
  let coalesced = false

  return withSpanAsync('cache.lookup', { attributes: { 'cache.bucket': id } }, async (span) => {
    try {
      if (!bypassRead) {
        const hit = await readEntry<V>(id, key)
        if (hit !== null) {
          result = 'hit'
          options.onHit?.(hit)
          return hit
        }
      }
      coalesced = inflight.has(joinKey)
      const value = await inflight(joinKey, async () => {
        if (!bypassRead) {
          const hit = await readEntry<V>(id, key)
          if (hit !== null) {
            result = 'hit'
            options.onHit?.(hit)
            return hit
          }
        }
        const loaded = await loader()
        if (behavior.cacheWhen === undefined || behavior.cacheWhen(loaded)) {
          writeAfterLoad(id, key, slot, joinKey, loaded)
        }
        return loaded
      })
      return value
    } finally {
      span.setAttributes({ 'cache.result': result, 'cache.coalesced': coalesced })
      span.setStatus('ok')
      recordCacheLookup(id, result, coalesced)
    }
  })
}

export async function get<K extends CacheBucketId, V>(id: K, params: CacheParamsMap[K]): Promise<V | null> {
  const { key } = keyFor(id, params)
  const joinKey = `read:${id}:${key}`
  let result: 'hit' | 'miss' = 'miss'
  const coalesced = inflight.has(joinKey)

  return withSpanAsync('cache.lookup', { attributes: { 'cache.bucket': id } }, async (span) => {
    try {
      const value = await inflight(joinKey, () => readEntry<V>(id, key))
      result = value === null ? 'miss' : 'hit'
      return value
    } finally {
      span.setAttributes({ 'cache.result': result, 'cache.coalesced': coalesced })
      span.setStatus('ok')
      recordCacheLookup(id, result, coalesced)
    }
  })
}

export async function set<K extends CacheBucketId>(id: K, params: CacheParamsMap[K], value: unknown): Promise<void> {
  const { key, slot } = keyFor(id, params)
  await writeEntry(id, key, slot, value)
}

export function clear(id: CacheBucketId): void {
  clearMemoryBucket(id)
  try {
    unlinkBucketEntriesSync(id)
  } catch (error) {
    log.warn('cache bucket clear failed', { bucket: id, error })
  }
}

export function evictBucketMemory(id: CacheBucketId): void {
  clearMemoryBucket(id)
}

export function clearLocalizedOutputs(): void {
  let failure: unknown
  for (const id of ['feed', 'calendar', 'og', 'sitemap'] as const) {
    clearMemoryBucket(id)
    try {
      trashBucketSync(id)
    } catch (error) {
      failure ??= error
    }
  }
  if (failure !== undefined) {
    throw failure
  }
}

const counterMemo = new Map<CacheBucketId, Promise<number>>()

function assertCounter(id: CacheBucketId): void {
  if (BEHAVIORS[id].counter !== true) {
    throw new Error(`cache '${id}' declares no counter`)
  }
}

export function resetCacheCounterMemo(): void {
  counterMemo.clear()
}

export function getCounter(id: CacheBucketId): Promise<number> {
  assertCounter(id)
  let memo = counterMemo.get(id)
  if (memo === undefined) {
    memo = readGeneration(id).catch((error: unknown) => {
      counterMemo.delete(id)
      log.warn('cache counter read failed', { bucket: id, error })
      return 0
    })
    counterMemo.set(id, memo)
  }
  return memo
}

export function bumpCounter(id: CacheBucketId): number | null {
  assertCounter(id)
  try {
    const generation = bumpGeneration(id)
    counterMemo.set(id, Promise.resolve(generation))
    log.info('cache counter bumped', { bucket: id, generation })
    return generation
  } catch (error: unknown) {
    log.warn('cache counter bump failed', { bucket: id, error })
    return null
  }
}

export function isCounterBucket(id: CacheBucketId): boolean {
  return BEHAVIORS[id].counter === true
}

export async function wipeCacheForRestore(): Promise<void> {
  wipeMemoryCache()
  resetRpcCacheStore()
  try {
    await wipeFileCache()
  } finally {
    resetCacheCounterMemo()
  }
}

export function __resetCacheCountersForTests(): void {
  resetCacheCounterMemo()
}

registerProductStateReset(__resetCacheCountersForTests)
