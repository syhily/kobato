import type { BlogSettingsBundle, RateLimitBucket, RateLimitSettings } from '@kobato/api/floor/settings/types'
import type { RateLimiter, RateLimitResult as RateLimitDecision } from '@orpc/ratelimit'

import { rateLimitDefaults } from '@kobato/api/floor/settings/rate-limit-defaults'
import { getLogger } from '@kobato/server/infra/logger'
import { createHash } from 'node:crypto'
import { isIPv6 } from 'node:net'

const log = getLogger('rate-limit')

const RATE_LIMIT_NAMESPACE = 'rate-limit:'
const MAX_ENTRIES = 10_000

interface WindowEntry {
  count: number
  resetAt: number
}

interface WindowResult {
  count: number
  exceeded: boolean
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
    const entry = this.entries.get(key)
    if (entry === undefined) {
      throw new Error('rate-limit entry missing after insert')
    }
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

export function rateLimitKey(scope: string, id: string): string {
  return `${RATE_LIMIT_NAMESPACE}${scope}:${id}`
}

export function ipRateLimitKey(scope: string, ip: string): string {
  return rateLimitKey(scope, rateLimitIpKey(ip))
}

const FALLBACK_RATE_LIMITS: RateLimitSettings = rateLimitDefaults

const NEWSLETTER_SUBSCRIBE_EMAIL_BUCKET: RateLimitBucket = { windowSeconds: 60 * 60, maxAttempts: 3 }
const NOTIFICATION_REPLY_BUCKET: RateLimitBucket = { windowSeconds: 60, maxAttempts: 10 }
const BACKUP_RESTORE_PASSWORD_BUCKET: RateLimitBucket = { windowSeconds: 60 * 60, maxAttempts: 10 }
const DEVICE_ENV_BEACON_BUCKET: RateLimitBucket = { windowSeconds: 60, maxAttempts: 120 }
const RUM_INTAKE_BUCKET: RateLimitBucket = { windowSeconds: 60, maxAttempts: 240 }

export class RateLimiterRegistry {
  readonly windows = new RateLimitWindowStore()

  constructor(readonly getBundle: () => Pick<BlogSettingsBundle, 'rateLimit'> | null) {}

  readBucket(name: keyof RateLimitSettings): RateLimitBucket {
    return this.getBundle()?.rateLimit?.[name] ?? FALLBACK_RATE_LIMITS[name]
  }

  tryKeyed(key: string, bucket: RateLimitBucket): RateLimitResult {
    if (!key.startsWith(RATE_LIMIT_NAMESPACE)) {
      throw new Error(`rate-limit key must be built with rateLimitKey/ipRateLimitKey: missing namespace in "${key}"`)
    }
    const { count, exceeded } = this.windows.consume(key, bucket)
    return { count, exceeded }
  }

  bucketLimiter(scope: string, resolveBucket: () => RateLimitBucket): RateLimiter {
    return {
      limit: (id: string): Promise<RateLimitDecision> => {
        const decision = this.windows.consume(rateLimitKey(scope, id), resolveBucket())
        return Promise.resolve({
          success: !decision.exceeded,
          limit: decision.limit,
          remaining: decision.remaining,
          reset: decision.reset,
        })
      },
    }
  }

  entryCount(): number {
    return this.windows.entryCount()
  }

  clear(): void {
    this.windows.clear()
  }

  keys(): string[] {
    return this.windows.keys()
  }

  byIp(bucket: keyof RateLimitSettings, ns: string): (ip: string) => RateLimitResult {
    return (ip) => this.tryKeyed(ipRateLimitKey(ns, ip), this.readBucket(bucket))
  }

  byEmail(bucket: keyof RateLimitSettings, ns: string): (email: string) => RateLimitResult {
    return (email) => this.tryKeyed(rateLimitKey(ns, hashEmail(email)), this.readBucket(bucket))
  }

  byUserId(bucket: keyof RateLimitSettings, ns: string): (userId: number) => RateLimitResult {
    return (userId) => this.tryKeyed(rateLimitKey(ns, userId.toString()), this.readBucket(bucket))
  }

  byAdminEmail(bucket: keyof RateLimitSettings, ns: string): (adminId: number, email: string) => RateLimitResult {
    return (adminId, email) =>
      this.tryKeyed(rateLimitKey(ns, `${adminId.toString()}:${hashEmail(email)}`), this.readBucket(bucket))
  }

  trySignIn(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('signIn', 'signin')(ip))
  }

