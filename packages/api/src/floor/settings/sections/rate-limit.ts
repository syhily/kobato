import z from 'zod'

import { unsafeCast } from '../../utils/unsafe-cast'
import { rateLimitBucketSchema, upgradeLegacyRateLimitBuckets } from '../rate-limit-bucket'
import { rateLimitDefaults } from '../rate-limit-defaults'

export const RATE_LIMIT_BUCKET_KEYS = unsafeCast<readonly (keyof typeof rateLimitDefaults)[]>(
  Object.keys(rateLimitDefaults),
)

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
