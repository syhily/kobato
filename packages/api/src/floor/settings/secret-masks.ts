import z from 'zod'

import { unsafeCast } from '../utils/unsafe-cast'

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

export const secretMasksShape = unsafeCast<Record<SecretMaskKey, typeof secretMaskValueSchema>>(
  Object.fromEntries(SECRET_MASK_KEYS.map((key) => [key, secretMaskValueSchema])),
)