  trySignInByEmail(email: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byEmail('signIn', 'signin-email')(email))
  }

  tryOtpSend(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('otpSend', 'otp-send')(ip))
  }

  tryOtpSendByEmail(email: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byEmail('otpSend', 'otp-send-email')(email))
  }

  tryOtpVerify(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('otpVerify', 'otp-verify')(ip))
  }

  tryOtpVerifyByEmail(email: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byEmail('otpVerify', 'otp-verify-email')(email))
  }

  tryPasswordReset(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('passwordReset', 'password-reset')(ip))
  }

  tryPasswordResetByEmail(email: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byEmail('passwordReset', 'password-reset-email')(email))
  }

  tryPasswordResetByTarget(userId: number): Promise<RateLimitResult> {
    return Promise.resolve(this.byUserId('passwordResetTarget', 'password-reset-target')(userId))
  }

  tryCommentPost(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('comment', 'comment-post')(ip))
  }

  tryCommentPostByEmail(email: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byEmail('comment', 'comment-email')(email))
  }

  tryNewsletterSubscribeByEmail(email: string): Promise<RateLimitResult> {
    return Promise.resolve(
      this.tryKeyed(rateLimitKey('newsletter-subscribe-email', hashEmail(email)), NEWSLETTER_SUBSCRIBE_EMAIL_BUCKET),
    )
  }

  tryBackupRestorePassword(adminId: string, backupKey: string): Promise<RateLimitResult> {
    return Promise.resolve(
      this.tryKeyed(rateLimitKey('backup-restore-password', `${adminId}:${backupKey}`), BACKUP_RESTORE_PASSWORD_BUCKET),
    )
  }

  tryLikeIncrease(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('like', 'like-increase')(ip))
  }

  tryInvite(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('invite', 'invite')(ip))
  }

  tryInviteByEmail(adminId: number, email: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byAdminEmail('invite', 'invite-email')(adminId, email))
  }

  tryResource(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('resource', 'resource')(ip))
  }

  tryDeviceEnvBeacon(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.tryKeyed(ipRateLimitKey('analytics-env-beacon', ip), DEVICE_ENV_BEACON_BUCKET))
  }

  tryRumIntake(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.tryKeyed(ipRateLimitKey('rum-intake', ip), RUM_INTAKE_BUCKET))
  }

  tryPasskeyAuthBegin(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('passkeyAuth', 'passkey-auth-begin')(ip))
  }

  tryPasskeyAuthFinish(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('passkeyAuth', 'passkey-auth-finish')(ip))
  }

  tryPasskeyRegisterBegin(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('passkeyManage', 'passkey-register-begin')(ip))
  }

  tryPasskeyRegisterFinish(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('passkeyManage', 'passkey-register-finish')(ip))
  }

  tryPasskeySetForce(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('passkeyManage', 'passkey-set-force')(ip))
  }

  tryPasskeyDelete(ip: string): Promise<RateLimitResult> {
    return Promise.resolve(this.byIp('passkeyManage', 'passkey-delete')(ip))
  }

  notificationReplyLimiter(): RateLimiter {
    return this.bucketLimiter('notification-reply', () => NOTIFICATION_REPLY_BUCKET)
  }

  resourceLimiter(): RateLimiter {
    return this.bucketLimiter('resource', () => this.readBucket('resource'))
  }

  commentPostLimiter(): RateLimiter {
    return this.bucketLimiter('comment-post', () => this.readBucket('comment'))
  }
}

export const passThroughRateLimiter: RateLimiter = {
  limit: async () => ({ success: true }),
}

export function rateLimitEntryCount(registry: RateLimiterRegistry): number {
  return registry.entryCount()
}

import { getActiveRuntime } from '@kobato/server/infra/active-runtime'
import { getProcessSettingsStore } from '@kobato/server/infra/settings-holder'

const fallbackRateLimiterRegistry = new RateLimiterRegistry(() => getProcessSettingsStore().bundle())

export function currentRateLimiterRegistry(): RateLimiterRegistry {
  return getActiveRuntime()?.rateLimits ?? fallbackRateLimiterRegistry
}

