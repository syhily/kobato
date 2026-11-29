import type { UiMessageId } from '@kobato/base/i18n/messages/ui/en-US'

import { bundleFromMatches, i18nFromMatches, routeMeta } from '@kobato/base/catalog/seo/meta'

export function titleMeta(titleKey: UiMessageId) {
  return ({ matches }: { matches: readonly unknown[] }) =>
    routeMeta({ titleKey }, bundleFromMatches(matches), i18nFromMatches(matches))
}
