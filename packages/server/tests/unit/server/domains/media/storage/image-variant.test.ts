import { Buffer } from 'node:buffer'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface TransformCall {
  input: { width: number; height: number; quality: number; format: string }
  output: Promise<{ kind: 'image'; buffer: Buffer } | { kind: 'passthrough' }>
}

const transformMock = vi.hoisted(() => ({
  transformImageBuffer: vi.fn<(input: TransformCall['input'], operation: string) => TransformCall['output']>(),
}))

vi.mock('@kobato/server/infra/image/process', () => transformMock)

import {
  DEFAULT_VARIANT_QUALITY,
  negotiateImageFormat,
  resolveImageVariant,
  sourceImageFormat,
} from '@kobato/server/domains/media/storage/image-variant'
import { __resetMemoryCacheForTests } from '@kobato/server/infra/cache/memory-store'
import { __flushCacheWritesForTests, __resetCacheCountersForTests, clear } from '@kobato/server/infra/cache/registry'

let root = ''
const sourcePath = () => path.join(root, 'cover.jpg')
const SOURCE_BYTES = Buffer.from('source-bytes')
const TRANSFORMED = Buffer.alloc(96 * 1024, 7)
const IMAGE = { kind: 'image', buffer: TRANSFORMED } as const
const PASSTHROUGH = { kind: 'passthrough' } as const

const source = (etag = '"13-1700000000000"') => ({ absPath: sourcePath(), size: SOURCE_BYTES.length, etag })
const request = { width: 320, height: 240, quality: null }

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'image-variant-'))
  writeFileSync(sourcePath(), SOURCE_BYTES)
  clear('imageVariant')
  __resetMemoryCacheForTests()
  __resetCacheCountersForTests()
  transformMock.transformImageBuffer.mockReset()
  transformMock.transformImageBuffer.mockResolvedValue(IMAGE)
})

afterEach(async () => {
  await __flushCacheWritesForTests()
  rmSync(root, { recursive: true, force: true })
})

describe('domains/media/storage/image-variant — sourceImageFormat', () => {
  it('maps raster extensions and leaves vectors and unknown keys alone', () => {
    expect(sourceImageFormat('images/2026/01/a.jpg')).toBe('jpeg')
    expect(sourceImageFormat('images/categories/news.JPEG')).toBe('jpeg')
    expect(sourceImageFormat('images/a.png')).toBe('png')
    expect(sourceImageFormat('images/a.webp')).toBe('webp')
    expect(sourceImageFormat('images/a.avif')).toBe('avif')
    expect(sourceImageFormat('images/a.gif')).toBeNull()
    expect(sourceImageFormat('branding/logo.svg')).toBeNull()
    expect(sourceImageFormat('musics/cover')).toBeNull()
  })
})

describe('domains/media/storage/image-variant — negotiateImageFormat', () => {
  it('prefers avif over webp at equal weight, then the source container', () => {
    expect(negotiateImageFormat('image/avif,image/webp,image/*,*/*;q=0.8', 'jpeg')).toBe('avif')
    expect(negotiateImageFormat('image/webp,image/*,*/*', 'jpeg')).toBe('webp')
    expect(negotiateImageFormat('image/png,image/*;q=0.8', 'png')).toBe('png')
    expect(negotiateImageFormat(undefined, 'jpeg')).toBe('jpeg')
    expect(negotiateImageFormat('*/*', 'jpeg')).toBe('jpeg')
  })

  it('follows the client quality weights between avif and webp', () => {
    expect(negotiateImageFormat('image/webp;q=1,image/avif;q=0.5,*/*', 'jpeg')).toBe('webp')
    expect(negotiateImageFormat('image/avif;q=0.5, image/webp;q=0.4, */*', 'jpeg')).toBe('avif')
    expect(negotiateImageFormat('image/avif;q=0,image/webp,*/*', 'jpeg')).toBe('webp')
    expect(negotiateImageFormat('image/avif;q=0.0, image/webp; q=0, */*', 'jpeg')).toBe('jpeg')
  })
})

