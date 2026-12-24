import { fromKeyValues } from '@kobato/api/floor/utils/type-guards'
import z from 'zod'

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

const secretMaskValueSchema = z.string().trim().nullable()

export const secretMasksShape: Record<SecretMaskKey, typeof secretMaskValueSchema> = fromKeyValues(
  SECRET_MASK_KEYS.map((key) => [key, secretMaskValueSchema] as const),
)
