import { getBlogSettingsBundleSync } from '@kobato/base/settings/getters'

export function resolveSiteOrigin(request: Request): string {
  return getBlogSettingsBundleSync()?.siteIdentity?.website ?? new URL(request.url).origin
}
