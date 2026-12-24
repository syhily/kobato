import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

export function isPasskeyEnabled(settings: BlogSettingsBundle | null | undefined): boolean {
  return settings?.security?.passkey?.enabled === true
}

export function isPasskeySigninUser(
  user: { loginMethod: string; role: string | null; deletedAt: Date | null } | null,
  settings: BlogSettingsBundle | null | undefined,
): boolean {
  return user?.loginMethod === 'passkey' && Boolean(user.role) && user.deletedAt === null && isPasskeyEnabled(settings)
}
