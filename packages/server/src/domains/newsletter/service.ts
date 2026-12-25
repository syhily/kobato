import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { NewsletterSubscriberRow } from '@kobato/db/sqlite/types'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import {
  findSubscriberByConfirmTokenHash,
  findSubscriberByEmail,
  findSubscriberById,
  insertSubscriber,
  updateSubscriber,
} from '@kobato/db/sqlite/operations/engagement/newsletter'
import { sendConfirmSubscription } from '@kobato/server/domains/newsletter/email'
import { verifyUnsubscribeSignature } from '@kobato/server/domains/newsletter/signing'
import { generateToken, sha256, TOKEN_LEN_RE } from '@kobato/server/infra/crypto/tokens'
import { requireEmailEnv } from '@kobato/server/infra/email/env'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('newsletter.service')

const CONFIRM_TTL_MS = 24 * 60 * 60 * 1000
const CONFIRM_TTL_HOURS = CONFIRM_TTL_MS / (60 * 60 * 1000)

const INVALID_CONFIRM_DESCRIPTOR = descriptorFor('newsletter.error.invalidConfirm')
const INVALID_UNSUBSCRIBE_DESCRIPTOR = descriptorFor('newsletter.error.invalidUnsubscribe')

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

function newsletterEnabled(settings: BlogSettingsBundle | null): boolean {
  return requireBlogSettingsSection('newsletter', settings).newsletter.enabled
}

function requireNewsletterEnabled(settings: BlogSettingsBundle | null): void {
  if (!newsletterEnabled(settings)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('newsletter.error.disabled'))
  }
}

function buildConfirmUrl(token: string, website: string): string {
  return `${website}/newsletter/confirm?token=${encodeURIComponent(token)}`
}

export async function subscribe(db: Database, rawEmail: string, settings: BlogSettingsBundle | null): Promise<void> {
  requireNewsletterEnabled(settings)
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

  const sent = await sendConfirmSubscription(
    requireEmailEnv(settings),
    email,
    buildConfirmUrl(token, requireBlogSettingsSection('siteIdentity', settings).website),
    CONFIRM_TTL_HOURS,
    requireBlogSettingsSection('newsletter', settings),
  )
  if (!sent.ok) {
    log.warn('Confirm email not sent', { email, reason: sent.reason })
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('newsletter.error.confirmMailFailed'))
  }
}

export async function confirm(
  db: Database,
  rawToken: string,
  settings: BlogSettingsBundle | null,
): Promise<NewsletterSubscriberRow> {
  requireNewsletterEnabled(settings)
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

export async function unsubscribe(
  db: Database,
  id: number,
  signature: string,
  settings: BlogSettingsBundle | null,
): Promise<void> {
  requireNewsletterEnabled(settings)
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
