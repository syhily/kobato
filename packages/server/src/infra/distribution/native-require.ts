import { createRequire } from 'node:module'

export const FONTS_ADDON_SPEC = '@kobato/fonts/fonts.node'

const nodeRequire = createRequire(import.meta.url)

export function nativeRequire(specifier: string): unknown {
  return nodeRequire(specifier)
}