describe('domains/media/storage/image-variant — resolveImageVariant', () => {
  it('passes keys it cannot transform through without touching the worker', async () => {
    expect(await resolveImageVariant(source(), 'branding/logo.svg', request, 'image/webp')).toEqual({
      kind: 'passthrough',
    })
    expect(transformMock.transformImageBuffer).not.toHaveBeenCalled()
  })

  it('transforms the stored bytes with the request, the negotiated format, and the default quality', async () => {
    const resolution = await resolveImageVariant(source(), 'images/cover.jpg', request, 'image/avif,image/webp,*/*')

    expect(resolution).toEqual({ kind: 'variant', buffer: TRANSFORMED, contentType: 'image/avif' })
    expect(transformMock.transformImageBuffer).toHaveBeenCalledTimes(1)
    const [input, operation] = transformMock.transformImageBuffer.mock.calls[0]!
    expect(input).toEqual({
      buffer: SOURCE_BYTES,
      width: 320,
      height: 240,
      quality: DEFAULT_VARIANT_QUALITY,
      format: 'avif',
    })
    expect(operation).toBe('storage.variant')
  })

  it('honours an explicit quality and falls back to the source container without a modern accept', async () => {
    await resolveImageVariant(source(), 'images/cover.png', { width: 64, height: 64, quality: 55 }, 'image/png')
    expect(transformMock.transformImageBuffer.mock.calls[0]![0]).toMatchObject({ quality: 55, format: 'png' })
  })

  it('serves a repeated request from the cache instead of the worker', async () => {
    const first = await resolveImageVariant(source(), 'images/cover.jpg', request, 'image/webp')
    await __flushCacheWritesForTests()
    __resetMemoryCacheForTests()
    const second = await resolveImageVariant(source(), 'images/cover.jpg', request, 'image/webp')

    expect(second).toEqual(first)
    expect(transformMock.transformImageBuffer).toHaveBeenCalledTimes(1)
  })

  it('keys the variant on the source etag and the negotiated format', async () => {
    await resolveImageVariant(source(), 'images/cover.jpg', request, 'image/webp')
    await resolveImageVariant(source(), 'images/cover.jpg', request, undefined)
    await resolveImageVariant(source('"13-1700000000001"'), 'images/cover.jpg', request, 'image/webp')
    expect(transformMock.transformImageBuffer).toHaveBeenCalledTimes(3)
    expect(transformMock.transformImageBuffer.mock.calls.map(([input]) => input.format)).toEqual([
      'webp',
      'jpeg',
      'webp',
    ])
  })

  it('remembers an animated source as a passthrough instead of decoding it again', async () => {
    transformMock.transformImageBuffer.mockResolvedValue(PASSTHROUGH)
    const first = await resolveImageVariant(source(), 'images/banner.webp', request, 'image/webp')
    await __flushCacheWritesForTests()
    __resetMemoryCacheForTests()
    const second = await resolveImageVariant(source(), 'images/banner.webp', request, 'image/webp')

    expect(first).toEqual({ kind: 'passthrough' })
    expect(second).toEqual({ kind: 'passthrough' })
    expect(transformMock.transformImageBuffer).toHaveBeenCalledTimes(1)
  })

  it('answers failed and caches nothing when the worker rejects the bytes', async () => {
    transformMock.transformImageBuffer.mockRejectedValue(new Error('unsupported image'))
    expect(await resolveImageVariant(source(), 'images/cover.jpg', request, 'image/webp')).toEqual({ kind: 'failed' })
    await __flushCacheWritesForTests()

    transformMock.transformImageBuffer.mockResolvedValue(IMAGE)
    expect(await resolveImageVariant(source(), 'images/cover.jpg', request, 'image/webp')).toEqual({
      kind: 'variant',
      buffer: TRANSFORMED,
      contentType: 'image/webp',
    })
    expect(transformMock.transformImageBuffer).toHaveBeenCalledTimes(2)
  })
})
