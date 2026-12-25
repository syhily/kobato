import '@kobato/server/infra/distribution/native-require'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { DomainErrorWire } from '@kobato/server/infra/http/errors'
import type { Metadata, Sharp } from 'sharp'

import { rgbaToThumbHash } from '@kobato/api/floor/assets/thumbhash'
import { parentPort } from 'node:worker_threads'
import sharp from 'sharp'

const THUMBHASH_MAX_DIMENSION = 100
const MAX_INPUT_PIXELS = 50_000_000
const AVIF_QUALITY_SCALE = 0.75
const AVIF_EFFORT = 2
const WEBP_EFFORT = 4

export interface ProcessImageResize {
  width: number
  height: number
  fit?: 'cover' | 'contain' | 'inside' | 'outside' | 'fill'
}

export interface ProcessImageInput {
  buffer: Buffer
  jpegQuality: number
  resize?: ProcessImageResize
}

export interface ProcessedImage {
  buffer: Buffer
  width: number
  height: number
  byteSize: number
  thumbhash: string
}

export type TransformImageFormat = 'jpeg' | 'png' | 'webp' | 'avif'

export interface TransformImageInput {
  buffer: Buffer
  width: number
  height: number
  quality: number
  format: TransformImageFormat
}

export type TransformedImage = { kind: 'image'; buffer: Buffer } | { kind: 'passthrough' }

export type WorkerJob =
  | { type: 'process'; input: ProcessImageInput }
  | { type: 'transform'; input: TransformImageInput }

export type WorkerRequest = WorkerJob & { id: number }

export interface WorkerOkResponse {
  type: 'process:result'
  id: number
  ok: true
  result: ProcessedImage | TransformedImage
}

export interface WorkerErrResponse {
  type: 'process:result'
  id: number
  ok: false
  error: DomainErrorWire
}

export type WorkerResponse = WorkerOkResponse | WorkerErrResponse

type WorkerErrorDescriptor = NonNullable<DomainErrorWire['descriptor']>

export class WorkerDomainError extends Error {
  readonly code: string
  readonly issues?: { message: string; path?: string[] }[]
  readonly descriptor?: WorkerErrorDescriptor
  readonly retryable?: boolean

  constructor(
    code: string,
    message: string,
    issues?: { message: string; path?: string[] }[],
    descriptor?: WorkerErrorDescriptor,
    retryable?: boolean,
  ) {
    super(message)
    this.name = 'DomainError'
    this.code = code
    this.issues = issues
    this.descriptor = descriptor
    this.retryable = retryable
  }
}

const UNREADABLE_TEXT = 'Could not parse the image data'
const UNREADABLE = { messageKey: 'images.error.worker.unreadable' } as const satisfies ErrorMessageDescriptor
const INVALID_DIMENSIONS_TEXT = 'The image dimensions are invalid'
const INVALID_DIMENSIONS = {
  messageKey: 'images.error.worker.invalidDimensions',
} as const satisfies ErrorMessageDescriptor
const TOO_LARGE_TEXT = `The image is too large (limit ${MAX_INPUT_PIXELS / 1_000_000} megapixels)`
const TOO_LARGE = {
  messageKey: 'images.error.worker.tooLarge',
  params: { megapixels: MAX_INPUT_PIXELS / 1_000_000 },
} as const satisfies ErrorMessageDescriptor
const REENCODE_FAILED_TEXT = 'Re-encoding the image failed'
const REENCODE_FAILED = { messageKey: 'images.error.worker.reencodeFailed' } as const satisfies ErrorMessageDescriptor

export const TRANSFORM_CONTENT_TYPE: Record<TransformImageFormat, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
}

function unreadableError(error: unknown): WorkerDomainError {
  return new WorkerDomainError(
    'BAD_REQUEST',
    UNREADABLE_TEXT,
    [{ message: error instanceof Error ? error.message : String(error) }],
    UNREADABLE,
  )
}

function reencodeFailedError(error: unknown): WorkerDomainError {
  return new WorkerDomainError(
    'BAD_REQUEST',
    REENCODE_FAILED_TEXT,
    [{ message: error instanceof Error ? error.message : String(error) }],
    REENCODE_FAILED,
  )
}

async function decodeImage(buffer: Buffer): Promise<{ pipeline: Sharp; pages: number }> {
  let inputMeta: Metadata
  try {
    inputMeta = await sharp(buffer, { failOn: 'error' }).metadata()
  } catch (error) {
    throw unreadableError(error)
  }
  const inputWidth = inputMeta.width ?? 0
  const inputHeight = inputMeta.height ?? 0
  if (!Number.isFinite(inputWidth) || inputWidth <= 0 || !Number.isFinite(inputHeight) || inputHeight <= 0) {
    throw new WorkerDomainError('BAD_REQUEST', INVALID_DIMENSIONS_TEXT, undefined, INVALID_DIMENSIONS)
  }
  if (inputWidth * inputHeight > MAX_INPUT_PIXELS) {
    throw new WorkerDomainError('BAD_REQUEST', TOO_LARGE_TEXT, undefined, TOO_LARGE)
  }

  try {
    return {
      pipeline: sharp(buffer, {
        failOn: 'error',
        limitInputPixels: MAX_INPUT_PIXELS,
        sequentialRead: true,
      }).rotate(),
      pages: inputMeta.pages ?? 1,
    }
  } catch (error) {
    throw unreadableError(error)
  }
}

