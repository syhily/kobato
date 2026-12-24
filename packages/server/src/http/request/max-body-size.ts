import { getBlogSettingsBundleSync } from '@kobato/server/floor/settings/snapshot'

const DEFAULT_MAX_BODY_SIZE = 10 * 1024 * 1024

export function resolveMaxBodySize(): number {
  const bundle = getBlogSettingsBundleSync()
  const configured = bundle?.limits?.maxRequestBodySize
  return typeof configured === 'number' && configured > 0 ? configured : DEFAULT_MAX_BODY_SIZE
}
