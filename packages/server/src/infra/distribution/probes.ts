import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { fontShardBindingSpec } from '@kobato/server/infra/distribution/native-bindings'
import { nativeRequire } from '@kobato/server/infra/distribution/native-require'

export async function checkNatives(): Promise<void> {
  const { default: sharp } = await import('sharp')
  const rawPixels = Buffer.alloc(8 * 8 * 3, 128)
  const png = await sharp(rawPixels, { raw: { width: 8, height: 8, channels: 3 } })
    .png()
    .toBuffer()
  const reencoded = await sharp(png, { failOn: 'error' }).jpeg().toBuffer()
  if (reencoded.byteLength === 0) {
    throw new Error('sharp re-encode produced an empty buffer')
  }

  const { createCanvas } = await import('@napi-rs/canvas')
  const canvas = createCanvas(8, 8)
  const context = canvas.getContext('2d')
  context.fillStyle = 'rgb(128, 128, 128)'
  context.fillRect(0, 0, 8, 8)
  if (canvas.toBuffer('image/png').byteLength === 0) {
    throw new Error('@napi-rs/canvas PNG encode produced an empty buffer')
  }

  const { runDuckDbSelfCheck } = await import('@kobato/db/duckdb/self-check')
  await runDuckDbSelfCheck()

  const fontShardBinding = unsafeCast<{ fontSplit?: unknown }>(nativeRequire(fontShardBindingSpec()))
  if (typeof fontShardBinding.fontSplit !== 'function') {
    throw new TypeError('font-shard addon loaded but fontSplit export is missing')
  }
}
