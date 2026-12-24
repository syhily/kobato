import type { RateLimitBucket, RateLimitSettings } from '@kobato/api/floor/settings/types'
import type { RateLimiter, RateLimitResult as RateLimitDecision } from '@orpc/ratelimit'

import { rateLimitDefaults } from '@kobato/api/floor/settings/rate-limit-defaults'
import { createHash } from 'node:crypto'
import { isIPv6 } from 'node:net'

import { getBlogSettingsBundleSync } from '../floor/settings/snapshot'
import { getLogger } from './logger'
import { sharedInstance } from './shared-instance'
import { registerProductStateReset } from './test-state'

const log = getLogger('rate-limit')

const RATE_LIMIT_NAMESPACE = 'rate-limit:'

const MAX_ENTRIES = 10_000

interface WindowEntry {
  count: number
  resetAt: number
}

interface WindowResult extends RateLimitResult {
  limit: number
  remaining: number
  reset: number
}

export interface RateLimitResult {
  count: number
  exceeded: boolean
}

export class RateLimitWindowStore {
  private readonly entries = new Map<string, WindowEntry>()

  consume(key: string, bucket: RateLimitBucket): WindowResult {
    const now = Date.now()
    const live = this.entries.get(key)
    if (live !== undefined && now < live.resetAt) {
      live.count += 1
    } else {
      if (live === undefined) {
        this.ensureCapacity(now)
      }
      this.entries.set(key, { count: 1, resetAt: now + bucket.windowSeconds * 1000 })
    }
    const entry = this.entries.get(key)!
    return {
      count: entry.count,
      exceeded: entry.count > bucket.maxAttempts,
      limit: bucket.maxAttempts,
      remaining: Math.max(0, bucket.maxAttempts - entry.count),
      reset: entry.resetAt,
    }
  }

  entryCount(): number {
    this.sweepExpired(Date.now())
    return this.entries.size
  }

  keys(): string[] {
    return [...this.entries.keys()]
  }

  clear(): void {
    this.entries.clear()
  }

  private sweepExpired(now: number): void {
    for (const [key, entry] of this.entries) {
      if (now >= entry.resetAt) {
        this.entries.delete(key)
      }
    }
  }

  private ensureCapacity(now: number): void {
    if (this.entries.size < MAX_ENTRIES) {
      return
    }
    this.sweepExpired(now)
    if (this.entries.size < MAX_ENTRIES) {
      return
    }
    const excess = this.entries.size - MAX_ENTRIES + 1
    const byResetAt = [...this.entries.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt)
    for (const [key] of byResetAt.slice(0, excess)) {
      this.entries.delete(key)
    }
    log.warn('rate-limit counter map full; evicted the oldest windows', { evicted: excess, size: this.entries.size })
  }
}

const windows = sharedInstance('infra/rate-limit.windows', () => new RateLimitWindowStore())

function hashEmail(email: string): string {
  const normalized = email.trim().toLowerCase()
  return createHash('sha256').update(normalized).digest('hex').slice(0, 32)
}

export function rateLimitIpKey(ip: string): string {
  if (!isIPv6(ip)) {
    return ip
  }
  const withoutZone = ip.replace(/%.*$/, '')
  const v4Mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(withoutZone)
  if (v4Mapped?.[1] !== undefined) {
    return v4Mapped[1]
  }
  const [head = '', tail] = withoutZone.split('::')
  const headParts = head === '' ? [] : head.split(':')
  const tailParts = tail === undefined || tail === '' ? [] : tail.split(':')
  const missing = Math.max(8 - headParts.length - tailParts.length, 0)
  const parts = [...headParts, ...Array.from({ length: missing }, () => '0'), ...tailParts]
  return `${parts
    .slice(0, 4)
    .map((part) => part || '0')
    .join(':')}::/64`
}

const FALLBACK_RATE_LIMITS: RateLimitSettings = rateLimitDefaults

export function readBucket(name: keyof RateLimitSettings): RateLimitBucket {
  const bundle = getBlogSettingsBundleSync()
  const live = bundle?.rateLimit?.[name]
  if (live !== undefined) {
    return live
  }
  return FALLBACK_RATE_LIMITS[name]
}

export async function tryKeyedRateLimit(key: string, bucket: RateLimitBucket): Promise<RateLimitResult> {
  const { count, exceeded } = windows.consume(key, bucket)
  return { count, exceeded }
}

export class BucketRateLimiter implements RateLimiter {
  constructor(private readonly resolveBucket: () => RateLimitBucket) {}

  async limit(key: string): Promise<RateLimitDecision> {
    const decision = windows.consume(`${RATE_LIMIT_NAMESPACE}${key}`, this.resolveBucket())
    return {
      success: !decision.exceeded,
      limit: decision.limit,
      remaining: decision.remaining,
      reset: decision.reset,
    }
  }
}

export const passThroughRateLimiter: RateLimiter = {
  limit: async () => ({ success: true }),
}

export function rateLimitEntryCount(): number {
  return windows.entryCount()
}

export function __resetRateLimitsForTests(): void {
  windows.clear()
}

registerProductStateReset(__resetRateLimitsForTests)

export function __rateLimitKeysForTests(): string[] {
  return windows.keys()
}

function byIp(bucket: keyof RateLimitSettings, ns: string) {
  return (ip: string): Promise<RateLimitResult> =>
    tryKeyedRateLimit(`${RATE_LIMIT_NAMESPACE}${ns}:${rateLimitIpKey(ip)}`, readBucket(bucket))
}

