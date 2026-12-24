import { getBlogSettingsBundleSync } from '../../floor/settings/snapshot'

export function resolveSiteOrigin(request: Request): string {
  return getBlogSettingsBundleSync()?.siteIdentity?.website ?? new URL(request.url).origin
}
