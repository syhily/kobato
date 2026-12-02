import type { Database } from '@kobato/db/sqlite/database'
import type { NewsletterSubscriberRow } from '@kobato/db/sqlite/types'

import {
  findSubscriberByConfirmTokenHash,
  findSubscriberByEmail,
  findSubscriberById,
  insertSubscriber,
  updateSubscriber,
} from '@kobato/db/sqlite/operations/engagement/newsletter'
import { sendConfirmSubscription } from '@kobato/server/domains/newsletter/email'
import { verifyUnsubscribeSignature } from '@kobato/server/domains/newsletter/signing'
import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'
import { generateToken, sha256, TOKEN_LEN_RE } from '@kobato/server/infra/crypto/tokens'
import { descriptorFor } from '@kobato/server/infra/http/error-descriptor'
import { DomainError } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('newsletter.service')

const CONFIRM_TTL_MS = 24 * 60 * 60 * 1000
const CONFIRM_TTL_HOURS = CONFIRM_TTL_MS / (60 * 60 * 1000)

const INVALID_CONFIRM_DESCRIPTOR = descriptorFor('newsletter.error.invalidConfirm')
const INVALID_UNSUBSCRIBE_DESCRIPTOR = descriptorFor('newsletter.error.invalidUnsubscribe')

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

function newsletterEnabled(): boolean {
  return requireSettingsSection('newsletter').newsletter.enabled
}

function requireNewsletterEnabled(): void {
  if (!newsletterEnabled()) {
    throw new DomainError('BAD_REQUEST', descriptorFor('newsletter.error.disabled'))
  }
}

export function buildConfirmUrl(token: string): string {
  const { website } = requireSettingsSection('siteIdentity')
  return `${website}/newsletter/confirm?token=${encodeURIComponent(token)}`
}

export async function subscribe(db: Database, rawEmail: string): Promise<void> {
  requireNewsletterEnabled()
  const email = normalizeEmail(rawEmail)
  const existing = await findSubscriberByEmail(db, email)
  if (existing?.status === 'confirmed') {
    return
  }

  const token = generateToken()
  const tokenHash = sha256(token)
  const expiresAt = new Date(Date.now() + CONFIRM_TTL_MS)

  if (existing === null) {
    await insertSubscriber(db, {
      email,
      status: 'pending',
      confirmTokenHash: tokenHash,
      confirmTokenExpiresAt: expiresAt,
    })
  } else {
    await updateSubscriber(db, existing.id, {
      status: 'pending',
      confirmTokenHash: tokenHash,
      confirmTokenExpiresAt: expiresAt,
      confirmedAt: null,
      unsubscribedAt: null,
    })
  }

  const sent = await sendConfirmSubscription(email, buildConfirmUrl(token), CONFIRM_TTL_HOURS)
  if (!sent.ok) {
    log.warn('Confirm email not sent', { email, reason: sent.reason })
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('newsletter.error.confirmMailFailed'))
  }
}

export async function confirm(db: Database, rawToken: string): Promise<NewsletterSubscriberRow> {
  requireNewsletterEnabled()
  if (!TOKEN_LEN_RE.test(rawToken)) {
    throw new DomainError('BAD_REQUEST', INVALID_CONFIRM_DESCRIPTOR)
  }
  const row = await findSubscriberByConfirmTokenHash(db, sha256(rawToken))
  if (row?.status !== 'pending') {
    throw new DomainError('BAD_REQUEST', INVALID_CONFIRM_DESCRIPTOR)
  }
  if (row.confirmTokenExpiresAt === null || row.confirmTokenExpiresAt.getTime() < Date.now()) {
    throw new DomainError('BAD_REQUEST', INVALID_CONFIRM_DESCRIPTOR)
  }
  const updated = await updateSubscriber(db, row.id, {
    status: 'confirmed',
    confirmTokenHash: null,
    confirmTokenExpiresAt: null,
    confirmedAt: new Date(),
    unsubscribedAt: null,
  })
  if (updated === null) {
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('newsletter.error.confirmFailed'))
  }
  return updated
}

export async function unsubscribe(db: Database, id: number, signature: string): Promise<void> {
  requireNewsletterEnabled()
  const row = await findSubscriberById(db, id)
  if (row === null) {
    return
  }
  if (!verifyUnsubscribeSignature(row.id, signature)) {
    throw new DomainError('BAD_REQUEST', INVALID_UNSUBSCRIBE_DESCRIPTOR)
  }
  if (row.status === 'unsubscribed') {
    return
  }
  await updateSubscriber(db, row.id, {
    status: 'unsubscribed',
    confirmTokenHash: null,
    confirmTokenExpiresAt: null,
    unsubscribedAt: new Date(),
  })
}
