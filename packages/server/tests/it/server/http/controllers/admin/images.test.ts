import type { UploadImageMetadata } from '@kobato/api/contracts/admin/images'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { image } from '@kobato/db/sqlite/schema/media'
import { user } from '@kobato/db/sqlite/schema/user'
import { uploadImage as realUploadImage } from '@kobato/server/domains/media/images/upload'
import { createAdminImagesRouter } from '@kobato/server/http/controllers/admin/images.controller'
import { resetStorageBackends, setStorageBackend } from '@kobato/server/infra/storage/registry'
import { resetTaskQueues } from '@kobato/server/infra/task-queue-registry'
import { stagedUploadPath } from '@kobato/server/infra/uploads/staged-uploads'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { drainRuntimeTasks } from '@kobato/server/tests/utils/drain-tasks'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeMemoryBackend } from '@kobato/server/tests/utils/memory-storage'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import {
  armStagedUploadsForTests,
  disarmStagedUploadsForTests,
  stagedFileExists,
  stageUploadForTests,
} from '@kobato/server/tests/utils/staged-uploads'
import { call } from '@orpc/server'
import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const adminImagesRouter = createAdminImagesRouter()
const uploadCalls: Parameters<typeof realUploadImage>[] = []
const observedUploadRouter = createAdminImagesRouter({
  uploadImage: async (...args) => {
    uploadCalls.push(args)
    return realUploadImage(...args)
  },
})

const db = getTestDb()

let uploadsRoot = ''

const memory = makeMemoryBackend({ driver: 's3' })

const TINY_PNG = new Blob(
  [
    await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 9, g: 8, b: 7 } } })
      .png()
      .toBuffer(),
  ],
  {
    type: 'image/png',
  },
)
const TINY_JPEG = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 9, g: 8, b: 7 } } })
  .jpeg()
  .toBuffer()

beforeEach(async () => {
  setStorageBackend('s3', memory.backend)
  vi.clearAllMocks()
  uploadCalls.length = 0
  await clearAllTables(db)
  resetTaskQueues()
  uploadsRoot = await armStagedUploadsForTests()
})

afterEach(async () => {
  resetStorageBackends()
  memory.reset()
  await drainRuntimeTasks()
  resetTaskQueues()
  await disarmStagedUploadsForTests(uploadsRoot)
})

let seq = 0

async function seedAdmin(): Promise<number> {
  const [row] = await db
    .insert(user)
    .values({ name: 'Admin', email: `admin-${++seq}@example.com`, password: 'hashed', role: 'admin' })
    .returning({ id: user.id })
  return row.id
}

async function seedImage(overrides: Partial<typeof image.$inferInsert> = {}) {
  const [row] = await db
    .insert(image)
    .values({
      storagePath: `images/generic/img-${++seq}.jpg`,
      storageDriver: 's3',
      mimeType: 'image/jpeg',
      width: 1280,
      height: 425,
      byteSize: 204800,
      ...overrides,
    })
    .returning()
  return row
}

function adminCtx(userId: number) {
  return makeAuthedCtx({ userId: String(userId), role: 'admin', db })
}

async function stageImageUpload(
  ownerKey: string,
  bytes: Uint8Array,
  fileName: string,
  contentType: string,
  metadata: UploadImageMetadata,
): Promise<string> {
  return stageUploadForTests({
    scope: 'admin',
    ownerKey,
    payload: { kind: 'image', file: { fileName, contentType, byteLength: bytes.length }, metadata },
    bytes,
  })
}

describe('adminImagesRouter.list', () => {
  it('returns seeded images with total and hasMore', async () => {
    const admin = await seedAdmin()
    const seeded = await seedImage({ storagePath: 'images/generic/cat.jpg', uploaderId: admin })

    const res = await call(adminImagesRouter.list, { q: 'cat', kind: 'generic' }, { context: adminCtx(admin) })

    expect(res.images).toHaveLength(1)
    expect(res.images[0]).toMatchObject({
      id: String(seeded.id),
      storagePath: 'images/generic/cat.jpg',
      mimeType: 'image/jpeg',
      uploaderId: String(admin),
      uploaderName: 'Admin',
    })
    expect(res.total).toBe(1)
    expect(res.hasMore).toBe(false)
  })
})

