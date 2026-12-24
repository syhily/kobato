import type { HandlerContext } from '@kobato/server/http/request-context'

import { uploadChunkSize } from '@kobato/api/contracts/primitives'
import { tusRequestBody } from '@kobato/server/http/plugins/tus-upload-handler-plugin'
import { resolveMaxBodySize } from '@kobato/server/http/request/max-body-size'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import {
  StagedUploadAdmissionError,
  StagedUploadAppendError,
  StagedUploadBusyError,
  type StagedUploadPayload,
  type StagedUploadRecord,
  type UploadScope,
  appendStagedUpload,
  createStagedUpload,
  readStagedUpload,
  removeStagedUpload,
  withStagedUpload,
} from '@kobato/server/infra/uploads/staged-uploads'
import { ORPCError } from '@orpc/server'
import { HTTPException } from 'hono/http-exception'

const log = getLogger('uploads.shared')

export interface StagedUploadAccess {
  id: string
  scope: UploadScope
  ownerKey: string
  signal?: AbortSignal
}

async function withStagedUploadAccess<T>(
  context: HandlerContext,
  access: StagedUploadAccess,
  run: (record: StagedUploadRecord, signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const signal = access.signal ?? new AbortController().signal
  try {
    return await withStagedUpload(
      access.id,
      async (record) => {
        if (record === null || record.scope !== access.scope || record.ownerKey !== access.ownerKey) {
          throw new DomainError('NOT_FOUND', descriptorFor('uploads.error.notFound'))
        }
        if (Date.parse(record.expiresAt) <= Date.now()) {
          throw new DomainError('GONE', descriptorFor('uploads.error.expired'))
        }
        return run(record, signal)
      },
      { signal },
    )
  } catch (error) {
    if (error instanceof StagedUploadAppendError) {
      if (error.reason === 'over_length') {
        throw new DomainError('PAYLOAD_TOO_LARGE', descriptorFor('uploads.error.overLength'))
      }
      log.debug('Staged upload append hit the idle timeout', {
        id: access.id,
        scope: access.scope,
        reason: error.reason,
      })
      throw new DomainError('SERVICE_UNAVAILABLE', descriptorFor('error.api.timeout'))
    }
    if (error instanceof StagedUploadBusyError) {
      throw new DomainError('SERVICE_UNAVAILABLE', descriptorFor('uploads.error.busy'))
    }
    if (error instanceof HTTPException && error.status === 413) {
      throw new DomainError('PAYLOAD_TOO_LARGE', descriptorFor('error.api.payloadTooLarge'))
    }
    if (!(error instanceof ORPCError) && signal.aborted) {
      log.debug('Staged upload request ended before its body settled', { id: access.id, scope: access.scope })
      throw new DomainError('SERVICE_UNAVAILABLE', descriptorFor('error.api.timeout'))
    }
    throw error
  }
}

function ensureAppendOffset(context: HandlerContext, record: StagedUploadRecord, offset: number): void {
  if (offset !== record.size) {
    throw new DomainError('CONFLICT', descriptorFor('uploads.error.offsetMismatch'))
  }
}

function ensureContentLengthFits(context: HandlerContext, record: StagedUploadRecord): void {
  const header = context.request.headers.get('content-length')
  if (header === null) {
    return
  }
  const contentLength = Number.parseInt(header, 10)
  if (!Number.isSafeInteger(contentLength) || contentLength < 0) {
    return
  }
  if (record.size + contentLength > record.payload.file.byteLength) {
    throw new DomainError('PAYLOAD_TOO_LARGE', descriptorFor('uploads.error.overLength'))
  }
}

function writeUploadExpires(context: HandlerContext, record: StagedUploadRecord): void {
  context.responseHeaders.set('Upload-Expires', new Date(record.expiresAt).toUTCString())
}

async function appendedUploadExpires(context: HandlerContext, record: StagedUploadRecord): Promise<void> {
  const advanced = await readStagedUpload(record.id)
  writeUploadExpires(context, advanced ?? record)
}

export async function admitStagedUpload(
  context: HandlerContext,
  input: { scope: UploadScope; ownerKey: string; payload: StagedUploadPayload },
): Promise<StagedUploadRecord> {
  try {
    return await createStagedUpload(input)
  } catch (error) {
    if (error instanceof StagedUploadAdmissionError) {
      throw new DomainError(
        'TOO_MANY_REQUESTS',
        descriptorFor(error.reason === 'owner_cap' ? 'uploads.error.tooManyPending' : 'uploads.error.stagingFull'),
      )
    }
    throw error
  }
}

export function stagedUploadTicket(
  record: StagedUploadRecord,
  basePath: string,
): { id: string; uploadUrl: string; chunkSize: number; expiresAt: string } {
  return {
    id: record.id,
    uploadUrl: `${basePath}/${record.id}`,
    chunkSize: uploadChunkSize(resolveMaxBodySize()),
    expiresAt: record.expiresAt,
  }
}

export interface StagedUploadProcedureOwner<C extends HandlerContext> {
  scope: UploadScope
  ownerKey: (context: C) => string
}

interface StagedUploadProcedureOptions<C extends HandlerContext, TInput> {
  input: TInput
  context: C
  signal?: AbortSignal | undefined
}

export function stagedUploadProcedures<C extends HandlerContext>(
  owner: StagedUploadProcedureOwner<C>,
): {
  append: (options: StagedUploadProcedureOptions<C, { id: string; offset: number }>) => Promise<{ offset: number }>
  status: (
    options: StagedUploadProcedureOptions<C, { id: string }>,
  ) => Promise<{ offset: number; length: number; chunkSize: number }>
  terminate: (options: StagedUploadProcedureOptions<C, { id: string }>) => Promise<void>
} {
  const accessOf = (input: { id: string }, context: C, signal: AbortSignal | undefined): StagedUploadAccess => ({
    id: input.id,
    scope: owner.scope,
    ownerKey: owner.ownerKey(context),
    signal,
  })
  return {
    append: async ({ input, context, signal }) => {
      return withStagedUploadAccess(context, accessOf(input, context, signal), async (record, pumpSignal) => {
        ensureContentLengthFits(context, record)
        ensureAppendOffset(context, record, input.offset)
        const body = tusRequestBody(context)
        if (body === undefined) {
          throw new DomainError('BAD_REQUEST', descriptorFor('error.api.badRequest'))
        }
        const offset = await appendStagedUpload(record, body, pumpSignal)
        await appendedUploadExpires(context, record)
        return { offset }
      })
    },
    status: async ({ input, context, signal }) => {
      return withStagedUploadAccess(context, accessOf(input, context, signal), async (record) => {
        writeUploadExpires(context, record)
        return {
          offset: record.size,
          length: record.payload.file.byteLength,
          chunkSize: uploadChunkSize(resolveMaxBodySize()),
        }
      })
    },
    terminate: async ({ input, context, signal }) => {
      return withStagedUploadAccess(context, accessOf(input, context, signal), async (record) => {
        await removeStagedUpload(record)
      })
    },
  }
}
