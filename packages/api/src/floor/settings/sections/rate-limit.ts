import { rateLimitBucketSchema, upgradeLegacyRateLimitBuckets } from '@kobato/api/floor/settings/rate-limit-bucket'
import { rateLimitDefaults } from '@kobato/api/floor/settings/rate-limit-defaults'
import { typedKeys } from '@kobato/api/floor/utils/type-guards'
import z from 'zod'

export const RATE_LIMIT_BUCKET_KEYS: readonly (keyof typeof rateLimitDefaults)[] = typedKeys(rateLimitDefaults)

const rateLimitShape = {
  signIn: rateLimitBucketSchema,
  otpSend: rateLimitBucketSchema,
  otpVerify: rateLimitBucketSchema,
  passwordReset: rateLimitBucketSchema,
  passwordResetTarget: rateLimitBucketSchema,
  comment: rateLimitBucketSchema,
  like: rateLimitBucketSchema,
  invite: rateLimitBucketSchema,
  resource: rateLimitBucketSchema,
  passkeyAuth: rateLimitBucketSchema,
  passkeyManage: rateLimitBucketSchema,
} satisfies Record<keyof typeof rateLimitDefaults, typeof rateLimitBucketSchema>

export const rateLimitBucketsSchema = z.object(rateLimitShape)

export const rateLimitSchema = z.preprocess(upgradeLegacyRateLimitBuckets, rateLimitBucketsSchema)

export const rateLimitSection = {
  scope: 'blog.rateLimit',
  key: 'rateLimit',
  schema: rateLimitSchema,
  defaults: rateLimitDefaults,
} as const
