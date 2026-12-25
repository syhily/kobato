import type { Database } from '@kobato/db/sqlite/database'
import type { AppRuntime } from '@kobato/server/infra/runtime'

import { adminFontDto, type AdminFontDto, FONT_MAX_BYTES } from '@kobato/api/contracts/admin/fonts'
import { insertFont, updateFontPackage, findFontByHash } from '@kobato/db/sqlite/operations/system/font'
import { toAdminFontDto } from '@kobato/server/domains/media/fonts/read'
import { type FontSplitFn, sliceFont } from '@kobato/server/domains/media/fonts/slice'
import {
  deleteStaleFontPackage,
  fontCssKey,
  putFont,
  type FontPackageFile,
} from '@kobato/server/domains/media/fonts/storage'
import { fontSplitAlgorithmVersion } from '@kobato/server/domains/media/fonts/vendor/napi-split'
import { createInflight } from '@kobato/server/infra/cache/inflight'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { createHash } from 'node:crypto'

function detectFontKind(buffer: Uint8Array): 'ttf' | 'otf' | null {
  if (buffer.length < 4) {
    return null
  }
  if (buffer[0] === 0x00 && buffer[1] === 0x01 && buffer[2] === 0x00 && buffer[3] === 0x00) {
    return 'ttf'
  }
  if (buffer[0] === 0x4f && buffer[1] === 0x54 && buffer[2] === 0x54 && buffer[3] === 0x4f) {
    return 'otf'
  }
  return null
}

function validateFontTableBounds(buffer: Uint8Array): void {
  if (buffer.length < 12) {
    throw new DomainError('BAD_REQUEST', descriptorFor('fonts.error.tableDirectory'))
  }
  const numTables = (buffer[4] << 8) | buffer[5]
  for (let i = 0; i < numTables; i++) {
    const off = 12 + i * 16
    if (off + 16 > buffer.length) {
      throw new DomainError(
        'BAD_REQUEST',
        descriptorFor('fonts.error.tableTruncated', { index: i + 1, total: numTables }),
      )
    }
    const tag = String.fromCharCode(buffer[off], buffer[off + 1], buffer[off + 2], buffer[off + 3])
    const tableOffset = (buffer[off + 8] << 24) | (buffer[off + 9] << 16) | (buffer[off + 10] << 8) | buffer[off + 11]
    const tableLength = (buffer[off + 12] << 24) | (buffer[off + 13] << 16) | (buffer[off + 14] << 8) | buffer[off + 15]
    if (tableOffset + tableLength > buffer.length) {
      throw new DomainError(
        'BAD_REQUEST',
        descriptorFor('fonts.error.tableOutOfBounds', {
          tag,
          offset: tableOffset,
          length: tableLength,
          size: buffer.length,
        }),
      )
    }
  }
}

function sha256Hex(buffer: Uint8Array): string {
  return createHash('sha256').update(buffer).digest('hex')
}

const uploadInflight = createInflight()

interface UploadFontInput {
  buffer: Uint8Array
  sourceName: string
  familyName: string
}

export async function uploadFont(
  db: Database,
  input: UploadFontInput,
  runtime: AppRuntime,
  options: { splitFn?: FontSplitFn; algorithmVersion?: string } = {},
): Promise<AdminFontDto> {
  const { buffer, familyName } = input

  const trimmedFamily = familyName.trim()
  if (trimmedFamily === '') {
    throw new DomainError('BAD_REQUEST', descriptorFor('fonts.error.nameRequired'))
  }
  if (buffer.length === 0) {
    throw new DomainError('BAD_REQUEST', descriptorFor('common.error.uploadEmpty'))
  }
  if (buffer.length > FONT_MAX_BYTES) {
    throw new DomainError('BAD_REQUEST', descriptorFor('fonts.error.tooLarge', { max: FONT_MAX_BYTES }))
  }
  if (!detectFontKind(buffer)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('fonts.error.wrongFormat'))
  }
  validateFontTableBounds(buffer)

  const hash = sha256Hex(buffer)
  return uploadInflight.run(
    hash,
    () => uploadFontExclusive(db, input, trimmedFamily, hash, runtime, options),
    adminFontDto,
  )
}

async function uploadFontExclusive(
  db: Database,
  input: UploadFontInput,
  trimmedFamily: string,
  hash: string,
  runtime: AppRuntime,
  options: { splitFn?: FontSplitFn; algorithmVersion?: string },
): Promise<AdminFontDto> {
  const algorithmVersion = options.algorithmVersion ?? fontSplitAlgorithmVersion()

  const existing = await findFontByHash(db, hash)
  if (existing && existing.cssKey === fontCssKey(hash, algorithmVersion) && existing.familyName === trimmedFamily) {
    return toAdminFontDto(existing)
  }

  const sliced = await sliceFont(Buffer.from(input.buffer), { fontFamily: trimmedFamily }, options.splitFn)

  const files: FontPackageFile[] = [
    { name: 'result.css', body: Buffer.from(sliced.css), contentType: 'text/css; charset=utf-8' },
    ...sliced.chunks.map((c) => ({
      name: c.name,
      body: Buffer.from(c.data),
      contentType: 'font/woff2',
    })),
  ]
  const { driver } = await putFont(hash, algorithmVersion, files, runtime)

  const etag = sha256Hex(sliced.css)
  const cssKey = fontCssKey(hash, algorithmVersion)

  if (existing) {
    await updateFontPackage(db, existing.id, {
      familyName: trimmedFamily,
      cssKey,
      etag,
      chunkCount: sliced.chunkCount,
      totalBytes: sliced.totalBytes,
      storageDriver: driver,
    })
    await deleteStaleFontPackage(hash, driver, algorithmVersion, runtime).catch(() => undefined)
    const refreshed = await findFontByHash(db, hash)
    return toAdminFontDto(refreshed ?? existing)
  }

  const row = await insertFont(db, {
    familyName: trimmedFamily,
    sourceName: input.sourceName,
    hash,
    cssKey,
    storageDriver: driver,
    chunkCount: sliced.chunkCount,
    totalBytes: sliced.totalBytes,
    etag,
  })
  return toAdminFontDto(row)
}
