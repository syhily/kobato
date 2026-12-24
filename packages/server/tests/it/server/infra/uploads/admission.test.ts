import type { StagedUploadSidecar, UploadScope } from '@kobato/server/infra/uploads/staged-uploads'

import {
  UPLOAD_INCOMPLETE_TTL_MS,
  UPLOAD_MAX_PENDING_PER_OWNER,
  UPLOAD_STAGING_MAX_BYTES,
  UPLOAD_STAGING_MAX_COUNT,
} from '@kobato/api/contracts/primitives'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { claimStagedUpload } from '@kobato/server/http/staged-upload-claim'
import {
  StagedUploadAdmissionError,
  __stagedUploadEvictMostIdleForTests,
  appendStagedUpload,
  createStagedUpload,
  readStagedUpload,
  removeStagedUpload,
  stagedUploadPath,
  sweepStagedUploads,
  withStagedUpload,
} from '@kobato/server/infra/uploads/staged-uploads'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import {
  HOUR,
  MIB,
  STAGED_UPLOADS_T0 as T0,
  adminUploadPayload,
  armStagedUploadsForTests,
  bytes,
  disarmStagedUploadsForTests,
  holdStagedUploadTurn,
  setupUploadPayload,
  stagedDataSize,
  stagedFileExists,
  stageUploadForTests,
  streamOf,
} from '@kobato/server/tests/utils/staged-uploads'
import { randomUUID } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const GIB = 1024 * MIB

let uploadsRoot: string

beforeEach(async () => {
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  await disarmStagedUploadsForTests(uploadsRoot)
})

async function create(scope: UploadScope, ownerKey: string, byteLength: number): Promise<string> {
  const payload = scope === 'admin' ? adminUploadPayload(byteLength) : setupUploadPayload(byteLength)
  const record = await createStagedUpload({ scope, ownerKey, payload })
  return record.id
}

async function createForOwner(scope: UploadScope, ownerKey: string): Promise<string> {
  return create(scope, ownerKey, 1024)
}

async function sidecarIds(): Promise<string[]> {
  const entries = await readdir(uploadsRoot)
  return entries.filter((entry) => entry.endsWith('.json')).map((entry) => entry.slice(0, -'.json'.length))
}

async function scanSidecars(): Promise<StagedUploadSidecar[]> {
  const candidates: StagedUploadSidecar[] = []
  for (const id of await sidecarIds()) {
    const raw: unknown = JSON.parse(await readFile(join(uploadsRoot, `${id}.json`), 'utf8'))
    candidates.push(unsafeCast<StagedUploadSidecar>(raw))
  }
  return candidates
}

async function seedSidecar(scope: UploadScope, ownerKey: string, byteLength: number, idleMs: number): Promise<string> {
  const id = randomUUID()
  const activityAt = T0.getTime() - idleMs
  const sidecar = {
    v: 1,
    id,
    scope,
    ownerKey,
    payload: adminUploadPayload(byteLength),
    createdAt: new Date(activityAt).toISOString(),
    expiresAt: new Date(activityAt + UPLOAD_INCOMPLETE_TTL_MS).toISOString(),
  }
  await writeFile(join(uploadsRoot, `${id}.json`), JSON.stringify(sidecar))
  return id
}

async function rejectionOf(scope: UploadScope, ownerKey: string): Promise<StagedUploadAdmissionError> {
  try {
    await create(scope, ownerKey, 1024)
  } catch (error) {
    if (!(error instanceof StagedUploadAdmissionError)) {
      throw new TypeError('expected a StagedUploadAdmissionError', { cause: error })
    }
    return error
  }
  throw new Error('expected the create to be rejected')
}