export const defaultRateLimiterRegistry: RateLimiterRegistry = {
  getBundle: () => currentRateLimiterRegistry().getBundle(),
  get windows() {
    return currentRateLimiterRegistry().windows
  },
  readBucket: (name) => currentRateLimiterRegistry().readBucket(name),
  tryKeyed: (key, bucket) => currentRateLimiterRegistry().tryKeyed(key, bucket),
  bucketLimiter: (scope, resolveBucket) => currentRateLimiterRegistry().bucketLimiter(scope, resolveBucket),
  entryCount: () => currentRateLimiterRegistry().entryCount(),
  clear: () => currentRateLimiterRegistry().clear(),
  keys: () => currentRateLimiterRegistry().keys(),
  byIp: (bucket, ns) => currentRateLimiterRegistry().byIp(bucket, ns),
  byEmail: (bucket, ns) => currentRateLimiterRegistry().byEmail(bucket, ns),
  byUserId: (bucket, ns) => currentRateLimiterRegistry().byUserId(bucket, ns),
  byAdminEmail: (bucket, ns) => currentRateLimiterRegistry().byAdminEmail(bucket, ns),
  trySignIn: (ip) => currentRateLimiterRegistry().trySignIn(ip),
  trySignInByEmail: (email) => currentRateLimiterRegistry().trySignInByEmail(email),
  tryOtpSend: (ip) => currentRateLimiterRegistry().tryOtpSend(ip),
  tryOtpSendByEmail: (email) => currentRateLimiterRegistry().tryOtpSendByEmail(email),
  tryOtpVerify: (ip) => currentRateLimiterRegistry().tryOtpVerify(ip),
  tryOtpVerifyByEmail: (email) => currentRateLimiterRegistry().tryOtpVerifyByEmail(email),
  tryPasswordReset: (ip) => currentRateLimiterRegistry().tryPasswordReset(ip),
  tryPasswordResetByEmail: (email) => currentRateLimiterRegistry().tryPasswordResetByEmail(email),
  tryPasswordResetByTarget: (userId) => currentRateLimiterRegistry().tryPasswordResetByTarget(userId),
  tryCommentPost: (ip) => currentRateLimiterRegistry().tryCommentPost(ip),
  tryCommentPostByEmail: (email) => currentRateLimiterRegistry().tryCommentPostByEmail(email),
  tryNewsletterSubscribeByEmail: (email) => currentRateLimiterRegistry().tryNewsletterSubscribeByEmail(email),
  tryBackupRestorePassword: (adminId, backupKey) =>
    currentRateLimiterRegistry().tryBackupRestorePassword(adminId, backupKey),
  tryLikeIncrease: (ip) => currentRateLimiterRegistry().tryLikeIncrease(ip),
  tryInvite: (ip) => currentRateLimiterRegistry().tryInvite(ip),
  tryInviteByEmail: (adminId, email) => currentRateLimiterRegistry().tryInviteByEmail(adminId, email),
  tryResource: (ip) => currentRateLimiterRegistry().tryResource(ip),
  tryDeviceEnvBeacon: (ip) => currentRateLimiterRegistry().tryDeviceEnvBeacon(ip),
  tryRumIntake: (ip) => currentRateLimiterRegistry().tryRumIntake(ip),
  tryPasskeyAuthBegin: (ip) => currentRateLimiterRegistry().tryPasskeyAuthBegin(ip),
  tryPasskeyAuthFinish: (ip) => currentRateLimiterRegistry().tryPasskeyAuthFinish(ip),
  tryPasskeyRegisterBegin: (ip) => currentRateLimiterRegistry().tryPasskeyRegisterBegin(ip),
  tryPasskeyRegisterFinish: (ip) => currentRateLimiterRegistry().tryPasskeyRegisterFinish(ip),
  tryPasskeySetForce: (ip) => currentRateLimiterRegistry().tryPasskeySetForce(ip),
  tryPasskeyDelete: (ip) => currentRateLimiterRegistry().tryPasskeyDelete(ip),
  notificationReplyLimiter: () => currentRateLimiterRegistry().notificationReplyLimiter(),
  resourceLimiter: () => currentRateLimiterRegistry().resourceLimiter(),
  commentPostLimiter: () => currentRateLimiterRegistry().commentPostLimiter(),
}

export function clearRateLimits(registry?: RateLimiterRegistry): void {
  ;(registry ?? currentRateLimiterRegistry()).clear()
}

export function listRateLimitKeys(registry?: RateLimiterRegistry): string[] {
  return (registry ?? currentRateLimiterRegistry()).keys()
}

export function readBucket(name: keyof RateLimitSettings, registry?: RateLimiterRegistry): RateLimitBucket {
  return (registry ?? currentRateLimiterRegistry()).readBucket(name)
}

export function tryKeyedRateLimit(
  key: string,
  bucket: RateLimitBucket,
  registry?: RateLimiterRegistry,
): Promise<RateLimitResult> {
  return Promise.resolve((registry ?? currentRateLimiterRegistry()).tryKeyed(key, bucket))
}

export const tryResourceRateLimit = (ip: string): Promise<RateLimitResult> =>
  currentRateLimiterRegistry().tryResource(ip)
