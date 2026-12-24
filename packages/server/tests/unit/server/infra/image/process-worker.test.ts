import { Buffer } from 'node:buffer'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type SharpInstance = {
  rotate: () => SharpInstance
  clone: () => SharpInstance
  resize: (opts: unknown) => SharpInstance
  jpeg: (opts: unknown) => { toBuffer: () => Promise<Buffer> }
  metadata: () => Promise<{ width?: number; height?: number }>
  ensureAlpha: () => SharpInstance
  raw: () => { toBuffer: (opts: unknown) => Promise<{ data: Buffer; info: { width: number; height: number } }> }
}

function mockSharp(opts: {
  width?: number
  height?: number
  buffer?: Buffer
  rgba?: { data: Buffer; width: number; height: number }
  throwOnConstruct?: boolean
  throwOnResize?: boolean
  throwOnEncode?: boolean
}) {
  const meta = { width: opts.width, height: opts.height }
  const staged: SharpInstance = {
    rotate: () => staged,
    clone: () => staged,
    resize: () => {
      if (opts.throwOnResize) {
        throw new Error('resize fail')
      }
      return staged
    },
    jpeg: () => ({
      toBuffer: async () => {
        if (opts.throwOnEncode) {
          throw new Error('encode fail')
        }
        return opts.buffer ?? Buffer.from([0xff, 0xd8, 0xff, 0xd9])
      },
    }),
    metadata: async () => meta,
    ensureAlpha: () => staged,
    raw: () => ({
      toBuffer: async () => ({
        data: opts.rgba?.data ?? Buffer.alloc(4),
        info: { width: opts.rgba?.width ?? 1, height: opts.rgba?.height ?? 1 },
      }),
    }),
  }
  return (_input: unknown) => {
    if (opts.throwOnConstruct) {
      throw new Error('construct fail')
    }
    return staged
  }
}

const sharpMock = vi.hoisted(() => {
  let current: ((input: unknown) => unknown) | null = null
  const fn = Object.assign(
    (input: unknown) => {
      if (current === null) {
        throw new Error('sharp mock not configured')
      }
      return current(input)
    },
    {
      __setMock(next: (input: unknown) => unknown) {
        current = next
      },
    },
  )
  return { fn }
})

vi.mock('sharp', () => ({ default: sharpMock.fn }))

vi.mock('@kobato/api/floor/assets/thumbhash', () => ({
  rgbaToThumbHash: () => new Uint8Array([0, 1, 2, 3]),
}))

import {
  processImageInWorker,
  transformImageInWorker,
  WorkerDomainError,
  type ProcessImageInput,
  type TransformImageInput,
} from '../../../../../src/infra/image/process-worker'

async function run(input: Partial<ProcessImageInput> = {}) {
  return processImageInWorker({
    buffer: Buffer.from('img'),
    jpegQuality: 80,
    ...input,
  })
}

describe('infra/image/process-worker — processImageInWorker', () => {
  it('processes a valid image and returns metadata + thumbhash', async () => {
    sharpMock.fn.__setMock(
      mockSharp({
        width: 128,
        height: 96,
        buffer: Buffer.from([0xff, 0xd8, 0xff]),
        rgba: { data: Buffer.alloc(4 * 128 * 96), width: 128, height: 96 },
      }),
    )
    const result = await run()
    expect(result.width).toBe(128)
    expect(result.height).toBe(96)
    expect(result.byteSize).toBe(result.buffer.byteLength)
    expect(typeof result.thumbhash).toBe('string')
  })

  it('applies resize options when provided', async () => {
    sharpMock.fn.__setMock(
      mockSharp({
        width: 100,
        height: 100,
        buffer: Buffer.from([0xff]),
        rgba: { data: Buffer.alloc(400), width: 10, height: 10 },
      }),
    )
    const result = await run({ resize: { width: 50, height: 50 } })
    expect(result.width).toBe(100)
  })

  it('throws WorkerDomainError when sharp construction fails', async () => {
    sharpMock.fn.__setMock(mockSharp({ throwOnConstruct: true }))
    await expect(run()).rejects.toBeInstanceOf(WorkerDomainError)
  })

  it('throws WorkerDomainError when encode fails', async () => {
    sharpMock.fn.__setMock(mockSharp({ width: 100, height: 100, throwOnEncode: true }))
    await expect(run()).rejects.toBeInstanceOf(WorkerDomainError)
  })

  it('throws WorkerDomainError when dimensions are invalid', async () => {
    sharpMock.fn.__setMock(mockSharp({ width: 0, height: 0 }))
    await expect(run()).rejects.toBeInstanceOf(WorkerDomainError)
  })

  it('rejects decompression bombs whose decoded pixels exceed the cap', async () => {
    sharpMock.fn.__setMock(mockSharp({ width: 10_000, height: 10_000 }))
    await expect(run()).rejects.toMatchObject({ descriptor: { messageKey: 'images.error.worker.tooLarge' } })
  })

  it('accepts images exactly at the pixel ceiling', async () => {
    sharpMock.fn.__setMock(
      mockSharp({
        width: 10_000,
        height: 5_000,
        buffer: Buffer.from([0xff, 0xd8, 0xff]),
        rgba: { data: Buffer.alloc(4), width: 1, height: 1 },
      }),
    )
    const result = await run()
    expect(result.width).toBe(10_000)
  })

  it('WorkerDomainError serialises code / message / issues', () => {
    const err = new WorkerDomainError('BAD_REQUEST', 'boom', [{ message: 'x' }])
    expect(err.code).toBe('BAD_REQUEST')
    expect(err.message).toBe('boom')
    expect(err.issues).toEqual([{ message: 'x' }])
    expect(err.name).toBe('DomainError')
  })
})