describe('staged upload admission — per-owner cap', () => {
  it('lets 20 concurrent creates fill exactly 8 slots and rejects the rest with owner_cap', async () => {
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => createForOwner('admin', 'owner-1')))

    const fulfilled = results.filter((result) => result.status === 'fulfilled')
    const failures: StagedUploadAdmissionError[] = []
    for (const result of results) {
      if (result.status !== 'rejected') {
        continue
      }
      const reason: unknown = result.reason
      if (!(reason instanceof StagedUploadAdmissionError)) {
        throw new TypeError('expected a StagedUploadAdmissionError', { cause: reason })
      }
      failures.push(reason)
    }
    expect(fulfilled).toHaveLength(UPLOAD_MAX_PENDING_PER_OWNER)
    expect(failures).toHaveLength(20 - UPLOAD_MAX_PENDING_PER_OWNER)
    expect(failures.every((failure) => failure.reason === 'owner_cap')).toBe(true)
    expect(await sidecarIds()).toHaveLength(UPLOAD_MAX_PENDING_PER_OWNER)
  })

  it('counts zero-byte uploads against the cap', async () => {
    for (let index = 0; index < UPLOAD_MAX_PENDING_PER_OWNER; index += 1) {
      await create('admin', 'owner-1', 0)
    }

    const rejection = await rejectionOf('admin', 'owner-1')
    expect(rejection.reason).toBe('owner_cap')
  })

  it('keeps the same raw ownerKey in two scopes as separate quota buckets', async () => {
    for (let index = 0; index < UPLOAD_MAX_PENDING_PER_OWNER; index += 1) {
      await create('admin', 'shared-owner', 1024)
    }
    const adminRejection = await rejectionOf('admin', 'shared-owner')
    expect(adminRejection.reason).toBe('owner_cap')

    for (let index = 0; index < UPLOAD_MAX_PENDING_PER_OWNER - 1; index += 1) {
      await create('account-setup', 'shared-owner', 1024)
    }
    const last = await create('account-setup', 'shared-owner', 1024)
    expect(await readStagedUpload(last)).not.toBeNull()
    const setupRejection = await rejectionOf('account-setup', 'shared-owner')
    expect(setupRejection.reason).toBe('owner_cap')
    expect(await sidecarIds()).toHaveLength(2 * UPLOAD_MAX_PENDING_PER_OWNER)
  })

  it('releases a reservation through removeStagedUpload', async () => {
    const ids: string[] = []
    for (let index = 0; index < UPLOAD_MAX_PENDING_PER_OWNER; index += 1) {
      ids.push(await createForOwner('admin', 'owner-1'))
    }
    const before = await rejectionOf('admin', 'owner-1')
    expect(before.reason).toBe('owner_cap')

    const record = await readStagedUpload(ids[0]!)
    await removeStagedUpload(record!)

    const replacement = await createForOwner('admin', 'owner-1')
    expect(await readStagedUpload(replacement)).not.toBeNull()
    const after = await rejectionOf('admin', 'owner-1')
    expect(after.reason).toBe('owner_cap')
  })

  it('releases a reservation through the sweep', async () => {
    for (let index = 0; index < UPLOAD_MAX_PENDING_PER_OWNER; index += 1) {
      vi.setSystemTime(T0.getTime() + index * HOUR)
      await createForOwner('admin', 'owner-1')
    }
    vi.setSystemTime(T0.getTime() + UPLOAD_INCOMPLETE_TTL_MS + 30 * 60_000)

    expect(await sweepStagedUploads()).toBe(1)

    const replacement = await createForOwner('admin', 'owner-1')
    expect(await readStagedUpload(replacement)).not.toBeNull()
    expect(await sidecarIds()).toHaveLength(UPLOAD_MAX_PENDING_PER_OWNER)
  })

  it('releases a reservation through a successful claim', async () => {
    for (let index = 0; index < UPLOAD_MAX_PENDING_PER_OWNER - 1; index += 1) {
      await createForOwner('admin', 'owner-1')
    }
    const claimable = await stageUploadForTests({
      scope: 'admin',
      ownerKey: 'owner-1',
      payload: adminUploadPayload(8),
      bytes: bytes(8),
    })
    const before = await rejectionOf('admin', 'owner-1')
    expect(before.reason).toBe('owner_cap')

    await claimStagedUpload(
      makeAuthedCtx({ userId: '1', role: 'admin' }),
      { id: claimable, scope: 'admin', kind: 'backup', ownerKey: 'owner-1' },
      async () => undefined,
    )

    const replacement = await createForOwner('admin', 'owner-1')
    expect(await readStagedUpload(replacement)).not.toBeNull()
    const after = await rejectionOf('admin', 'owner-1')
    expect(after.reason).toBe('owner_cap')
  })
})

