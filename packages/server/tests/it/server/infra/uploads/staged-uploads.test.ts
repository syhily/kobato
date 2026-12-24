import {
  UPLOAD_COMPLETE_TTL_MS,
  UPLOAD_IDLE_EVICTION_MS,
  UPLOAD_INCOMPLETE_TTL_MS,
  UPLOAD_TURN_WAIT_MS,
} from '@kobato/api/contracts/primitives'
import { randomUUID } from 'node:crypto'
import { readFile, stat, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { StagedUploadRecord } from '../../../../../src/infra/uploads/staged-uploads'

import { UPLOADS_DIR } from '../../../../../src/infra/data-paths'
import {
  StagedUploadAppendError,
  StagedUploadBusyError,
  StagedUploadInvalidIdError,
  __resetStagedUploadsForTests,
  __stagedUploadTurnCountForTests,
  appendStagedUpload,
  createStagedUpload,
  readStagedUpload,
  removeStagedUpload,
  stagedUploadPath,
  sweepStagedUploads,
  withStagedUpload,
} from '../../../../../src/infra/uploads/staged-uploads'
import {
  HOUR,
  MIB,
  STAGED_UPLOADS_T0 as T0,
  adminUploadPayload as adminPayload,
  armStagedUploadsForTests,
  bytes,
  disarmStagedUploadsForTests,
  failingStream,
  gatedStream,
  generatedStream,
  holdStagedUploadTurn,
  stagedDataSize,
  stagedFileExists,
  streamOf,
} from '../../../../utils/staged-uploads'

let uploadsRoot: string

beforeEach(async () => {
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  await disarmStagedUploadsForTests(uploadsRoot)
})

async function appendInTurn(
  record: StagedUploadRecord,
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
): Promise<number> {
  return withStagedUpload(record.id, (staged) => appendStagedUpload(staged!, body, signal))
}

function expectStagedAppendError(error: unknown): StagedUploadAppendError {
  if (!(error instanceof StagedUploadAppendError)) {
    throw new TypeError('expected a StagedUploadAppendError')
  }
  return error
}

describe('staged upload store — records and files', () => {
  it('creates an empty 0o600 data file and a 0o600 sidecar and reads the record back', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(512) })

    expect(record.size).toBe(0)
    expect(record.completedAt).toBeNull()
    expect(record.expiresAt).toBe(new Date(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS).toISOString())
    expect(await stagedDataSize(record.id)).toBe(0)

    const dataInfo = await stat(stagedUploadPath(record.id))
    const sidecarInfo = await stat(join(uploadsRoot, `${record.id}.json`))
    expect(dataInfo.mode & 0o777).toBe(0o600)
    expect(sidecarInfo.mode & 0o777).toBe(0o600)

    const read = await readStagedUpload(record.id)
    expect(read).toEqual(record)
    expect(JSON.parse(await readFile(join(uploadsRoot, `${record.id}.json`), 'utf8'))).toMatchObject({
      v: 1,
      id: record.id,
      scope: 'admin',
      ownerKey: 'owner-1',
    })
  })

  it('creates data/uploads with mode 0o700 at import', async () => {
    const uploadsInfo = await stat(UPLOADS_DIR)
    expect(uploadsInfo.mode & 0o777).toBe(0o700)
  })

  it('rejects ids that do not match the upload id shape before building a path', async () => {
    expect(() => stagedUploadPath('../escape')).toThrow(StagedUploadInvalidIdError)
    expect(() => stagedUploadPath('short-id')).toThrow(StagedUploadInvalidIdError)
    await expect(readStagedUpload('../escape')).rejects.toThrow(StagedUploadInvalidIdError)
    await expect(withStagedUpload('../escape', async () => 1)).rejects.toThrow(StagedUploadInvalidIdError)
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(8) })
    await expect(removeStagedUpload({ ...record, id: '../escape' })).rejects.toThrow(StagedUploadInvalidIdError)
  })

  it('removes the sidecar first and the data file second and is idempotent', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(512) })

    await removeStagedUpload(record)

    expect(await readStagedUpload(record.id)).toBeNull()
    expect(await stagedFileExists(stagedUploadPath(record.id))).toBe(false)
    await expect(removeStagedUpload(record)).resolves.toBeUndefined()
  })
})