describe('adminImagesRouter.delete', () => {
  it('resolves to undefined, soft-deletes the row, removes the stored object, and records an image_deleted audit row', async () => {
    const admin = await seedAdmin()
    const seeded = await seedImage()
    memory.store.set(seeded.storagePath, { body: Buffer.from('jpg'), contentType: 'image/jpeg' })

    const res = await call(adminImagesRouter.delete, { id: String(seeded.id) }, { context: adminCtx(admin) })

    expect(res).toBeUndefined()

    const [row] = await db.select().from(image).where(eq(image.id, seeded.id))
    expect(row.deletedAt).not.toBeNull()
    expect(memory.deletedKeys).toContain(seeded.storagePath)
    expect(memory.store.has(seeded.storagePath)).toBe(false)

    await drainRuntimeTasks()
    const rows = await db.select().from(auditLog).where(eq(auditLog.action, 'image_deleted'))
    expect(rows).toHaveLength(1)
    expect(rows[0].resourceType).toBe('image')
    expect(rows[0].resourceId).toBe(String(seeded.id))
    expect(rows[0].actorId).toBe(admin)
  })
})

describe('adminImagesRouter.updateNote', () => {
  it('updates the note column and records an image_note_updated audit row', async () => {
    const admin = await seedAdmin()
    const seeded = await seedImage({ note: 'old' })

    const res = await call(
      adminImagesRouter.updateNote,
      { id: String(seeded.id), note: 'Updated note' },
      { context: adminCtx(admin) },
    )

    expect(res.image.note).toBe('Updated note')
    const [row] = await db.select().from(image).where(eq(image.id, seeded.id))
    expect(row.note).toBe('Updated note')

    await drainRuntimeTasks()
    const rows = await db.select().from(auditLog).where(eq(auditLog.action, 'image_note_updated'))
    expect(rows).toHaveLength(1)
    expect(rows[0].resourceType).toBe('image')
    expect(rows[0].resourceId).toBe(String(seeded.id))
    expect(rows[0].actorId).toBe(admin)
  })
})

describe('adminImagesRouter.recalculateThumbhash', () => {
  it('recalculates a real thumbhash from the stored image bytes', async () => {
    const admin = await seedAdmin()
    const seeded = await seedImage({ storagePath: 'images/generic/tiny.jpg' })
    await memory.backend.put({
      key: 'images/generic/tiny.jpg',
      body: TINY_JPEG,
      contentType: 'image/jpeg',
      visibility: 'public',
    })

    const res = await call(
      adminImagesRouter.recalculateThumbhash,
      { id: String(seeded.id) },
      { context: adminCtx(admin) },
    )

    expect(res.image.id).toBe(String(seeded.id))
    expect(res.image.thumbhash).toMatch(/.+/)
    expect(res.image.thumbhash).not.toBe('')
  })
})

