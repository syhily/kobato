export const SECRET_MASK_KEYS = [
  'mailSmtpPassMask',
  'mailMailgunApiKeyMask',
  'assetsSecretAccessKeyMask',
  'commentsGithubTokenMask',
  'backupEncryptionPasswordMask',
  'observabilityPasswordMask',
  'observabilityRumClientTokenMask',
] as const

export type SecretMaskKey = (typeof SECRET_MASK_KEYS)[number]

export type SecretMasks = Record<SecretMaskKey, string | null>