describe('staged upload store — append', () => {
  it('keeps the bytes of an aborted append, slides expiry and reports the abort reason', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(4096) })
    const { stream, reachedSecondPull } = gatedStream(bytes(1024))
    const controller = new AbortController()
    const abortReason = new Error('client went away')

    vi.setSystemTime(T0.getTime() + 3 * HOUR)
    const appendPromise = appendInTurn(record, stream, controller.signal)
    await reachedSecondPull
    controller.abort(abortReason)
    await expect(appendPromise).rejects.toBe(abortReason)

    expect(await stagedDataSize(record.id)).toBe(1024)
    const after = await readStagedUpload(record.id)
    expect(after?.size).toBe(1024)
    expect(after?.completedAt).toBeNull()
    expect(after?.expiresAt).toBe(new Date(T0.getTime() + 3 * HOUR + UPLOAD_INCOMPLETE_TTL_MS).toISOString())
  })

  it('rejects an abnormal stream instead of returning a partial success, keeps the bytes and slides expiry', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(4096) })
    const failure = new Error('socket exploded')

    vi.setSystemTime(T0.getTime() + 5 * HOUR)
    const appendPromise = appendInTurn(record, failingStream(bytes(2048), failure), new AbortController().signal)
    await expect(appendPromise).rejects.toBe(failure)

    expect(await stagedDataSize(record.id)).toBe(2048)
    const after = await readStagedUpload(record.id)
    expect(after?.size).toBe(2048)
    expect(after?.completedAt).toBeNull()
    expect(after?.expiresAt).toBe(new Date(T0.getTime() + 5 * HOUR + UPLOAD_INCOMPLETE_TTL_MS).toISOString())
  })

  it('rejects with idle_timeout when no chunk arrives for 60 seconds, keeps the stalled bytes and slides expiry', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(4096) })
    const { stream, reachedSecondPull } = gatedStream(bytes(1024))

    const appendPromise = appendInTurn(record, stream, new AbortController().signal)
    await reachedSecondPull
    while ((await stagedDataSize(record.id)) < 1024) {
      await vi.advanceTimersByTimeAsync(0)
    }
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(60_000)
    const failure = await appendPromise.then(
      () => null,
      (error: unknown) => error,
    )
    expect(expectStagedAppendError(failure).reason).toBe('idle_timeout')

    expect(await stagedDataSize(record.id)).toBe(1024)
    const after = await readStagedUpload(record.id)
    expect(after?.size).toBe(1024)
    expect(after?.completedAt).toBeNull()
    expect(after?.expiresAt).toBe(new Date(T0.getTime() + 60_000 + UPLOAD_INCOMPLETE_TTL_MS).toISOString())
  })

  it('keeps the below-length prefix of the crossing chunk, stops the read and fails with over_length', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(10) })

    vi.setSystemTime(T0.getTime() + 5 * HOUR)
    let failure: unknown = null
    try {
      await appendInTurn(record, streamOf([bytes(6), bytes(10)]), new AbortController().signal)
    } catch (error) {
      failure = error
    }
    expect(expectStagedAppendError(failure).reason).toBe('over_length')

    expect(await stagedDataSize(record.id)).toBe(10)
    const after = await readStagedUpload(record.id)
    expect(after?.size).toBe(10)
    expect(after?.completedAt).toBe(new Date(T0.getTime() + 5 * HOUR).toISOString())
    expect(after?.expiresAt).toBe(new Date(T0.getTime() + 5 * HOUR + UPLOAD_COMPLETE_TTL_MS).toISOString())
  })

  it('rejects the first chunk of a zero-length upload with over_length without writing it', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(0) })

    let failure: unknown = null
    try {
      await appendInTurn(record, streamOf([bytes(4)]), new AbortController().signal)
    } catch (error) {
      failure = error
    }
    expect(expectStagedAppendError(failure).reason).toBe('over_length')

    expect(await stagedDataSize(record.id)).toBe(0)
    const after = await readStagedUpload(record.id)
    expect(after?.size).toBe(0)
    expect(after?.completedAt).toBe(T0.toISOString())
    expect(after?.expiresAt).toBe(new Date(T0.getTime() + UPLOAD_COMPLETE_TTL_MS).toISOString())
  })

  it('writes nothing when the append signal is already aborted', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) })
    const controller = new AbortController()
    const abortReason = new Error('aborted before the body')
    controller.abort(abortReason)

    const appendPromise = appendInTurn(record, streamOf([bytes(4)]), controller.signal)
    await expect(appendPromise).rejects.toBe(abortReason)

    expect(await stagedDataSize(record.id)).toBe(0)
    const after = await readStagedUpload(record.id)
    expect(after?.size).toBe(0)
    expect(after?.completedAt).toBeNull()
    expect(after?.expiresAt).toBe(new Date(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS).toISOString())
  })

  it('writes completedAt and the 7-day expiry on the completing append', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(10) })

    const offset = await appendInTurn(record, streamOf([bytes(10)]), new AbortController().signal)

    expect(offset).toBe(10)
    const after = await readStagedUpload(record.id)
    expect(after?.size).toBe(10)
    expect(after?.completedAt).toBe(T0.toISOString())
    expect(after?.expiresAt).toBe(new Date(T0.getTime() + UPLOAD_COMPLETE_TTL_MS).toISOString())
  })

  it('moves expiresAt of an incomplete upload to now plus 72 hours on every growth', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(100) })

    await appendInTurn(record, streamOf([bytes(40)]), new AbortController().signal)
    vi.setSystemTime(T0.getTime() + 10 * HOUR)
    const offset = await appendInTurn(
      (await readStagedUpload(record.id))!,
      streamOf([bytes(30)]),
      new AbortController().signal,
    )

    expect(offset).toBe(70)
    const after = await readStagedUpload(record.id)
    expect(after?.size).toBe(70)
    expect(after?.completedAt).toBeNull()
    expect(after?.expiresAt).toBe(new Date(T0.getTime() + 82 * HOUR).toISOString())
  })

  it('streams a generated 64 MiB body with the offset tracking the file size', async () => {
    const totalBytes = 64 * MIB
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(totalBytes) })

    const offset = await appendInTurn(record, generatedStream(totalBytes, MIB), new AbortController().signal)

    expect(offset).toBe(totalBytes)
    expect(await stagedDataSize(record.id)).toBe(totalBytes)
    const after = await readStagedUpload(record.id)
    expect(after?.size).toBe(totalBytes)
    expect(after?.completedAt).toBe(T0.toISOString())
    expect(after?.expiresAt).toBe(new Date(T0.getTime() + UPLOAD_COMPLETE_TTL_MS).toISOString())
  })

  it('creates a zero-byte upload as complete and sweeps it at its own 7-day expiry', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(0) })

    expect(record.completedAt).toBe(T0.toISOString())
    expect(record.expiresAt).toBe(new Date(T0.getTime() + UPLOAD_COMPLETE_TTL_MS).toISOString())
    const stored = await readStagedUpload(record.id)
    expect(stored?.size).toBe(0)

    vi.setSystemTime(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS + 60_000)
    expect(await sweepStagedUploads()).toBe(0)
    expect(await readStagedUpload(record.id)).not.toBeNull()

    vi.setSystemTime(T0.getTime() + UPLOAD_COMPLETE_TTL_MS + 60_000)
    expect(await sweepStagedUploads()).toBe(1)
    expect(await readStagedUpload(record.id)).toBeNull()
  })

  it('answers a clean empty append on a zero-byte upload without touching the sidecar', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(0) })

    const offset = await appendInTurn(record, streamOf([]), new AbortController().signal)

    expect(offset).toBe(0)
    const after = await readStagedUpload(record.id)
    expect(after?.size).toBe(0)
    expect(after?.completedAt).toBe(T0.toISOString())
    expect(after?.expiresAt).toBe(new Date(T0.getTime() + UPLOAD_COMPLETE_TTL_MS).toISOString())
  })
})

