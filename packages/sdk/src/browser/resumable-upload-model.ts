import type { UploadTicketOutput } from '@kobato/api/contracts/primitives'
import type { UploadPhase } from '@kobato/sdk/browser/resumable-upload-publisher'

import { TUS_BASE_PATHS, UPLOAD_MAX_CHUNK_BYTES } from '@kobato/api/contracts/primitives'
import { isRecord } from '@kobato/api/floor/utils/type-guards'

export type UploadScope = keyof typeof TUS_BASE_PATHS

const BUSY_PHASES: ReadonlySet<UploadPhase> = new Set(['preparing', 'uploading', 'retrying', 'processing'])

export function isUploadBusyPhase(phase: UploadPhase): boolean {
  return BUSY_PHASES.has(phase)
}

export interface StoredUploadRecord {
  v: 1
  scope: UploadScope
  key: string
  ticket: UploadTicketOutput
  fileFacts: { name: string; type: string; size: number; lastModified: number }
  intent: unknown
  sentBytes: number
  createdAt: string
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface UploadFileFacts {
  name: string
  type: string
  size: number
  lastModified: number
}

interface FingerprintInput {
  origin: string
  scope: UploadScope
  kind: string
  key: string
  intent: unknown
  ownerKey: string | null
  file: UploadFileFacts
}

export function locationOrigin(): string {
  return globalThis.location?.origin ?? ''
}

function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => canonicalizeJson(entry))
  }
  if (isRecord(value)) {
    const keys = Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    const canonical: Record<string, unknown> = {}
    for (const key of keys) {
      canonical[key] = canonicalizeJson(value[key])
    }
    return canonical
  }
  return value
}

export function computeFingerprint(input: FingerprintInput): string {
  return JSON.stringify([
    'kobato-upload-v1',
    input.origin,
    input.ownerKey,
    input.scope,
    input.kind,
    input.key,
    canonicalizeJson(input.intent),
    input.file.name,
    input.file.type,
    input.file.size,
    input.file.lastModified,
  ])
}

export function isEffectiveChunkSize(chunkSize: unknown): chunkSize is number {
  return (
    typeof chunkSize === 'number' &&
    Number.isSafeInteger(chunkSize) &&
    chunkSize > 0 &&
    chunkSize <= UPLOAD_MAX_CHUNK_BYTES
  )
}

function isUuidShape(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

function isParseableInstant(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}

function isExpectedUploadPath(uploadUrl: unknown, origin: string, scope: UploadScope, id: string): uploadUrl is string {
  if (typeof uploadUrl !== 'string' || uploadUrl === '') {
    return false
  }
  let url: URL
  try {
    url = new URL(uploadUrl, origin)
  } catch {
    return false
  }
  return url.origin === origin && url.pathname === `${TUS_BASE_PATHS[scope]}/${id}`
}

export function validateTicket(ticket: UploadTicketOutput, scope: UploadScope, origin: string): void {
  if (!isUuidShape(ticket.id)) {
    throw new TypeError('the upload ticket carries no valid upload id')
  }
  if (!isExpectedUploadPath(ticket.uploadUrl, origin, scope, ticket.id)) {
    throw new TypeError('the upload ticket points outside the expected tus path')
  }
  if (!isEffectiveChunkSize(ticket.chunkSize)) {
    throw new TypeError('the upload ticket carries an invalid chunk size')
  }
  if (!isParseableInstant(ticket.expiresAt)) {
    throw new TypeError('the upload ticket carries an invalid expiry')
  }
}

export function validateStoredRecord(value: unknown, origin: string): StoredUploadRecord | null {
  if (!isRecord(value)) {
    return null
  }
  if (value.v !== 1) {
    return null
  }
  const scope = value.scope
  if ((scope !== 'admin' && scope !== 'account-setup') || typeof value.key !== 'string' || value.key === '') {
    return null
  }
  const ticket = value.ticket
  if (!isRecord(ticket)) {
    return null
  }
  const { id, uploadUrl, chunkSize, expiresAt } = ticket
  if (!isUuidShape(id) || !isExpectedUploadPath(uploadUrl, origin, scope, id)) {
    return null
  }
  if (!isEffectiveChunkSize(chunkSize)) {
    return null
  }
  if (!isParseableInstant(expiresAt) || Date.parse(expiresAt) <= Date.now()) {
    return null
  }
  const facts = value.fileFacts
  if (
    !isRecord(facts) ||
    typeof facts.name !== 'string' ||
    typeof facts.type !== 'string' ||
    !isNonNegativeSafeInteger(facts.size) ||
    !isNonNegativeSafeInteger(facts.lastModified)
  ) {
    return null
  }
  if (value.intent === undefined || typeof value.createdAt !== 'string' || !isNonNegativeSafeInteger(value.sentBytes)) {
    return null
  }
  return {
    v: 1,
    scope,
    key: value.key,
    ticket: { id, uploadUrl, chunkSize, expiresAt },
    fileFacts: {
      name: facts.name,
      type: facts.type,
      size: facts.size,
      lastModified: facts.lastModified,
    },
    intent: value.intent,
    sentBytes: value.sentBytes,
    createdAt: value.createdAt,
  }
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export interface TusHttpResponseLike {
  getStatus(): number
  getHeader(header: string): string | undefined
  getBody(): string
}

export function parseHeaderNumber(raw: string | null | undefined): number | null {
  if (raw === undefined || raw === null || raw === '') {
    return null
  }
  const parsed = Number.parseInt(raw, 10)
  return Number.isNaN(parsed) ? null : parsed
}