function byEmail(bucket: keyof RateLimitSettings, ns: string) {
  return (email: string): Promise<RateLimitResult> =>
    tryKeyedRateLimit(`${RATE_LIMIT_NAMESPACE}${ns}:${hashEmail(email)}`, readBucket(bucket))
}

function byUserId(bucket: keyof RateLimitSettings, ns: string) {
  return (userId: number): Promise<RateLimitResult> =>
    tryKeyedRateLimit(`${RATE_LIMIT_NAMESPACE}${ns}:${userId.toString()}`, readBucket(bucket))
}

function byAdminEmail(bucket: keyof RateLimitSettings, ns: string) {
  return (adminId: number, email: string): Promise<RateLimitResult> =>
    tryKeyedRateLimit(`${RATE_LIMIT_NAMESPACE}${ns}:${adminId.toString()}:${hashEmail(email)}`, readBucket(bucket))
}

export const tryRateLimit = byIp('signIn', 'signin')

export const trySignInByEmailRateLimit = byEmail('signIn', 'signin-email')

export const tryOtpSendRateLimit = byIp('otpSend', 'otp-send')
export const tryOtpSendByEmailRateLimit = byEmail('otpSend', 'otp-send-email')
export const tryOtpVerifyRateLimit = byIp('otpVerify', 'otp-verify')
export const tryOtpVerifyByEmailRateLimit = byEmail('otpVerify', 'otp-verify-email')

export const tryPasswordResetRateLimit = byIp('passwordReset', 'password-reset')

export const tryPasswordResetByEmailRateLimit = byEmail('passwordReset', 'password-reset-email')

export const tryPasswordResetByTargetRateLimit = byUserId('passwordResetTarget', 'password-reset-target')

export const tryCommentPostRateLimit = byIp('comment', 'comment-post')

export const tryCommentPostRateLimitByEmail = byEmail('comment', 'comment-email')

const NEWSLETTER_SUBSCRIBE_EMAIL_BUCKET: RateLimitBucket = { windowSeconds: 60 * 60, maxAttempts: 3 }

export const tryNewsletterSubscribeByEmailRateLimit = (email: string): Promise<RateLimitResult> =>
  tryKeyedRateLimit(
    `${RATE_LIMIT_NAMESPACE}newsletter-subscribe-email:${hashEmail(email)}`,
    NEWSLETTER_SUBSCRIBE_EMAIL_BUCKET,
  )

const NOTIFICATION_REPLY_BUCKET: RateLimitBucket = { windowSeconds: 60, maxAttempts: 10 }

export const tryNotificationReplyRateLimit = (userId: number | string): Promise<RateLimitResult> =>
  tryKeyedRateLimit(`${RATE_LIMIT_NAMESPACE}notification-reply:${userId}`, NOTIFICATION_REPLY_BUCKET)

export const notificationReplyRateLimiter = new BucketRateLimiter(() => NOTIFICATION_REPLY_BUCKET)

const BACKUP_RESTORE_PASSWORD_BUCKET: RateLimitBucket = { windowSeconds: 60 * 60, maxAttempts: 10 }

export const tryBackupRestorePasswordRateLimit = (adminId: string, backupKey: string): Promise<RateLimitResult> =>
  tryKeyedRateLimit(
    `${RATE_LIMIT_NAMESPACE}backup-restore-password:${adminId}:${backupKey}`,
    BACKUP_RESTORE_PASSWORD_BUCKET,
  )

export const tryLikeIncreaseRateLimit = byIp('like', 'like-increase')

export const tryInviteRateLimit = byIp('invite', 'invite')

export const tryInviteByEmailRateLimit = byAdminEmail('invite', 'invite-email')

export const tryResourceRateLimit = byIp('resource', 'resource')

export const resourceRateLimiter = new BucketRateLimiter(() => readBucket('resource'))

export const commentPostRateLimiter = new BucketRateLimiter(() => readBucket('comment'))

const DEVICE_ENV_BEACON_BUCKET: RateLimitBucket = { windowSeconds: 60, maxAttempts: 120 }

export const tryDeviceEnvBeaconRateLimit = (ip: string): Promise<RateLimitResult> =>
  tryKeyedRateLimit(`${RATE_LIMIT_NAMESPACE}analytics-env-beacon:${rateLimitIpKey(ip)}`, DEVICE_ENV_BEACON_BUCKET)

const RUM_INTAKE_BUCKET: RateLimitBucket = { windowSeconds: 60, maxAttempts: 240 }

export const tryRumIntakeRateLimit = (ip: string): Promise<RateLimitResult> =>
  tryKeyedRateLimit(`${RATE_LIMIT_NAMESPACE}rum-intake:${rateLimitIpKey(ip)}`, RUM_INTAKE_BUCKET)

export const tryPasskeyAuthBeginRateLimit = byIp('passkeyAuth', 'passkey-auth-begin')
export const tryPasskeyAuthFinishRateLimit = byIp('passkeyAuth', 'passkey-auth-finish')
export const tryPasskeyRegisterBeginRateLimit = byIp('passkeyManage', 'passkey-register-begin')
export const tryPasskeyRegisterFinishRateLimit = byIp('passkeyManage', 'passkey-register-finish')
export const tryPasskeySetForceRateLimit = byIp('passkeyManage', 'passkey-set-force')
export const tryPasskeyDeleteRateLimit = byIp('passkeyManage', 'passkey-delete')