interface TransformCalls {
  resize?: unknown
  encoder?: string
  encodeOptions?: unknown
}

function mockTransformSharp(
  calls: TransformCalls,
  opts: { width?: number; height?: number; pages?: number; failEncode?: boolean } = {},
) {
  const encode = (name: string, options: unknown) => {
    calls.encoder = name
    calls.encodeOptions = options
    return {
      toBuffer: async () => {
        if (opts.failEncode) {
          throw new Error('encode fail')
        }
        return Buffer.from([1, 2, 3])
      },
    }
  }
  const staged = {
    rotate: () => staged,
    resize: (resizeOptions: unknown) => {
      calls.resize = resizeOptions
      return staged
    },
    jpeg: (options: unknown) => encode('jpeg', options),
    png: (options: unknown) => encode('png', options),
    webp: (options: unknown) => encode('webp', options),
    avif: (options: unknown) => encode('avif', options),
    metadata: async () => ({ width: opts.width ?? 320, height: opts.height ?? 240, pages: opts.pages }),
  }
  return () => staged
}

const transformCalls: TransformCalls = {}

async function runTransform(overrides: Partial<TransformImageInput> = {}) {
  return transformImageInWorker({
    buffer: Buffer.from('img'),
    width: 160,
    height: 120,
    quality: 80,
    format: 'jpeg',
    ...overrides,
  })
}

describe('infra/image/process-worker — transformImageInWorker', () => {
  beforeEach(() => {
    transformCalls.resize = undefined
    transformCalls.encoder = undefined
    transformCalls.encodeOptions = undefined
  })

  it('resizes to cover without enlarging and returns the encoded bytes', async () => {
    sharpMock.fn.__setMock(mockTransformSharp(transformCalls))
    const result = await runTransform()
    expect(transformCalls.resize).toEqual({ width: 160, height: 120, fit: 'cover', withoutEnlargement: true })
    expect(transformCalls.encoder).toBe('jpeg')
    expect(transformCalls.encodeOptions).toEqual({ quality: 80, mozjpeg: true, progressive: true })
    expect(result).toEqual({ kind: 'image', buffer: Buffer.from([1, 2, 3]) })
  })

  it('encodes webp at the requested quality and avif on its own quality scale', async () => {
    sharpMock.fn.__setMock(mockTransformSharp(transformCalls))
    await runTransform({ format: 'webp' })
    expect(transformCalls.encodeOptions).toEqual({ quality: 80, effort: 4 })
    await runTransform({ format: 'avif' })
    expect(transformCalls.encodeOptions).toEqual({ quality: 60, effort: 2 })
  })

  it('keeps png lossless at quality 100 and quantises below it', async () => {
    sharpMock.fn.__setMock(mockTransformSharp(transformCalls))
    await runTransform({ format: 'png', quality: 100 })
    expect(transformCalls.encodeOptions).toEqual({ compressionLevel: 9 })
    await runTransform({ format: 'png', quality: 80 })
    expect(transformCalls.encodeOptions).toEqual({ compressionLevel: 9, palette: true, quality: 80 })
  })

  it('passes a multi-frame source through untouched instead of flattening it to one frame', async () => {
    sharpMock.fn.__setMock(mockTransformSharp(transformCalls, { pages: 3 }))
    expect(await runTransform()).toEqual({ kind: 'passthrough' })
    expect(transformCalls.resize).toBeUndefined()
    expect(transformCalls.encoder).toBeUndefined()
  })

  it('rejects oversized inputs through the shared decode guard and failed encodes with the re-encode descriptor', async () => {
    sharpMock.fn.__setMock(mockTransformSharp(transformCalls, { width: 10_000, height: 10_000 }))
    await expect(runTransform()).rejects.toMatchObject({ descriptor: { messageKey: 'images.error.worker.tooLarge' } })
    sharpMock.fn.__setMock(mockTransformSharp(transformCalls, { failEncode: true }))
    await expect(runTransform()).rejects.toMatchObject({
      descriptor: { messageKey: 'images.error.worker.reencodeFailed' },
    })
  })
})
