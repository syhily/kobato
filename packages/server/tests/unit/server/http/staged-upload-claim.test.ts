import { UPLOAD_TURN_WAIT_MS } from '@kobato/api/contracts/primitives'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { adminUploadsRouter } from '@kobato/server/http/controllers/admin/uploads.controller'
import { claimStagedUpload } from '@kobato/server/http/staged-upload-claim'
import { ActionFailure, descriptorFor, DomainError } from '@kobato/server/infra/http/errors'
import {
  __resetStagedUploadsForTests,
  createStagedUpload,
  readStagedUpload,
  stagedUploadPath,
} from '@kobato/server/infra/uploads/staged-uploads'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import {
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
  holdStagedUploadTurn,
  stageUploadForTests,
  stagedFileExists,
} from '@kobato/server/tests/utils/staged-uploads'
import { call, ORPCError, TimeoutError } from '@orpc/server'
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'

const ctx = makeAuthedCtx({ userId: '1', role: 'admin' })
const OWNER = '1'

let uploadsRoot: string

beforeEach(async () => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  await disarmStagedUploadsForTests(uploadsRoot)
})

async function stageCompleteBackup(fileName = 'backup.tar.gz'): Promise<string> {
  return stageUploadForTests({
    scope: 'admin',
    ownerKey: OWNER,
    payload: {
      kind: 'backup',
      file: { fileName, contentType: 'application/octet-stream', byteLength: 8 },
    },
    bytes: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]),
  })
}

async function stageCompleteFont(): Promise<string> {
  return stageUploadForTests({
    scope: 'admin',
    ownerKey: OWNER,
    payload: {
      kind: 'font',
      familyName: 'Fira Code',
      file: { fileName: 'font.ttf', contentType: 'font/ttf', byteLength: 8 },
    },
    bytes: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]),
  })
}

async function headUpload(id: string): Promise<{ offset: number; length: number }> {
  const status = await call(adminUploadsRouter.status, { id }, { context: ctx })
  return { offset: status.offset, length: status.length }
}

describe('claimStagedUpload — claim checks', () => {
  it('hands the narrowed typed create payload to the callback and removes the upload on success', async () => {
    const id = await stageCompleteFont()
    const stagedPath = stagedUploadPath(id)

    const claimed = await claimStagedUpload(
      ctx,
      { id, scope: 'admin', kind: 'font', ownerKey: OWNER },
      async (payload) => {
        expect(payload.path).toBe(stagedPath)
        expect(payload.fileName).toBe('font.ttf')
        expect(payload.contentType).toBe('font/ttf')
        expect(payload.length).toBe(8)
        return payload
      },
    )

    expect(claimed.payload.kind).toBe('font')
    expect(claimed.payload.familyName).toBe('Fira Code')
    expectTypeOf(claimed.payload.familyName).toEqualTypeOf<string>()
    expect(await stagedFileExists(stagedPath)).toBe(false)
    expect(await readStagedUpload(id)).toBeNull()
  })

  it('answers 404 uploads.error.notFound for a wrong owner and keeps the record', async () => {
    const id = await stageCompleteBackup()

    await expect(
      claimStagedUpload(ctx, { id, scope: 'admin', kind: 'backup', ownerKey: 'someone-else' }, async () => 'never'),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      data: { descriptor: { messageKey: 'uploads.error.notFound' } },
    })
    expect(await readStagedUpload(id)).not.toBeNull()
  })

  it('answers 404 for a kind other than the procedure kind', async () => {
    const id = await stageCompleteBackup()

    await expect(
      claimStagedUpload(ctx, { id, scope: 'admin', kind: 'maxmind', ownerKey: OWNER }, async () => 'never'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await readStagedUpload(id)).not.toBeNull()
  })

  it('answers 410 uploads.error.expired once the sliding expiry passed', async () => {
    const id = await stageCompleteBackup()
    vi.setSystemTime(new Date('2026-01-08T00:00:00.000Z'))

    await expect(
      claimStagedUpload(ctx, { id, scope: 'admin', kind: 'backup', ownerKey: OWNER }, async () => 'never'),
    ).rejects.toMatchObject({
      code: 'GONE',
      data: { descriptor: { messageKey: 'uploads.error.expired' } },
    })
    expect(await readStagedUpload(id)).not.toBeNull()
  })

  it('answers 409 uploads.error.incomplete unless the data file size equals the declared length', async () => {
    const record = await createStagedUpload({
      scope: 'admin',
      ownerKey: OWNER,
      payload: {
        kind: 'backup',
        file: { fileName: 'backup.tar.gz', contentType: 'application/octet-stream', byteLength: 8 },
      },
    })
    await expect(
      claimStagedUpload(ctx, { id: record.id, scope: 'admin', kind: 'backup', ownerKey: OWNER }, async () => 'never'),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      data: { descriptor: { messageKey: 'uploads.error.incomplete' } },
    })
    expect(await readStagedUpload(record.id)).not.toBeNull()
  })

  it('answers 403 error.api.insufficientPermissions for a viewer downgraded after the bytes finished', async () => {
    const id = await stageCompleteBackup()

    await expect(
      claimStagedUpload(
        makeAuthedCtx({ userId: OWNER, role: 'author' }),
        { id, scope: 'admin', kind: 'backup', ownerKey: OWNER },
        async () => 'never',
      ),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      data: { descriptor: { messageKey: 'error.api.insufficientPermissions' } },
    })
    const record = await readStagedUpload(id)
    expect(record).not.toBeNull()
    expect(record!.size).toBe(record!.payload.file.byteLength)
  })

  it('answers 503 uploads.error.busy when the turn is still held after the 30-second bound', async () => {
    const id = await stageCompleteBackup()
    const holder = await holdStagedUploadTurn(id)

    const waiting = expect(
      claimStagedUpload(ctx, { id, scope: 'admin', kind: 'backup', ownerKey: OWNER }, async () => 'never'),
    ).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      data: { descriptor: { messageKey: 'uploads.error.busy' } },
    })
    await vi.advanceTimersByTimeAsync(UPLOAD_TURN_WAIT_MS)
    await waiting

    holder.release()
    await expect(holder.settled).resolves.toBeUndefined()
  })

  it('answers 503 error.api.timeout when the request aborts while waiting for the turn', async () => {
    const id = await stageCompleteBackup()
    const holder = await holdStagedUploadTurn(id)
    const controller = new AbortController()

    const waiting = claimStagedUpload(
      ctx,
      { id, scope: 'admin', kind: 'backup', ownerKey: OWNER, signal: controller.signal },
      async () => 'never',
    )
    controller.abort(new Error('request aborted'))
    await expect(waiting).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      data: { descriptor: { messageKey: 'error.api.timeout' } },
    })

    holder.release()
    await expect(holder.settled).resolves.toBeUndefined()
    expect(await headUpload(id)).toEqual({ offset: 8, length: 8 })
  })
})

