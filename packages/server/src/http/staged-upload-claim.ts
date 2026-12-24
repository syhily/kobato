import type { SetupUploadCreateInput } from '@kobato/api/contracts/account/setup'
import type { AdminUploadCreateInput } from '@kobato/api/contracts/admin/uploads'
import type { HandlerContext } from '@kobato/server/http/request-context'

import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { typedEntries } from '@kobato/api/floor/utils/type-guards'
import { isBrandingSlot } from '@kobato/server/domains/assets/services/storage'
import { localizedOrpcError } from '@kobato/server/http/orpc-base'
import { ActionFailure, descriptorFor, DomainError } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import {
  type StagedUploadRecord,
  type UploadScope,
  removeStagedUpload,
  stagedUploadPath,
  withStagedUpload,
  StagedUploadBusyError,
} from '@kobato/server/infra/uploads/staged-uploads'
import { COMMON_ERROR_STATUSES, ORPCError } from '@orpc/server'
import { openAsBlob } from 'node:fs'

const log = getLogger('uploads.claim')

type UploadCreateInput = AdminUploadCreateInput | SetupUploadCreateInput

export interface ClaimedStagedUploadAccess<K extends UploadCreateInput['kind']> {
  id: string
  scope: UploadScope
  kind: K
  ownerKey: string
  signal?: AbortSignal
}

export interface ClaimedStagedUpload<K extends UploadCreateInput['kind']> {
  path: string
  fileName: string
  contentType: string
  length: number
  payload: Extract<UploadCreateInput, { kind: K }>
}

function orpcErrorStatus(error: unknown): number {
  if (!(error instanceof ORPCError)) {
    return 500
  }
  const entry = typedEntries(COMMON_ERROR_STATUSES).find(([k]) => k === error.code)
  return entry?.[1] ?? 500
}

function hasPayloadKind<K extends UploadCreateInput['kind']>(
  payload: UploadCreateInput,
  kind: K,
): payload is Extract<UploadCreateInput, { kind: K }> {
  return payload.kind === kind
}

function isDefinitiveDomainRejection(error: unknown): boolean {
  if (error instanceof DomainError || error instanceof ActionFailure) {
    return true
  }
  if (!(error instanceof ORPCError)) {
    return false
  }
  const status = orpcErrorStatus(error)
  return status >= 400 && status < 500
}

function ensureClaimRole(context: HandlerContext, payload: UploadCreateInput): void {
  if (payload.kind === 'setupBackup') {
    return
  }
  const adminOnly = payload.kind !== 'image' || payload.metadata.kind !== 'generic'
  if (adminOnly && (context.viewer === null || !hasAtLeast(context.viewer.role, 'admin'))) {
    throw localizedOrpcError(context, 'FORBIDDEN', 'error.api.insufficientPermissions')
  }
}

function ensureClaimablePayload(payload: UploadCreateInput): void {
  if (payload.kind === 'branding' && !isBrandingSlot(payload.slot)) {
    throw new ActionFailure(400, descriptorFor('branding.error.unknownSlot'))
  }
}

export async function claimedFile<K extends UploadCreateInput['kind']>(claimed: ClaimedStagedUpload<K>): Promise<File> {
  return new File([await openAsBlob(claimed.path, { type: claimed.contentType })], claimed.fileName, {
    type: claimed.contentType,
  })
}

export async function claimStagedUpload<K extends UploadCreateInput['kind'], T>(
  context: HandlerContext,
  access: ClaimedStagedUploadAccess<K>,
  run: (claimed: ClaimedStagedUpload<K>) => Promise<T>,
): Promise<T> {
  try {
    return await withStagedUpload(
      access.id,
      async (record: StagedUploadRecord | null) => {
        if (
          record === null ||
          record.scope !== access.scope ||
          record.ownerKey !== access.ownerKey ||
          record.payload.kind !== access.kind
        ) {
          throw localizedOrpcError(context, 'NOT_FOUND', 'uploads.error.notFound')
        }
        if (Date.parse(record.expiresAt) <= Date.now()) {
          throw localizedOrpcError(context, 'GONE', 'uploads.error.expired')
        }
        if (record.size !== record.payload.file.byteLength) {
          throw localizedOrpcError(context, 'CONFLICT', 'uploads.error.incomplete')
        }
        ensureClaimRole(context, record.payload)
        ensureClaimablePayload(record.payload)
        if (!hasPayloadKind(record.payload, access.kind)) {
          throw new Error(`payload kind ${record.payload.kind} does not match ${access.kind}`)
        }
        const claimed: ClaimedStagedUpload<K> = {
          path: stagedUploadPath(record.id),
          fileName: record.payload.file.fileName,
          contentType: record.payload.file.contentType,
          length: record.payload.file.byteLength,
          payload: record.payload,
        }
        let result: T
        try {
          result = await run(claimed)
        } catch (error) {
          if (isDefinitiveDomainRejection(error)) {
            await removeStagedUpload(record)
          }
          throw error
        }
        await removeStagedUpload(record)
        return result
      },
      { signal: access.signal },
    )
  } catch (error) {
    if (error instanceof StagedUploadBusyError) {
      throw localizedOrpcError(context, 'SERVICE_UNAVAILABLE', 'uploads.error.busy')
    }
    if (!(error instanceof ORPCError) && !isDefinitiveDomainRejection(error) && access.signal?.aborted) {
      log.debug('Staged upload request ended before its body settled', { id: access.id, scope: access.scope })
      throw localizedOrpcError(context, 'SERVICE_UNAVAILABLE', 'error.api.timeout')
    }
    throw error
  }
}