describe('staged upload admission — global quotas', () => {
  it('counts committed records at their declared length and orphan data files at their actual size', async () => {
    const seeded = await seedSidecar('admin', 'seed-owner', UPLOAD_STAGING_MAX_BYTES - MIB, 0)
    await writeFile(join(uploadsRoot, seeded), bytes(MIB))

    const first = await create('admin', 'fresh-owner', MIB)
    expect(await readStagedUpload(first)).not.toBeNull()
    expect(await readStagedUpload(seeded)).not.toBeNull()

    const rejection = await rejectionOf('admin', 'another-owner')
    expect(rejection.reason).toBe('staging_full')
    expect(await readStagedUpload(seeded)).not.toBeNull()
  })

  it('holds the 4 GiB reserved-byte quota across owners and scopes and evicts the most-idle first', async () => {
    const older = await seedSidecar('admin', 'admin-owner', 2 * GIB, 3 * HOUR)
    const newer = await seedSidecar('account-setup', 'setup-owner', 2 * GIB, 1 * HOUR)

    const created = await create('admin', 'fresh-owner', GIB)

    expect(await readStagedUpload(created)).not.toBeNull()
    expect(await readStagedUpload(older)).toBeNull()
    expect(await readStagedUpload(newer)).not.toBeNull()
    expect(await sidecarIds()).toHaveLength(2)
  })

  it('rejects with staging_full when the byte quota is exhausted and nothing is idle enough to evict', async () => {
    await seedSidecar('admin', 'admin-owner', 2 * GIB, 30 * 60_000)
    await seedSidecar('account-setup', 'setup-owner', 2 * GIB, 30 * 60_000)

    const rejection = await rejectionOf('admin', 'fresh-owner')
    expect(rejection.reason).toBe('staging_full')
    expect(await sidecarIds()).toHaveLength(2)
  })

  it('holds the 1024 upload count quota across owners and evicts before rejecting', async () => {
    const seeded = new Set<string>()
    for (let index = 0; index < UPLOAD_STAGING_MAX_COUNT; index += 1) {
      seeded.add(await seedSidecar(index % 2 === 0 ? 'admin' : 'account-setup', `owner-${index}`, 1024, 2 * HOUR))
    }

    const created = await create('admin', 'fresh-owner', 1024)

    expect(await readStagedUpload(created)).not.toBeNull()
    const survivors = await sidecarIds()
    expect(survivors).toHaveLength(UPLOAD_STAGING_MAX_COUNT)
    expect(survivors.filter((id) => seeded.has(id))).toHaveLength(UPLOAD_STAGING_MAX_COUNT - 1)
    expect(survivors).toContain(created)
  })

  it('rejects with staging_full when the count quota is exhausted and nothing is idle enough to evict', async () => {
    for (let index = 0; index < UPLOAD_STAGING_MAX_COUNT; index += 1) {
      await seedSidecar(index % 2 === 0 ? 'admin' : 'account-setup', `owner-${index}`, 1024, 30 * 60_000)
    }

    const rejection = await rejectionOf('admin', 'fresh-owner')
    expect(rejection.reason).toBe('staging_full')
    expect(await sidecarIds()).toHaveLength(UPLOAD_STAGING_MAX_COUNT)
  })
})

