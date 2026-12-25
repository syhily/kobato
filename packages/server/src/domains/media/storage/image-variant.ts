import type { StoredLocalObject } from '@kobato/server/domains/media/storage/local-object'
import type { StorageTransformRequest } from '@kobato/server/domains/media/storage/transform-request'
import type { TransformImageFormat } from '@kobato/server/infra/image/process-worker'

import { through } from '@kobato/server/infra/cache/registry'
import { transformImageBuffer } from '@kobato/server/infra/image/process'

type TransformFn = typeof transformImageBuffer
import { TRANSFORM_CONTENT_TYPE } from '@kobato/server/infra/image/process-worker'
import { getLogger } from '@kobato/server/infra/logger'
import { Buffer } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import z from 'zod'

const imageVariantBufferSchema = z.instanceof(Buffer)

const log = getLogger('storage.image-variant')

const IMAGE_VARIANT_PIPELINE_VERSION = 1
export const DEFAULT_VARIANT_QUALITY = 80

const SOURCE_FORMAT_BY_EXTENSION: ReadonlyMap<string, TransformImageFormat> = new Map([
  ['.jpg', 'jpeg'],
  ['.jpeg', 'jpeg'],
  ['.png', 'png'],
  ['.webp', 'webp'],
  ['.avif', 'avif'],
])

type ImageVariantResolution =
  | { kind: 'variant'; buffer: Buffer; contentType: string }
  | { kind: 'passthrough' }
  | { kind: 'failed' }

export function sourceImageFormat(key: string): TransformImageFormat | null {
  return SOURCE_FORMAT_BY_EXTENSION.get(path.extname(key).toLowerCase()) ?? null
}

function qualityFor(accept: string | undefined, mediaType: string): number {
  if (accept === undefined) {
    return 0
  }
  let best = 0
  for (const range of accept.split(',')) {
    const [type, ...params] = range.split(';').map((part) => part.trim())
    if (type?.toLowerCase() !== mediaType) {
      continue
    }
    const weight = params.find((param) => param.toLowerCase().startsWith('q='))
    const value = weight === undefined ? 1 : Number(weight.slice(2))
    if (Number.isFinite(value)) {
      best = Math.max(best, value)
    }
  }
  return best
}

export function negotiateImageFormat(accept: string | undefined, source: TransformImageFormat): TransformImageFormat {
  const avif = qualityFor(accept, 'image/avif')
  const webp = qualityFor(accept, 'image/webp')
  if (avif > 0 && avif >= webp) {
    return 'avif'
  }
  if (webp > 0) {
    return 'webp'
  }
  return source
}

const PASSTHROUGH_BYTES = Buffer.alloc(0)

export async function resolveImageVariant(
  source: StoredLocalObject,
  key: string,
  request: StorageTransformRequest,
  accept: string | undefined,
  transformFn: TransformFn = transformImageBuffer,
): Promise<ImageVariantResolution> {
  const sourceFormat = sourceImageFormat(key)
  if (sourceFormat === null) {
    return { kind: 'passthrough' }
  }
  const format = negotiateImageFormat(accept, sourceFormat)
  const quality = request.quality ?? DEFAULT_VARIANT_QUALITY
  const variant = `${source.etag}:${request.width}x${request.height}:${quality}:${format}:v${IMAGE_VARIANT_PIPELINE_VERSION}`
  try {
    const cached = await through('imageVariant', { source: key, variant }, imageVariantBufferSchema, async () => {
      const transformed = await transformFn(
        { buffer: await readFile(source.absPath), width: request.width, height: request.height, quality, format },
        'storage.variant',
      )
      return transformed.kind === 'passthrough' ? PASSTHROUGH_BYTES : transformed.buffer
    })
    if (cached.byteLength === 0) {
      return { kind: 'passthrough' }
    }
    return { kind: 'variant', buffer: cached, contentType: TRANSFORM_CONTENT_TYPE[format] }
  } catch (error) {
    log.warn('Image variant transform failed; serving the original', { key, variant, error })
    return { kind: 'failed' }
  }
}
