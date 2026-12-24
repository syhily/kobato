import { Readable } from 'node:stream'
import { ReadableStream as NodeWebReadableStream } from 'node:stream/web'

export function nodeReadableFromFetchBody(body: unknown): Readable {
  if (!(body instanceof NodeWebReadableStream)) {
    throw new TypeError('Expected a Node.js ReadableStream for Fetch body')
  }
  return Readable.fromWeb(body)
}
