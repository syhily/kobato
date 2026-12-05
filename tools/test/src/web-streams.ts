import { ReadableStream, TextDecoderStream, TextEncoderStream, TransformStream, WritableStream } from 'node:stream/web'

type StreamGlobalName =
  | 'ReadableStream'
  | 'WritableStream'
  | 'TransformStream'
  | 'TextEncoderStream'
  | 'TextDecoderStream'

function define(name: StreamGlobalName, value: unknown): void {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
}

export function installWebStreamGlobals(): void {
  defineIfMissing('ReadableStream', ReadableStream)
  defineIfMissing('WritableStream', WritableStream)
  defineIfMissing('TransformStream', TransformStream)
  if (globalThis.TextEncoderStream !== undefined && globalThis.TextDecoderStream !== undefined) {
    return
  }
  define('ReadableStream', ReadableStream)
  define('WritableStream', WritableStream)
  define('TransformStream', TransformStream)
  define('TextEncoderStream', TextEncoderStream)
  define('TextDecoderStream', TextDecoderStream)
}

function defineIfMissing(name: StreamGlobalName, value: unknown): void {
  if (globalThis[name] === undefined) {
    define(name, value)
  }
}
