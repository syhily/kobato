import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

export function requireBlogSettingsSection<K extends keyof BlogSettingsBundle>(
  section: K,
  bundle: BlogSettingsBundle | null | undefined,
): NonNullable<BlogSettingsBundle[K]> {
  if (bundle === null || bundle === undefined) {
    throw new Error('Blog settings have not been hydrated yet. The install gate should have intercepted this request.')
  }
  const value = bundle[section]
  if (value === null) {
    throw new Error(
      `Blog settings section '${section}' is missing from the snapshot. ` +
        'The install flow seeds every section up front, so this usually ' +
        'means a row was manually truncated. Re-run install or restore from backup.',
    )
  }
  return value
}

export function isWebmentionReceiveEnabled(
  bundle: { webmentions?: { webmention?: { receiveEnabled?: boolean } } | null } | null | undefined,
): boolean {
  return bundle?.webmentions?.webmention?.receiveEnabled !== false
}