describe('claimStagedUpload — completion outcomes', () => {
  it('consumes the upload on a definitive DomainError', async () => {
    const id = await stageCompleteBackup()

    await expect(
      claimStagedUpload(ctx, { id, scope: 'admin', kind: 'backup', ownerKey: OWNER }, async () => {
        throw new DomainError('BAD_REQUEST', descriptorFor('backup.error.invalidFile'))
      }),
    ).rejects.toBeInstanceOf(DomainError)
    expect(await readStagedUpload(id)).toBeNull()
  })

  it('consumes the upload on a definitive ActionFailure', async () => {
    const id = await stageCompleteBackup()

    await expect(
      claimStagedUpload(ctx, { id, scope: 'admin', kind: 'backup', ownerKey: OWNER }, async () => {
        throw new ActionFailure(400, descriptorFor('branding.error.unknownSlot'))
      }),
    ).rejects.toBeInstanceOf(ActionFailure)
    expect(await readStagedUpload(id)).toBeNull()
  })

  it('consumes the upload on a defined 4xx ORPCError', async () => {
    const id = await stageCompleteBackup()

    await expect(
      claimStagedUpload(ctx, { id, scope: 'admin', kind: 'backup', ownerKey: OWNER }, async () => {
        throw new ORPCError('BAD_REQUEST', { data: undefined })
      }),
    ).rejects.toBeInstanceOf(ORPCError)
    expect(await readStagedUpload(id)).toBeNull()
  })

  it('keeps the complete upload on a 5xx ORPCError so a following HEAD reports offset === length', async () => {
    const id = await stageCompleteBackup()

    await expect(
      claimStagedUpload(ctx, { id, scope: 'admin', kind: 'backup', ownerKey: OWNER }, async () => {
        throw new ORPCError('INTERNAL_SERVER_ERROR', { data: undefined })
      }),
    ).rejects.toBeInstanceOf(ORPCError)
    expect(await headUpload(id)).toEqual({ offset: 8, length: 8 })
    expect(await stagedFileExists(stagedUploadPath(id))).toBe(true)
  })

  it('keeps the complete upload on a timeout', async () => {
    const id = await stageCompleteBackup()

    await expect(
      claimStagedUpload(ctx, { id, scope: 'admin', kind: 'backup', ownerKey: OWNER }, async () => {
        throw new TimeoutError()
      }),
    ).rejects.toBeInstanceOf(TimeoutError)
    expect(await headUpload(id)).toEqual({ offset: 8, length: 8 })
  })

  it('keeps the complete upload when the request aborts mid-callback', async () => {
    const id = await stageCompleteBackup()
    const controller = new AbortController()

    await expect(
      claimStagedUpload(
        ctx,
        { id, scope: 'admin', kind: 'backup', ownerKey: OWNER, signal: controller.signal },
        async () => {
          controller.abort(new Error('request aborted'))
          throw controller.signal.reason
        },
      ),
    ).rejects.toBeInstanceOf(Error)
    expect(await headUpload(id)).toEqual({ offset: 8, length: 8 })
  })

  it('rethrows a definitive DomainError instead of answering 503 when the request aborts mid-callback', async () => {
    const id = await stageCompleteBackup()
    const controller = new AbortController()

    await expect(
      claimStagedUpload(
        ctx,
        { id, scope: 'admin', kind: 'backup', ownerKey: OWNER, signal: controller.signal },
        async () => {
          controller.abort(new Error('request aborted'))
          throw new DomainError('BAD_REQUEST', descriptorFor('backup.error.invalidFile'))
        },
      ),
    ).rejects.toBeInstanceOf(DomainError)
    expect(await readStagedUpload(id)).toBeNull()
  })

  it('keeps the complete upload on an unexpected exception', async () => {
    const id = await stageCompleteBackup()

    await expect(
      claimStagedUpload(ctx, { id, scope: 'admin', kind: 'backup', ownerKey: OWNER }, async () => {
        throw new TypeError('something unexpected')
      }),
    ).rejects.toBeInstanceOf(TypeError)
    expect(await headUpload(id)).toEqual({ offset: 8, length: 8 })
  })
})
