import { ReadableStream, TransformStream, WritableStream } from 'node:stream/web'

export function installWebStreamGlobals(): void {
  if (globalThis.ReadableStream === undefined) {
    Object.defineProperty(globalThis, 'ReadableStream', { value: ReadableStream, configurable: true, writable: true })
    Object.defineProperty(globalThis, 'WritableStream', { value: WritableStream, configurable: true, writable: true })
    Object.defineProperty(globalThis, 'TransformStream', { value: TransformStream, configurable: true, writable: true })
  }
}
