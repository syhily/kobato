import type { FontSplitOptions, FontSplitResult } from '@kobato/fonts/binding'

import { createRequire } from 'node:module'
import { join } from 'node:path'

type NativeBinding = typeof import('@kobato/fonts/binding')

let cached: NativeBinding | null = null

export function loadNativeBinding(): NativeBinding {
  if (cached !== null) {
    return cached
  }
  const nodeRequire = createRequire(import.meta.url)
  const addonPath = join(import.meta.dirname, '..', 'fonts.node')
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    cached = nodeRequire(addonPath) as NativeBinding
  } catch (error) {
    throw new Error('@kobato/fonts native addon is not built — run `pnpm --filter @kobato/fonts run build` first', {
      cause: error,
    })
  }
  return cached
}

export function fontSplitAlgorithmVersion(): string {
  return loadNativeBinding().fontSplitAlgorithmVersion()
}

export async function fontSplit(input: Buffer, options?: FontSplitOptions | null): Promise<FontSplitResult> {
  return loadNativeBinding().fontSplit(input, options)
}