describe('staged upload admission — idle eviction', () => {
  it('answers owner_cap when every own upload was active within the hour', async () => {
    for (let index = 0; index < UPLOAD_MAX_PENDING_PER_OWNER; index += 1) {
      vi.setSystemTime(T0.getTime() + index * 5 * 60_000)
      await createForOwner('admin', 'owner-1')
    }

    const rejection = await rejectionOf('admin', 'owner-1')
    expect(rejection.reason).toBe('owner_cap')
    expect(await sidecarIds()).toHaveLength(UPLOAD_MAX_PENDING_PER_OWNER)
  })

  it('evicts the most-idle own upload once it has been idle for an hour', async () => {
    const ids: string[] = []
    for (let index = 0; index < UPLOAD_MAX_PENDING_PER_OWNER; index += 1) {
      vi.setSystemTime(T0.getTime() + index * 5 * 60_000)
      ids.push(await createForOwner('admin', 'owner-1'))
    }
    vi.setSystemTime(T0.getTime() + 65 * 60_000)

    const replacement = await createForOwner('admin', 'owner-1')

    expect(await readStagedUpload(ids[0]!)).toBeNull()
    expect(await readStagedUpload(ids[1]!)).not.toBeNull()
    expect(await readStagedUpload(replacement)).not.toBeNull()
    expect(await sidecarIds()).toHaveLength(UPLOAD_MAX_PENDING_PER_OWNER)
  })

  it('does not evict a zero-byte upload as an incomplete one', async () => {
    const ids: string[] = []
    for (let index = 0; index < UPLOAD_MAX_PENDING_PER_OWNER - 1; index += 1) {
      vi.setSystemTime(T0.getTime() + index * 10 * 60_000)
      ids.push(await createForOwner('admin', 'owner-1'))
    }
    vi.setSystemTime(T0.getTime() + 2 * HOUR)
    const zeroByte = await create('admin', 'owner-1', 0)

    const replacement = await createForOwner('admin', 'owner-1')

    expect(await readStagedUpload(zeroByte)).not.toBeNull()
    expect(await readStagedUpload(ids[0]!)).toBeNull()
    expect(await readStagedUpload(replacement)).not.toBeNull()
    expect(await sidecarIds()).toHaveLength(UPLOAD_MAX_PENDING_PER_OWNER)
  })

  it('skips a candidate holding its turn and evicts the next most-idle one', async () => {
    const ids: string[] = []
    for (let index = 0; index < UPLOAD_MAX_PENDING_PER_OWNER; index += 1) {
      vi.setSystemTime(T0.getTime() + index * 5 * 60_000)
      ids.push(await createForOwner('admin', 'owner-1'))
    }
    vi.setSystemTime(T0.getTime() + 65 * 60_000)

    const holder = await holdStagedUploadTurn(ids[0]!)

    const replacement = await createForOwner('admin', 'owner-1')

    expect(await readStagedUpload(ids[0]!)).not.toBeNull()
    expect(await readStagedUpload(ids[1]!)).toBeNull()
    expect(await readStagedUpload(replacement)).not.toBeNull()
    expect(await sidecarIds()).toHaveLength(UPLOAD_MAX_PENDING_PER_OWNER)

    holder.release()
    await expect(holder.settled).resolves.toBeUndefined()
  })

  it('answers owner_cap and keeps the re-activated record under the eviction race', async () => {
    const candidate = await createForOwner('admin', 'owner-1')
    vi.setSystemTime(T0.getTime() + 90 * 60_000)
    for (let index = 0; index < UPLOAD_MAX_PENDING_PER_OWNER - 1; index += 1) {
      await createForOwner('admin', 'owner-1')
    }
    vi.setSystemTime(T0.getTime() + 100 * 60_000)

    const holder = await holdStagedUploadTurn(candidate, (staged) =>
      appendStagedUpload(staged, streamOf([bytes(8)]), new AbortController().signal),
    )
    const replacement = createForOwner('admin', 'owner-1')
    holder.release()
    let rejection: StagedUploadAdmissionError | null = null
    try {
      await replacement
    } catch (error) {
      if (!(error instanceof StagedUploadAdmissionError)) {
        throw new TypeError('expected a StagedUploadAdmissionError', { cause: error })
      }
      rejection = error
    }
    if (rejection === null) {
      throw new Error('expected the create to be rejected')
    }
    expect(rejection.reason).toBe('owner_cap')

    await expect(holder.settled).resolves.toBeUndefined()
    const after = await readStagedUpload(candidate)
    expect(after).not.toBeNull()
    expect(after?.size).toBe(8)
    expect(after?.expiresAt).toBe(new Date(T0.getTime() + 100 * 60_000 + UPLOAD_INCOMPLETE_TTL_MS).toISOString())
    expect(await sidecarIds()).toHaveLength(UPLOAD_MAX_PENDING_PER_OWNER)
  })

  it('does not evict a candidate that an append re-activated after the scan captured its sidecar', async () => {
    const candidate = await createForOwner('admin', 'owner-1')
    vi.setSystemTime(T0.getTime() + 90 * 60_000)
    const stale = await scanSidecars()

    await withStagedUpload(candidate, (staged) =>
      appendStagedUpload(staged!, streamOf([bytes(8)]), new AbortController().signal),
    )

    const evicted = await __stagedUploadEvictMostIdleForTests(stale, { scope: 'admin', ownerKey: 'owner-1' })

    expect(evicted).toBeNull()
    const after = await readStagedUpload(candidate)
    expect(after).not.toBeNull()
    expect(after?.size).toBe(8)
    expect(await stagedDataSize(candidate)).toBe(8)
    expect(after?.expiresAt).toBe(new Date(T0.getTime() + 90 * 60_000 + UPLOAD_INCOMPLETE_TTL_MS).toISOString())
    expect(await sidecarIds()).toHaveLength(1)
  })

  it('evicts a candidate that is still idle against the captured scan-time sidecars', async () => {
    const candidate = await createForOwner('admin', 'owner-1')
    vi.setSystemTime(T0.getTime() + 90 * 60_000)
    const stale = await scanSidecars()

    const evicted = await __stagedUploadEvictMostIdleForTests(stale, { scope: 'admin', ownerKey: 'owner-1' })

    expect(evicted?.id).toBe(candidate)
    expect(await readStagedUpload(candidate)).toBeNull()
    expect(await stagedFileExists(stagedUploadPath(candidate))).toBe(false)
    expect(await sidecarIds()).toHaveLength(0)
  })
})
