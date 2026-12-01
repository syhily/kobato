import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { bundleFromMatches, i18nFromMatches, routeMeta } from '@kobato/api/floor/catalog/seo/meta'

export function titleMeta(titleKey: UiMessageId) {
  return ({ matches }: { matches: readonly unknown[] }) =>
    routeMeta({ titleKey }, bundleFromMatches(matches), i18nFromMatches(matches))
}