describe('staged upload store — turn wait', () => {
  it('treats waitMs 0 as try-only and skips a busy id', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) })
    const holder = await holdStagedUploadTurn(record.id)

    await expect(withStagedUpload(record.id, async () => 'second', { waitMs: 0 })).rejects.toBeInstanceOf(
      StagedUploadBusyError,
    )

    holder.release()
    await expect(holder.settled).resolves.toBeUndefined()
  })

  it('rejects a default waiter with busy after the 30 second bound without running it', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) })
    const holder = await holdStagedUploadTurn(record.id)

    const waiter = vi.fn(async () => 'second')
    const waiting = withStagedUpload(record.id, waiter)
    let failure: unknown = null
    try {
      await Promise.race([waiting, vi.advanceTimersByTimeAsync(UPLOAD_TURN_WAIT_MS).then(() => undefined)])
    } catch (error) {
      failure = error
    }
    expect(failure).toBeInstanceOf(StagedUploadBusyError)
    expect(waiter).not.toHaveBeenCalled()

    holder.release()
    await expect(holder.settled).resolves.toBeUndefined()
  })

  it('drops an aborted waiter from the queue with the abort reason and lets the next waiter through', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) })
    const holder = await holdStagedUploadTurn(record.id)

    const controller = new AbortController()
    const abortReason = new Error('request aborted')
    const waiterRan = vi.fn(async () => 'waiter')
    const abortedWaiter = withStagedUpload(record.id, waiterRan, { signal: controller.signal })
    const follower = withStagedUpload(record.id, async () => 'follower')

    controller.abort(abortReason)
    await expect(abortedWaiter).rejects.toBe(abortReason)
    expect(waiterRan).not.toHaveBeenCalled()

    holder.release()
    await expect(holder.settled).resolves.toBeUndefined()
    await expect(follower).resolves.toBe('follower')
  })

  it('rejects an already-aborted turn waiter at once with the abort reason without running it', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) })
    const controller = new AbortController()
    const abortReason = new Error('aborted before the turn')
    const runRan = vi.fn(async () => 'never')
    controller.abort(abortReason)

    await expect(withStagedUpload(record.id, runRan, { signal: controller.signal })).rejects.toBe(abortReason)
    expect(runRan).not.toHaveBeenCalled()

    await expect(withStagedUpload(record.id, async () => 'follower')).resolves.toBe('follower')
  })
})

