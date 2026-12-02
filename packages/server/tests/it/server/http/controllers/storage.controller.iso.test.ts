import type { StorageObjectInput } from '@kobato/api/contracts/public/storage'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { contentTypeForKey } from '@kobato/server/infra/storage/key-policy'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { call } from '@orpc/server'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const { storageRouter } = await import('@kobato/server/http/controllers/public/storage.controller')
const { __setStorageDirForTests } = await import('@kobato/server/infra/data-paths')
const { RESOURCE_STREAM_HEADER } = await import('@kobato/api/client/resource-stream')

const PHOTO_WIDTH = 96
const PHOTO_HEIGHT = 48
const PHOTO_JPEG = await sharp({
  create: { width: PHOTO_WIDTH, height: PHOTO_HEIGHT, channels: 3, background: { r: 200, g: 120, b: 40 } },
})
  .jpeg({ quality: 90 })
  .toBuffer()
const ANIMATION_FRAMES = 3
const ANIMATION_RAW = Buffer.alloc(PHOTO_WIDTH * PHOTO_HEIGHT * ANIMATION_FRAMES * 4)
for (let frame = 0; frame < ANIMATION_FRAMES; frame += 1) {
  for (let pixel = 0; pixel < PHOTO_WIDTH * PHOTO_HEIGHT; pixel += 1) {
    const offset = (frame * PHOTO_WIDTH * PHOTO_HEIGHT + pixel) * 4
    ANIMATION_RAW[offset] = (frame * 80) & 0xff
    ANIMATION_RAW[offset + 1] = 120
    ANIMATION_RAW[offset + 2] = 40
    ANIMATION_RAW[offset + 3] = 255
  }
}
const ANIMATED_WEBP = await sharp(ANIMATION_RAW, {
  raw: { width: PHOTO_WIDTH, height: PHOTO_HEIGHT * ANIMATION_FRAMES, channels: 4, pageHeight: PHOTO_HEIGHT },
})
  .webp({ loop: 0, delay: 100 })
  .toBuffer()

const db = getTestDb()

const root = mkdtempSync(join(tmpdir(), 'storage-procedure-'))
__setStorageDirForTests(root)

beforeAll(() => {
  mkdirSync(`${root}/images`, { recursive: true })
  mkdirSync(`${root}/musics`, { recursive: true })
  mkdirSync(`${root}/branding`, { recursive: true })
  mkdirSync(`${root}/backup`, { recursive: true })
  mkdirSync(`${root}/private`, { recursive: true })
  writeFileSync(`${root}/images/a.jpg`, 'img')
  writeFileSync(`${root}/musics/b.mp3`, 'aud')
  writeFileSync(`${root}/musics/t.flac`, 'flac')
  writeFileSync(`${root}/branding/c.svg`, '<svg/>')
  writeFileSync(`${root}/backup/backup-2026-01-01T00-00-00.sql.gz`, 'dump')
  writeFileSync(`${root}/private/secret.txt`, 'shh')
  writeFileSync(`${root}/.env`, 'SECRET=1')
  writeFileSync(`${root}/images/.hidden`, 'hid')
  writeFileSync(`${root}/images/photo.jpg`, PHOTO_JPEG)
  writeFileSync(`${root}/images/banner.webp`, ANIMATED_WEBP)
})

afterAll(() => {
  __setStorageDirForTests(null)
  rmSync(root, { recursive: true, force: true })
})

const callObject = (input: StorageObjectInput) => call(storageRouter.object, input, { context: makePublicCtx({ db }) })

function seedStorageEnabled(enabled: boolean, assetHost = 'assets.example.com') {
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    assets: {
      ...TEST_BLOG_SETTINGS_BUNDLE.assets!,
      asset: { scheme: 'https', host: assetHost },
      storage: { ...TEST_BLOG_SETTINGS_BUNDLE.assets!.storage, enabled },
    },
  })
}

