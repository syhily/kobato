import type { RateLimitBucket, RateLimitSettings } from '@kobato/api/floor/settings/types'
import type { RateLimiter, RateLimitResult as RateLimitDecision } from '@orpc/ratelimit'

import { rateLimitDefaults } from '@kobato/api/floor/settings/rate-limit-defaults'
import { globalSlot } from '@kobato/server/infra/global-slot'
import { getLogger } from '@kobato/server/infra/logger'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { createHash } from 'node:crypto'
import { isIPv6 } from 'node:net'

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

const windows = globalSlot(
  Symbol.for('kobato.server.rate-limit.windows'),
  () => new RateLimitWindowStore(),
  (v): v is RateLimitWindowStore => v instanceof RateLimitWindowStore,
)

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

export function rateLimitSubject(scope: string, id: string): string {
  return `${scope}:${id}`
}

export function rateLimitKey(scope: string, id: string): string {
  return `${RATE_LIMIT_NAMESPACE}${rateLimitSubject(scope, id)}`
}

export function ipRateLimitSubject(scope: string, ip: string): string {
  return rateLimitSubject(scope, rateLimitIpKey(ip))
}

export function ipRateLimitKey(scope: string, ip: string): string {
  return `${RATE_LIMIT_NAMESPACE}${ipRateLimitSubject(scope, ip)}`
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
  if (!key.startsWith(RATE_LIMIT_NAMESPACE)) {
    throw new Error(`rate-limit key must be built with rateLimitKey/ipRateLimitKey: missing namespace in "${key}"`)
  }
  const { count, exceeded } = windows.consume(key, bucket)
  return { count, exceeded }
}

export class BucketRateLimiter implements RateLimiter {
  constructor(
    private readonly scope: string,
    private readonly resolveBucket: () => RateLimitBucket,
  ) {}

  async limit(id: string): Promise<RateLimitDecision> {
    const decision = windows.consume(rateLimitKey(this.scope, id), this.resolveBucket())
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

export function clearRateLimits(): void {
  windows.clear()
}

export function listRateLimitKeys(): string[] {
  return windows.keys()
}

function byIp(bucket: keyof RateLimitSettings, ns: string) {
  return (ip: string): Promise<RateLimitResult> => tryKeyedRateLimit(ipRateLimitKey(ns, ip), readBucket(bucket))
}

function byEmail(bucket: keyof RateLimitSettings, ns: string) {
  return (email: string): Promise<RateLimitResult> =>
    tryKeyedRateLimit(rateLimitKey(ns, hashEmail(email)), readBucket(bucket))
}

function byUserId(bucket: keyof RateLimitSettings, ns: string) {
  return (userId: number): Promise<RateLimitResult> =>
    tryKeyedRateLimit(rateLimitKey(ns, userId.toString()), readBucket(bucket))
}

function byAdminEmail(bucket: keyof RateLimitSettings, ns: string) {
  return (adminId: number, email: string): Promise<RateLimitResult> =>
    tryKeyedRateLimit(rateLimitKey(ns, `${adminId.toString()}:${hashEmail(email)}`), readBucket(bucket))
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
  tryKeyedRateLimit(rateLimitKey('newsletter-subscribe-email', hashEmail(email)), NEWSLETTER_SUBSCRIBE_EMAIL_BUCKET)

const NOTIFICATION_REPLY_BUCKET: RateLimitBucket = { windowSeconds: 60, maxAttempts: 10 }

export const notificationReplyRateLimiter = new BucketRateLimiter('notification-reply', () => NOTIFICATION_REPLY_BUCKET)

const BACKUP_RESTORE_PASSWORD_BUCKET: RateLimitBucket = { windowSeconds: 60 * 60, maxAttempts: 10 }

export const tryBackupRestorePasswordRateLimit = (adminId: string, backupKey: string): Promise<RateLimitResult> =>
  tryKeyedRateLimit(rateLimitKey('backup-restore-password', `${adminId}:${backupKey}`), BACKUP_RESTORE_PASSWORD_BUCKET)

export const tryLikeIncreaseRateLimit = byIp('like', 'like-increase')

export const tryInviteRateLimit = byIp('invite', 'invite')

export const tryInviteByEmailRateLimit = byAdminEmail('invite', 'invite-email')

export const tryResourceRateLimit = byIp('resource', 'resource')

export const resourceRateLimiter = new BucketRateLimiter('resource', () => readBucket('resource'))

export const commentPostRateLimiter = new BucketRateLimiter('comment-post', () => readBucket('comment'))

const DEVICE_ENV_BEACON_BUCKET: RateLimitBucket = { windowSeconds: 60, maxAttempts: 120 }

export const tryDeviceEnvBeaconRateLimit = (ip: string): Promise<RateLimitResult> =>
  tryKeyedRateLimit(ipRateLimitKey('analytics-env-beacon', ip), DEVICE_ENV_BEACON_BUCKET)

const RUM_INTAKE_BUCKET: RateLimitBucket = { windowSeconds: 60, maxAttempts: 240 }

export const tryRumIntakeRateLimit = (ip: string): Promise<RateLimitResult> =>
  tryKeyedRateLimit(ipRateLimitKey('rum-intake', ip), RUM_INTAKE_BUCKET)

export const tryPasskeyAuthBeginRateLimit = byIp('passkeyAuth', 'passkey-auth-begin')
export const tryPasskeyAuthFinishRateLimit = byIp('passkeyAuth', 'passkey-auth-finish')
export const tryPasskeyRegisterBeginRateLimit = byIp('passkeyManage', 'passkey-register-begin')
export const tryPasskeyRegisterFinishRateLimit = byIp('passkeyManage', 'passkey-register-finish')
export const tryPasskeySetForceRateLimit = byIp('passkeyManage', 'passkey-set-force')
export const tryPasskeyDeleteRateLimit = byIp('passkeyManage', 'passkey-delete')
