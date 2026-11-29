import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { tryParseUrl } from '@kobato/api/floor/utils/safe-url'
import { isWebmentionReceiveEnabled } from '@kobato/base/settings/getters'

export function webmentionLinkHeader(bundle: BlogSettingsBundle | null): string | null {
  if (!isWebmentionReceiveEnabled(bundle)) {
    return null
  }
  const website = bundle?.siteIdentity?.website
  if (website === undefined || website === '') {
    return null
  }
  const site = tryParseUrl(website)
  if (site === null) {
    return null
  }
  return `<${site.origin}/webmention>; rel="webmention"`
}
