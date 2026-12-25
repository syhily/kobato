import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import {
  BackupEncryptionMisconfiguredError,
  buildBackupS3Key,
  isValidBackupKey,
  resolveStoredEncryptionPassword,
} from '@kobato/server/domains/backup/backup'
import { describe, expect, it } from 'vitest'

function settingsWithEncryption(encryption: { enabled: boolean; password?: string }): BlogSettingsBundle {
  return testFixture<BlogSettingsBundle>({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    backup: {
      ...TEST_BLOG_SETTINGS_BUNDLE.backup!,
      encryption,
    },
  })
}

describe('services/backup — key validation', () => {
  it('accepts legacy bare timestamps and suffixed backup ids', () => {
    expect(isValidBackupKey('2026-06-05T12-34-56')).toBe(true)
    expect(isValidBackupKey('2024-01-01T00-00-00')).toBe(true)
    expect(isValidBackupKey('2026-06-05T12-34-56-0123456789abcdef')).toBe(true)
  })

  it('rejects invalid keys', () => {
    for (const bad of ['../etc/passwd', 'backup/../../secret', 'abc', '2026-06-05']) {
      expect(isValidBackupKey(bad)).toBe(false)
    }
  })

  it('builds correct S3 key from a backup id', () => {
    expect(buildBackupS3Key('2026-06-05T12-34-56')).toBe('backup/backup-2026-06-05T12-34-56.db.tar.gz')
    expect(buildBackupS3Key('2026-06-05T12-34-56-0123456789abcdef')).toBe(
      'backup/backup-2026-06-05T12-34-56-0123456789abcdef.db.tar.gz',
    )
  })
})

describe('services/backup — encryption settings resolver (pure, stateless)', () => {
  it('returns null when encryption is disabled or unset', () => {
    expect(resolveStoredEncryptionPassword(null)).toBeNull()
    expect(resolveStoredEncryptionPassword(settingsWithEncryption({ enabled: false }))).toBeNull()
  })

  it('returns the configured password when encryption is enabled', () => {
    expect(
      resolveStoredEncryptionPassword(settingsWithEncryption({ enabled: true, password: 'settings-password' })),
    ).toBe('settings-password')
  })

  it('throws BackupEncryptionMisconfiguredError when enabled with blank password', () => {
    expect(() => resolveStoredEncryptionPassword(settingsWithEncryption({ enabled: true, password: '  ' }))).toThrow(
      BackupEncryptionMisconfiguredError,
    )
  })

  it('keeps the technical message and carries the localized descriptor', () => {
    const error = new BackupEncryptionMisconfiguredError({ messageKey: 'backup.error.encryptionMisconfigured' })
    expect(error.name).toBe('BackupEncryptionMisconfiguredError')
    expect(error.descriptor).toEqual({ messageKey: 'backup.error.encryptionMisconfigured' })
  })
})