describe('staged upload store — turn map cleanup', () => {
  it('drains the per-id turn map after uploads are created, appended under a held turn and removed', async () => {
    for (let index = 0; index < 3; index += 1) {
      const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) })
      const holder = await holdStagedUploadTurn(record.id, (staged) =>
        appendStagedUpload(staged, streamOf([bytes(8)]), new AbortController().signal),
      )
      const waiter = withStagedUpload(record.id, async () => 'waiter')
      holder.release()
      await expect(waiter).resolves.toBe('waiter')
      await expect(holder.settled).resolves.toBeUndefined()
      expect(await stagedDataSize(record.id)).toBe(8)

      await removeStagedUpload(record)
      await vi.advanceTimersByTimeAsync(0)
      expect(__stagedUploadTurnCountForTests()).toBe(0)
    }
  })

  it('keeps the queue order when a busy or an aborted waiter leaves while a holder runs', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) })
    const order: string[] = []
    const abortReason = new Error('request aborted')
    const holder = await holdStagedUploadTurn(record.id, async () => {
      order.push('holder')
    })

    const busyWaiter = withStagedUpload(record.id, async () => order.push('busy'), { waitMs: 0 })
    const controller = new AbortController()
    const abortedWaiter = withStagedUpload(record.id, async () => order.push('aborted'), {
      signal: controller.signal,
    })
    const lateWaiter = withStagedUpload(record.id, async () => {
      order.push('late')
      return 'late'
    })

    await expect(busyWaiter).rejects.toBeInstanceOf(StagedUploadBusyError)
    controller.abort(abortReason)
    await expect(abortedWaiter).rejects.toBe(abortReason)
    expect(order).toEqual([])

    holder.release()
    await expect(holder.settled).resolves.toBeUndefined()
    await expect(lateWaiter).resolves.toBe('late')
    expect(order).toEqual(['holder', 'late'])

    await vi.advanceTimersByTimeAsync(0)
    expect(__stagedUploadTurnCountForTests()).toBe(0)
  })
})

