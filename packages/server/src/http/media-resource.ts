import type { MediaResourceOutput, RangeNotSatisfiable, ResourceNotModified } from '@kobato/api/contracts/primitives'
import type { StoredLocalObject } from '@kobato/server/domains/storage/local-object'
import type { HandlerContext } from '@kobato/server/http/orpc-base'

import { RESOURCE_STREAM_HEADER } from '@kobato/api/client/resource-stream'
import { openStoredLocalObject } from '@kobato/server/domains/storage/local-object'

export interface MediaRepresentation {
  contentType: string
  cacheControl: string
  vary?: string
}

export interface MediaFileHeadersInput {
  ifNoneMatch: string | undefined
  range: string | undefined
}

export interface MediaBody {
  size: number
  etag: string
  open(start?: number, end?: number): ReadableStream<Uint8Array>
}

export function parseByteRange(
  header: string | undefined,
  size: number,
): { start: number; end: number } | 'unsatisfiable' | null {
  if (header === undefined || !header.startsWith('bytes=')) {
    return null
  }
  const spec = header.slice(6).trim()
  if (spec.includes(',')) {
    return null
  }
  const [startRaw, endRaw] = spec.split('-')
  let start: number
  let end: number
  if (startRaw === '') {
    const n = Number.parseInt(endRaw, 10)
    if (!Number.isFinite(n) || n <= 0) {
      return 'unsatisfiable'
    }
    start = Math.max(0, size - n)
    end = size - 1
  } else {
    start = Number.parseInt(startRaw, 10)
    end = endRaw === '' ? size - 1 : Number.parseInt(endRaw, 10)
    if (!Number.isFinite(start) || (!Number.isFinite(end) && endRaw !== '')) {
      return null
    }
  }
  if (start < 0 || start >= size || end < start) {
    return 'unsatisfiable'
  }
  return { start, end: Math.min(end, size - 1) }
}

export function mediaMatchesValidator(ifNoneMatch: string | undefined, etag: string): boolean {
  return ifNoneMatch !== undefined && (ifNoneMatch === etag || ifNoneMatch === '*')
}

export type MediaFileAnswer =
  | { kind: 'not-modified'; answer: ResourceNotModified }
  | { kind: 'range-not-satisfiable'; answer: RangeNotSatisfiable }
  | { kind: 'stream'; output: ReadableStream<Uint8Array>; status: number; headers: Record<string, string> }

export function mediaBodyAnswer(
  body: MediaBody,
  input: MediaFileHeadersInput,
  representation: MediaRepresentation,
): MediaFileAnswer {
  const cacheControl = `${representation.cacheControl}, no-transform`
  const varyFields: { vary?: string } = representation.vary === undefined ? {} : { vary: representation.vary }
  const varyHeader: Record<string, string> = representation.vary === undefined ? {} : { Vary: representation.vary }
  if (mediaMatchesValidator(input.ifNoneMatch, body.etag)) {
    return {
      kind: 'not-modified',
      answer: {
        kind: 'not-modified',
        etag: body.etag,
        contentType: representation.contentType,
        cacheControl,
        contentLanguage: null,
        ...varyFields,
      },
    }
  }
  const baseHeaders: Record<string, string> = {
    'Content-Type': representation.contentType,
    'Cache-Control': cacheControl,
    ETag: body.etag,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    ...varyHeader,
  }
  const range = parseByteRange(input.range, body.size)
  if (range === 'unsatisfiable') {
    return {
      kind: 'range-not-satisfiable',
      answer: {
        kind: 'range-not-satisfiable',
        etag: body.etag,
        contentRange: `bytes */${body.size}`,
        contentType: representation.contentType,
        cacheControl,
        contentLanguage: null,
        ...varyFields,
      },
    }
  }
  if (range !== null) {
    const { start, end } = range
    return {
      kind: 'stream',
      output: body.open(start, end),
      status: 206,
      headers: {
        ...baseHeaders,
        'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${body.size}`,
      },
    }
  }
  return {
    kind: 'stream',
    output: body.open(),
    status: 200,
    headers: { ...baseHeaders, 'Content-Length': String(body.size) },
  }
}

export function mediaFileAnswer(
  object: StoredLocalObject,
  input: MediaFileHeadersInput,
  representation: MediaRepresentation,
): MediaFileAnswer {
  return mediaBodyAnswer(
    { size: object.size, etag: object.etag, open: (start, end) => openStoredLocalObject(object.absPath, start, end) },
    input,
    representation,
  )
}

export function mediaBufferBody(buffer: Buffer, etag: string): MediaBody {
  return {
    size: buffer.byteLength,
    etag,
    open(start, end) {
      const slice = start === undefined ? buffer : buffer.subarray(start, (end ?? buffer.byteLength - 1) + 1)
      return new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(slice))
          controller.close()
        },
      })
    },
  }
}

export function mediaAnswerOutput(context: HandlerContext, answer: MediaFileAnswer): MediaResourceOutput {
  if (answer.kind === 'stream') {
    context.responseHeaders.set(RESOURCE_STREAM_HEADER, String(answer.status))
    for (const [name, value] of Object.entries(answer.headers)) {
      context.responseHeaders.set(name, value)
    }
    return answer.output
  }
  return answer.answer
}