describe('storageRouter.object (local driver)', () => {
  beforeEach(() => {
    seedStorageEnabled(false)
  })

  it('streams the allowlisted public namespaces with their content types', async () => {
    for (const [path, contentType] of [
      ['/storage/images/a.jpg', 'image/jpeg'],
      ['/storage/musics/b.mp3', 'audio/mpeg'],
      ['/storage/branding/c.svg', 'image/svg+xml'],
      ['/storage/musics/t.flac', 'audio/flac'],
    ] as const) {
      const ctx = makePublicCtx({ db })
      const answer = await call(storageRouter.object, { path }, { context: ctx })
      expect(answer).toBeInstanceOf(ReadableStream)
      expect(unsafeCtxHeader(ctx, RESOURCE_STREAM_HEADER)).toBe('200')
      expect(unsafeCtxHeader(ctx, 'Content-Type')).toBe(contentType)
      expect(unsafeCtxHeader(ctx, 'Cache-Control')).toBe('public, max-age=31536000, immutable, no-transform')
      expect(unsafeCtxHeader(ctx, 'Accept-Ranges')).toBe('bytes')
      expect(unsafeCtxHeader(ctx, 'X-Content-Type-Options')).toBe('nosniff')
      expect(unsafeCtxHeader(ctx, 'ETag')).toMatch(/^"\d+-\d+"$/)
    }
  })

  it('pipes the stored bytes through the stream answer', async () => {
    const answer = unsafeCast<ReadableStream<Uint8Array>>(await callObject({ path: '/storage/images/a.jpg' }))
    const chunks: string[] = []
    for await (const chunk of answer) {
      chunks.push(new TextDecoder().decode(chunk))
    }
    expect(chunks.join('')).toBe('img')
  })

  it('answers a 206 slice with Content-Range for a valid single range', async () => {
    const ctx = makePublicCtx({ db })
    const answer = await call(
      storageRouter.object,
      { path: '/storage/musics/b.mp3', range: 'bytes=0-1' },
      { context: ctx },
    )
    expect(answer).toBeInstanceOf(ReadableStream)
    expect(unsafeCtxHeader(ctx, RESOURCE_STREAM_HEADER)).toBe('206')
    expect(unsafeCtxHeader(ctx, 'Content-Range')).toBe('bytes 0-1/3')
    expect(unsafeCtxHeader(ctx, 'Content-Length')).toBe('2')
  })

  it('answers not-modified for a matching etag and range-not-satisfiable with bytes */size', async () => {
    const ctx = makePublicCtx({ db })
    await call(storageRouter.object, { path: '/storage/musics/b.mp3' }, { context: ctx })
    const etag = unsafeCtxHeader(ctx, 'ETag')!
    const cached = await call(
      storageRouter.object,
      { path: '/storage/musics/b.mp3', ifNoneMatch: etag },
      { context: ctx },
    )
    expect(cached).toMatchObject({ kind: 'not-modified', etag, contentLanguage: null })
    const unsatisfiable = await callObject({ path: '/storage/musics/b.mp3', range: 'bytes=999-' })
    expect(unsatisfiable).toMatchObject({ kind: 'range-not-satisfiable', contentRange: 'bytes */3' })
  })

  it('refuses to serve a database backup, private namespaces, dotfiles, and unknown namespaces (P0)', async () => {
    await expect(callObject({ path: '/storage/backup/backup-2026-01-01T00-00-00.sql.gz' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    await expect(callObject({ path: '/storage/private/secret.txt' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(callObject({ path: '/storage/.env' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(callObject({ path: '/storage/images/.hidden' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(callObject({ path: '/storage/unknown/x.txt' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(callObject({ path: '/storage/images/a.jpg/../b.mp3' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(callObject({ path: '/storage/images/' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('answers NOT_FOUND for a path outside the storage route', async () => {
    await expect(callObject({ path: '/fonts/embedded/escape' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(callObject({ path: '/etc/passwd' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('answers BAD_REQUEST for an undecodable key', async () => {
    await expect(callObject({ path: '/storage/%zz' })).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })

  it('answers NOT_FOUND for a well-formed key with no object on disk', async () => {
    await expect(callObject({ path: '/storage/images/missing.jpg' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

describe('storageRouter.object (s3 primary)', () => {
  beforeEach(() => {
    seedStorageEnabled(true)
  })

  it('302s an allowlisted key to the current public base, preserving the query string', async () => {
    const answer = await call(
      storageRouter.object,
      { path: '/storage/images/a.jpg', search: '?v=123' },
      { context: makePublicCtx({ db }) },
    )
    expect(answer).toEqual({
      kind: 'redirect',
      location: 'https://assets.example.com/images/a.jpg?v=123',
      cacheControl: 'public, max-age=300',
    })
  })

  it('keeps the namespace allowlist ahead of the redirect (private keys 404, never redirect)', async () => {
    await expect(
      call(
        storageRouter.object,
        { path: '/storage/backup/backup-2026-01-01T00-00-00.sql.gz', search: '?v=1' },
        { context: makePublicCtx({ db }) },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('applies the CDN transform template when w and h are present', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      assets: {
        ...TEST_BLOG_SETTINGS_BUNDLE.assets!,
        asset: { scheme: 'https', host: 'assets.example.com' },
        storage: {
          ...TEST_BLOG_SETTINGS_BUNDLE.assets!.storage,
          enabled: true,
          urlTemplate: 'https://cdn.example.com/{width}x{height}/q{quality}/{src}',
        },
      },
    })
    const answer = await call(
      storageRouter.object,
      { path: '/storage/images/a.jpg', search: '?w=320&h=240&q=75' },
      { context: makePublicCtx({ db }) },
    )
    expect(answer).toMatchObject({
      kind: 'redirect',
      location: 'https://cdn.example.com/320x240/q75/https://assets.example.com/images/a.jpg',
      cacheControl: 'public, max-age=300',
    })
  })

  it('follows asset host updates immediately', async () => {
    seedStorageEnabled(true, 'cdn2.example.com')
    const answer = await callObject({ path: '/storage/musics/b.mp3' })
    expect(answer).toMatchObject({ kind: 'redirect', location: 'https://cdn2.example.com/musics/b.mp3' })
  })

  it('answers SERVICE_UNAVAILABLE when S3 is active but the public base is unconfigured', async () => {
    seedStorageEnabled(true, '')
    await expect(callObject({ path: '/storage/images/a.jpg' })).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' })
  })
})

function unsafeCtxHeader(ctx: unknown, name: string): string | null {
  const headers = unsafeCast<{ responseHeaders: Headers }>(ctx).responseHeaders
  return headers.get(name)
}

const BROWSER_ACCEPT = 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'

async function readStream(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk))
  }
  return Buffer.concat(chunks)
}

async function callTransform(input: StorageObjectInput) {
  const ctx = makePublicCtx({ db })
  const answer = await call(storageRouter.object, input, { context: ctx })
  return { answer, ctx, header: (name: string) => unsafeCtxHeader(ctx, name) }
}

describe('storageRouter.object (local driver, w/h/q transforms)', () => {
  beforeEach(() => {
    seedStorageEnabled(false)
  })

  it('resizes and re-encodes a stored raster in the negotiated modern format with an Accept-varying answer', async () => {
    const { answer, header } = await callTransform({
      path: '/storage/images/photo.jpg',
      search: '?w=24&h=12&q=70',
      accept: BROWSER_ACCEPT,
    })
    expect(answer).toBeInstanceOf(ReadableStream)
    expect(header(RESOURCE_STREAM_HEADER)).toBe('200')
    expect(header('Content-Type')).toBe('image/avif')
    expect(header('Vary')).toBe('Accept')
    expect(header('ETag')).toMatch(/^"[0-9a-f]{32}"$/)
    expect(header('Cache-Control')).toBe('public, max-age=31536000, immutable, no-transform')
    expect(header('Accept-Ranges')).toBe('bytes')
    expect(header('X-Content-Type-Options')).toBe('nosniff')
    const meta = await sharp(await readStream(unsafeCast<ReadableStream<Uint8Array>>(answer))).metadata()
    expect(meta.format).toBe('heif')
    expect(meta.compression).toBe('av1')
    expect(meta.width).toBe(24)
    expect(meta.height).toBe(12)
  })

  it('keeps the source container for a client that accepts neither avif nor webp', async () => {
    const { answer, header } = await callTransform({
      path: '/storage/images/photo.jpg',
      search: '?w=24&h=12',
      accept: 'image/png,image/jpeg;q=0.9,*/*;q=0.8',
    })
    expect(header('Content-Type')).toBe('image/jpeg')
    const meta = await sharp(await readStream(unsafeCast<ReadableStream<Uint8Array>>(answer))).metadata()
    expect(meta.format).toBe('jpeg')
    expect(meta.width).toBe(24)
    expect(meta.height).toBe(12)
  })

  it('never enlarges a source smaller than the requested box', async () => {
    const { answer } = await callTransform({
      path: '/storage/images/photo.jpg',
      search: `?w=1024&h=512`,
      accept: 'image/webp',
    })
    const meta = await sharp(await readStream(unsafeCast<ReadableStream<Uint8Array>>(answer))).metadata()
    expect(meta.width).toBe(PHOTO_WIDTH)
    expect(meta.height).toBe(PHOTO_HEIGHT)
  })

  it('answers not-modified on a matching ETag and a byte range on the variant, both carrying Vary', async () => {
    const first = await callTransform({ path: '/storage/images/photo.jpg', search: '?w=24&h=12', accept: 'image/webp' })
    const etag = first.header('ETag')!
    const cached = await callTransform({
      path: '/storage/images/photo.jpg',
      search: '?w=24&h=12',
      accept: 'image/webp',
      ifNoneMatch: etag,
    })
    expect(cached.answer).toEqual({
      kind: 'not-modified',
      etag,
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000, immutable, no-transform',
      contentLanguage: null,
      vary: 'Accept',
    })

    const slice = await callTransform({
      path: '/storage/images/photo.jpg',
      search: '?w=24&h=12',
      accept: 'image/webp',
      range: 'bytes=0-3',
    })
    expect(slice.header(RESOURCE_STREAM_HEADER)).toBe('206')
    expect(slice.header('Content-Length')).toBe('4')
    const variantBytes = await readStream(unsafeCast<ReadableStream<Uint8Array>>(first.answer))
    expect(slice.header('Content-Range')).toBe(`bytes 0-3/${variantBytes.length}`)
    expect(slice.header('Vary')).toBe('Accept')

    const unsatisfiable = await callTransform({
      path: '/storage/images/photo.jpg',
      search: '?w=24&h=12',
      accept: 'image/webp',
      range: 'bytes=999999-',
    })
    expect(unsatisfiable.answer).toMatchObject({ kind: 'range-not-satisfiable', etag, vary: 'Accept' })
  })

  it('serves the original bytes when the key is not a transformable raster or no complete w/h pair is present', async () => {
    for (const input of [
      { path: '/storage/branding/c.svg', search: '?w=8&h=8' },
      { path: '/storage/images/photo.jpg', search: '?w=24' },
      { path: '/storage/images/photo.jpg', search: '?w=99999&h=8' },
      { path: '/storage/images/photo.jpg', search: '?w=8&h=8.5' },
    ] as const) {
      const { answer, header } = await callTransform({ ...input, accept: BROWSER_ACCEPT })
      expect(header('Content-Type')).toBe(contentTypeForKey(input.path))
      expect(header('Vary')).toBeNull()
      expect(header('ETag')).toMatch(/^"\d+-\d+"$/)
      expect(await readStream(unsafeCast<ReadableStream<Uint8Array>>(answer))).toEqual(
        readFileSync(`${root}/${input.path.slice('/storage/'.length)}`),
      )
    }
  })

  it('answers a failed transform with the original bytes under a short freshness that still varies by Accept', async () => {
    const { answer, header } = await callTransform({
      path: '/storage/images/a.jpg',
      search: '?w=8&h=8',
      accept: BROWSER_ACCEPT,
    })
    expect(header(RESOURCE_STREAM_HEADER)).toBe('200')
    expect(header('Content-Type')).toBe('image/jpeg')
    expect(header('Cache-Control')).toBe('public, max-age=300, no-transform')
    expect(header('Vary')).toBe('Accept')
    expect(await readStream(unsafeCast<ReadableStream<Uint8Array>>(answer))).toEqual(Buffer.from('img'))
  })

  it('serves an animated source untouched rather than flattening it to its first frame', async () => {
    const { answer, header } = await callTransform({
      path: '/storage/images/banner.webp',
      search: '?w=24&h=12',
      accept: BROWSER_ACCEPT,
    })
    expect(header(RESOURCE_STREAM_HEADER)).toBe('200')
    expect(header('Content-Type')).toBe('image/webp')
    expect(header('Cache-Control')).toBe('public, max-age=31536000, immutable, no-transform')
    expect(header('Vary')).toBeNull()
    expect(await readStream(unsafeCast<ReadableStream<Uint8Array>>(answer))).toEqual(ANIMATED_WEBP)
  })

  it('keeps the namespace allowlist ahead of the transform', async () => {
    await expect(
      callTransform({ path: '/storage/private/secret.txt', search: '?w=8&h=8', accept: BROWSER_ACCEPT }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})