describe('staged upload store — restart recovery', () => {
  it('rebuilds records and quota usage from sidecars alone after an in-memory reset', async () => {
    const first = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) })
    for (let index = 0; index < 7; index += 1) {
      await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) })
    }

    __resetStagedUploadsForTests()

    expect(await readStagedUpload(first.id)).toEqual({ ...first, size: 0 })
    await expect(withStagedUpload(first.id, async (record) => record?.id)).resolves.toBe(first.id)
    await expect(
      createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) }),
    ).rejects.toMatchObject({
      reason: 'owner_cap',
    })
  })
})

describe('staged upload store — sweep', () => {
  it('removes each record at its own expiresAt', async () => {
    const incomplete = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) })
    const complete = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) })
    await appendInTurn(complete, streamOf([bytes(64)]), new AbortController().signal)

    vi.setSystemTime(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS + 60_000)
    expect(await sweepStagedUploads()).toBe(1)
    expect(await readStagedUpload(incomplete.id)).toBeNull()
    expect(await readStagedUpload(complete.id)).not.toBeNull()

    vi.setSystemTime(T0.getTime() + UPLOAD_COMPLETE_TTL_MS + 60_000)
    expect(await sweepStagedUploads()).toBe(1)
    expect(await readStagedUpload(complete.id)).toBeNull()
    expect(await stagedFileExists(stagedUploadPath(complete.id))).toBe(false)
  })

  it('skips a busy id and removes it on a later pass after rechecking expiry under the turn', async () => {
    const record = await createStagedUpload({ scope: 'admin', ownerKey: 'owner-1', payload: adminPayload(64) })
    vi.setSystemTime(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS + 60_000)

    const holder = await holdStagedUploadTurn(record.id)

    expect(await sweepStagedUploads()).toBe(0)
    expect(await readStagedUpload(record.id)).not.toBeNull()

    holder.release()
    await holder.settled
    expect(await sweepStagedUploads()).toBe(1)
    expect(await readStagedUpload(record.id)).toBeNull()
  })

  it('removes orphans, sidecarless uploads and temporary files only after the one-hour grace', async () => {
    const orphanId = randomUUID()
    const orphanPath = join(uploadsRoot, orphanId)
    await writeFile(orphanPath, 'orphan-bytes')
    const sidecarlessId = randomUUID()
    const sidecarlessPath = join(uploadsRoot, `${sidecarlessId}.json`)
    await writeFile(
      sidecarlessPath,
      JSON.stringify({
        v: 1,
        id: sidecarlessId,
        scope: 'admin',
        ownerKey: 'owner-1',
        payload: adminPayload(64),
        createdAt: T0.toISOString(),
        expiresAt: new Date(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS).toISOString(),
      }),
    )
    const tmpTarget = join(uploadsRoot, `.${randomUUID()}.json.${randomUUID()}.tmp`)
    await writeFile(tmpTarget, 'partial')

    const later = new Date(T0.getTime() + 60_000)
    expect(await sweepStagedUploads(later)).toBe(0)
    expect(await stagedFileExists(orphanPath)).toBe(true)
    expect(await stagedFileExists(sidecarlessPath)).toBe(true)
    expect(await stagedFileExists(tmpTarget)).toBe(true)

    const stale = new Date(T0.getTime() - UPLOAD_IDLE_EVICTION_MS - 60_000)
    await utimes(orphanPath, stale, stale)
    await utimes(sidecarlessPath, stale, stale)
    await utimes(tmpTarget, stale, stale)

    expect(await sweepStagedUploads(later)).toBe(3)
    expect(await stagedFileExists(orphanPath)).toBe(false)
    expect(await stagedFileExists(sidecarlessPath)).toBe(false)
    expect(await stagedFileExists(tmpTarget)).toBe(false)
  })
})
