import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { fontShardBindingSpec } from '@kobato/server/infra/distribution/native-bindings'
import { nativeRequire } from '@kobato/server/infra/distribution/native-require'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('fonts.napi-split')

interface FontSplitCssProps {
  fontFamily?: string
  fontWeight?: string | number
  fontStyle?: string
  fontDisplay?: string
  commentBase?: boolean
}

interface FontSplitProps {
  input: Uint8Array | ArrayBuffer
  css?: FontSplitCssProps
}

export interface FontSplitOutputFile {
  name: string
  data: Uint8Array
}

export class FontSplitRejectedError extends Error {
  constructor(options?: { cause?: unknown }) {
    super('fonts rejected the font', options)
    this.name = 'FontSplitRejectedError'
  }
}

interface NativeFontSplitOptions {
  css?: Omit<FontSplitCssProps, 'fontWeight'> & { fontWeight?: string }
}

interface NativeFontSplitResult {
  files: FontSplitOutputFile[]
  warnings: string[]
}

export interface NativeBinding {
  fontSplit(input: Buffer, options?: NativeFontSplitOptions): Promise<NativeFontSplitResult>
  fontSplitAlgorithmVersion(): string
}

let cached: NativeBinding | null = null

function isNativeBinding(value: unknown): value is NativeBinding {
  return (
    isRecord(value) && typeof value.fontSplit === 'function' && typeof value.fontSplitAlgorithmVersion === 'function'
  )
}

export type NativeFontLoader = () => NativeBinding

function loadBinding(): NativeBinding {
  if (cached !== null) {
    return cached
  }
  try {
    const loaded = nativeRequire(fontShardBindingSpec())
    if (!isNativeBinding(loaded)) {
      throw new TypeError('font-shard addon loaded but fontSplit exports are missing')
    }
    cached = loaded
  } catch (error) {
    throw new Error('font-shard native addon is unavailable — run pnpm install, or reinstall the release', {
      cause: error,
    })
  }
  return cached
}

export async function fontSplit(props: FontSplitProps, loadNative?: NativeFontLoader): Promise<FontSplitOutputFile[]> {
  const native = loadNative ? loadNative() : loadBinding()
  const input = props.input instanceof ArrayBuffer ? new Uint8Array(props.input) : props.input
  const options: NativeFontSplitOptions = {
    css: props.css
      ? {
          ...props.css,
          fontWeight: props.css.fontWeight !== undefined ? String(props.css.fontWeight) : undefined,
        }
      : undefined,
  }
  let result: NativeFontSplitResult
  try {
    result = await native.fontSplit(Buffer.from(input), options)
  } catch (error) {
    throw new FontSplitRejectedError({ cause: error })
  }
  for (const warning of result.warnings) {
    log.warn('fontSplit sliced the font without a table it could not read', { warning })
  }
  return result.files.map((file) => ({ name: file.name, data: new Uint8Array(file.data) }))
}

export function fontSplitAlgorithmVersion(loadNative?: NativeFontLoader): string {
  return (loadNative ? loadNative() : loadBinding()).fontSplitAlgorithmVersion()
}