describe('adminImagesRouter.upload', () => {
  beforeEach(() => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      assets: {
        ...TEST_BLOG_SETTINGS_BUNDLE.assets!,
        upload: { maxBytes: 1024, jpegQuality: 80 },
      },
    })
  })

  it('validates the claimed file against the configured cap, then uploads for real', async () => {
    const admin = await seedAdmin()
    const ctx = adminCtx(admin)
    const uploadId = await stageImageUpload(
      String(admin),
      new Uint8Array(await TINY_PNG.arrayBuffer()),
      'tiny.png',
      'image/png',
      { kind: 'generic', note: undefined },
    )

    const res = await call(observedUploadRouter.upload, { uploadId }, { context: ctx })

    expect(res.image.mimeType).toBe('image/jpeg')
    expect(res.image.width).toBe(8)
    expect(res.image.byteSize).toBeLessThanOrEqual(1024)
    expect(uploadCalls).toHaveLength(1)
    expect(uploadCalls[0]?.[1]).toMatchObject({
      kind: { kind: 'generic' },
      note: null,
      maxBytes: 1024,
      jpegQuality: 80,
      uploader: { id: admin, name: 'Test User' },
    })
    const [storedRow] = await db.select().from(image)
    expect(storedRow?.uploaderId).toBe(admin)
    expect(memory.store.has(storedRow?.storagePath ?? '')).toBe(true)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(false)
  })

  it('rejects a claimed file over the configured cap and consumes the upload', async () => {
    const admin = await seedAdmin()
    const bytes = new Uint8Array(2048)
    const uploadId = await stageImageUpload(String(admin), bytes, 'big.png', 'image/png', {
      kind: 'generic',
      note: undefined,
    })

    await expect(call(adminImagesRouter.upload, { uploadId }, { context: adminCtx(admin) })).rejects.toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
    })
    expect(await db.select().from(image)).toHaveLength(0)
    expect(memory.store.size).toBe(0)
    expect(await stagedFileExists(stagedUploadPath(uploadId))).toBe(false)
  })

  it('lets an author complete a generic image', async () => {
    const author = await db
      .insert(user)
      .values({ name: 'Author', email: `author-generic-${++seq}@example.com`, password: 'hashed', role: 'author' })
      .returning({ id: user.id })
    const ctx = makeAuthedCtx({ userId: String(author[0].id), role: 'author', db })
    const uploadId = await stageImageUpload(
      String(author[0].id),
      new Uint8Array(await TINY_PNG.arrayBuffer()),
      'tiny.png',
      'image/png',
      { kind: 'generic', note: undefined },
    )

    const res = await call(observedUploadRouter.upload, { uploadId }, { context: ctx })
    expect(res.image.width).toBe(8)
    expect(uploadCalls).toHaveLength(1)
  })

  it('routes the category kind with its slug to the domain upload', async () => {
    const admin = await seedAdmin()
    const uploadId = await stageImageUpload(
      String(admin),
      new Uint8Array(await TINY_PNG.arrayBuffer()),
      'tiny.png',
      'image/png',
      { kind: 'category', slug: 'tech', note: 'cover' },
    )

    await call(adminImagesRouter.upload, { uploadId }, { context: adminCtx(admin) })

    const [storedRow] = await db.select().from(image)
    expect(storedRow?.storagePath).toBe('images/categories/tech.jpg')
    expect(storedRow?.note).toBe('cover')
    expect(memory.store.has('images/categories/tech.jpg')).toBe(true)
  })

  it('rejects category/friend kinds for authors at the claim (site-global state keys are admin-only)', async () => {
    const author = await db
      .insert(user)
      .values({ name: 'Author', email: `author-${++seq}@example.com`, password: 'hashed', role: 'author' })
      .returning({ id: user.id })
    const ctx = makeAuthedCtx({ userId: String(author[0].id), role: 'author', db })
    const bytes = new Uint8Array([1, 2, 3])
    const categoryUpload = await stageImageUpload(String(author[0].id), bytes, 'cat.png', 'image/png', {
      kind: 'category',
      slug: 'tech',
      note: undefined,
    })
    const friendUpload = await stageImageUpload(String(author[0].id), bytes, 'friend.png', 'image/png', {
      kind: 'friend',
      host: 'example.com',
      note: undefined,
    })

    await expect(call(adminImagesRouter.upload, { uploadId: categoryUpload }, { context: ctx })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await expect(call(adminImagesRouter.upload, { uploadId: friendUpload }, { context: ctx })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(await db.select().from(image)).toHaveLength(0)
    expect(memory.store.size).toBe(0)
  })

  it('refuses an author whose role was downgraded after the bytes finished', async () => {
    const admin = await seedAdmin()
    const uploadId = await stageImageUpload(
      String(admin),
      new Uint8Array(await TINY_PNG.arrayBuffer()),
      'tiny.png',
      'image/png',
      { kind: 'category', slug: 'tech', note: undefined },
    )

    await expect(
      call(
        adminImagesRouter.upload,
        { uploadId },
        { context: makeAuthedCtx({ userId: String(admin), role: 'author', db }) },
      ),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      data: { descriptor: { messageKey: 'error.api.insufficientPermissions' } },
    })
    expect(await db.select().from(image)).toHaveLength(0)
    expect(memory.store.size).toBe(0)
  })
})
