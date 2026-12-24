import type { AdminSettingsBootstrapOutput } from '@kobato/api/contracts/admin/settings'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SectionAdminOutput } from '@kobato/api/floor/settings/types'

import { SECTION_SOURCE_SELECTORS } from '@kobato/api/floor/settings/projection'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'

export const settingsBootstrapQueryOptions = orpcQuery.admin.settings.bootstrap.queryOptions({
  staleTime: Number.POSITIVE_INFINITY,
  refetchOnWindowFocus: false,
  retry: false,
})

export function selectAdminSection<Section extends SettingsSection>(
  section: Section,
): (data: AdminSettingsBootstrapOutput) => SectionAdminOutput<Section> {
  return (data) => SECTION_SOURCE_SELECTORS[section](data.bundle)
}