export async function processImageInWorker(input: ProcessImageInput): Promise<ProcessedImage> {
  const { pipeline } = await decodeImage(input.buffer)

  let normalisedBuffer: Buffer
  try {
    let staged = pipeline.clone()
    if (input.resize !== undefined) {
      staged = staged.resize({
        width: input.resize.width,
        height: input.resize.height,
        fit: input.resize.fit ?? 'cover',
        withoutEnlargement: false,
      })
    }
    normalisedBuffer = await staged.jpeg({ quality: input.jpegQuality, mozjpeg: true, progressive: true }).toBuffer()
  } catch (error) {
    throw reencodeFailedError(error)
  }

  const normalisedMeta = await sharp(normalisedBuffer, { failOn: 'error' }).metadata()
  const width = normalisedMeta.width
  const height = normalisedMeta.height
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new WorkerDomainError('BAD_REQUEST', INVALID_DIMENSIONS_TEXT, undefined, INVALID_DIMENSIONS)
  }

  const thumbhash = await computeThumbhash(normalisedBuffer, width, height)

  return {
    buffer: normalisedBuffer,
    width,
    height,
    byteSize: normalisedBuffer.byteLength,
    thumbhash,
  }
}

export async function transformImageInWorker(input: TransformImageInput): Promise<TransformedImage> {
  const { pipeline, pages } = await decodeImage(input.buffer)
  if (pages > 1) {
    return { kind: 'passthrough' }
  }

  try {
    const staged = pipeline.resize({
      width: input.width,
      height: input.height,
      fit: 'cover',
      withoutEnlargement: true,
    })
    return { kind: 'image', buffer: await encodeTransform(staged, input.format, input.quality).toBuffer() }
  } catch (error) {
    throw reencodeFailedError(error)
  }
}

function encodeTransform(pipeline: Sharp, format: TransformImageFormat, quality: number): Sharp {
  switch (format) {
    case 'jpeg':
      return pipeline.jpeg({ quality, mozjpeg: true, progressive: true })
    case 'png':
      return pipeline.png({ compressionLevel: 9, ...(quality < 100 ? { palette: true, quality } : {}) })
    case 'webp':
      return pipeline.webp({ quality, effort: WEBP_EFFORT })
    case 'avif':
      return pipeline.avif({ quality: Math.round(quality * AVIF_QUALITY_SCALE), effort: AVIF_EFFORT })
  }
}

async function computeThumbhash(imageBuffer: Buffer, sourceWidth: number, sourceHeight: number): Promise<string> {
  const { width, height } = fitInside(sourceWidth, sourceHeight, THUMBHASH_MAX_DIMENSION, THUMBHASH_MAX_DIMENSION)

  const { data, info } = await sharp(imageBuffer, { failOn: 'error' })
    .resize({
      width,
      height,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const hash = rgbaToThumbHash(info.width, info.height, data)
  return Buffer.from(hash).toString('base64')
}

function fitInside(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  const scale = Math.min(1, maxWidth / width, maxHeight / height)
  const targetWidth = Math.max(1, Math.round(width * scale))
  const targetHeight = Math.max(1, Math.round(height * scale))
  return { width: targetWidth, height: targetHeight }
}

if (parentPort !== null) {
  const port = parentPort

  port.on('message', (msg: WorkerRequest) => {
    if (msg?.type !== 'process' && msg?.type !== 'transform') {
      return
    }
    void handle(msg)
      .then((response) => port.postMessage(response))
      .catch((err: unknown) => {
        port.postMessage({
          type: 'process:result',
          id: msg.id,
          ok: false,
          error: {
            name: err instanceof Error ? err.name : 'Error',
            message: err instanceof Error ? err.message : String(err),
          },
        } satisfies WorkerErrResponse)
      })
  })
}

async function handle(req: WorkerRequest): Promise<WorkerResponse> {
  try {
    const result =
      req.type === 'transform' ? await transformImageInWorker(req.input) : await processImageInWorker(req.input)
    return {
      type: 'process:result',
      id: req.id,
      ok: true,
      result,
    } satisfies WorkerOkResponse
  } catch (err) {
    if (err instanceof WorkerDomainError) {
      return {
        type: 'process:result',
        id: req.id,
        ok: false,
        error: {
          name: err.name,
          code: err.code,
          message: err.message,
          issues: err.issues,
          ...(err.descriptor === undefined ? {} : { descriptor: err.descriptor }),
          ...(err.retryable === undefined ? {} : { retryable: err.retryable }),
        },
      } satisfies WorkerErrResponse
    }
    return {
      type: 'process:result',
      id: req.id,
      ok: false,
      error: {
        name: err instanceof Error ? err.name : 'Error',
        message: err instanceof Error ? err.message : String(err),
      },
    } satisfies WorkerErrResponse
  }
}
