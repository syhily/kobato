import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

export type SettingsNavGroup = 'site' | 'content' | 'service' | 'system'

export const NAV_GROUP_LABEL_KEYS: Record<SettingsNavGroup, UiMessageId> = {
  site: 'admin.settings.nav.group.site',
  content: 'admin.settings.nav.group.content',
  service: 'admin.settings.nav.group.service',
  system: 'admin.settings.nav.group.system',
}
