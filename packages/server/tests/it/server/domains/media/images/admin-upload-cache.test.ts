import { adminImagesListInput } from '@kobato/api/contracts/admin/images'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { image } from '@kobato/db/sqlite/schema/media'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { adminActor } from '@kobato/server/tests/utils/session'
import { getTestRuntime } from '@kobato/server/tests/utils/test-runtime'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

const ADMIN_ACTOR = adminActor()

const { setBlogSettingsBundleForTests } = await import('@kobato/server/tests/utils/blog-settings')
const { TEST_BLOG_SETTINGS_BUNDLE } = await import('@kobato/api/tests/utils/blog-settings')

const cache = await import('@kobato/server/domains/media/query')
const adminRead = await import('@kobato/server/domains/media/images/admin-read')
const adminMutate = await import('@kobato/server/domains/media/images/admin-mutate')
const upload = await import('@kobato/server/domains/media/images/upload')
const resolve = await import('@kobato/server/domains/media/query')
const enhance = await import('@kobato/server/domains/media/query')

const db = getTestDb()

beforeEach(async () => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  await clearAllTables(db)
})

async function seedImage(overrides: Partial<typeof image.$inferInsert> = {}) {
  const rows = await db
    .insert(image)
    .values({
      storagePath: overrides.storagePath ?? `images/generic/img-${Math.random().toString(36).slice(2)}.jpg`,
      mimeType: 'image/jpeg',
      width: 1280,
      height: 425,
      byteSize: 0,
      ...overrides,
    })
    .returning()
  return rows[0]
}

describe('images/services/resolve — readManyMeta', () => {
  it('returns empty map for empty input', async () => {
    expect(await cache.readManyMeta(db, [])).toEqual(new Map())
  })

  it('returns a map keyed by storage path', async () => {
    await seedImage({ storagePath: 'images/a.jpg' })
    await seedImage({ storagePath: 'images/b.jpg' })

    const map = await cache.readManyMeta(db, ['images/a.jpg', 'images/b.jpg', 'images/none.jpg'])
    expect(map.size).toBe(3)
    expect(map.get('images/a.jpg')!.found).toBe(true)
    expect(map.get('images/b.jpg')!.found).toBe(true)
    expect(map.get('images/none.jpg')!.found).toBe(false)
  })

  it('reflects a row delete immediately (no cache tier to invalidate)', async () => {
    await seedImage({ storagePath: 'images/to-clear.jpg' })
    const awaited1 = await cache.readManyMeta(db, ['images/to-clear.jpg'])
    expect(awaited1.get('images/to-clear.jpg')?.found).toBe(true)

    await db.delete(image).where(eq(image.storagePath, 'images/to-clear.jpg'))
    const awaited2 = await cache.readManyMeta(db, ['images/to-clear.jpg'])
    const meta = awaited2.get('images/to-clear.jpg')
    expect(meta?.found).toBe(false)
  })
})

describe('images/services/resolve — resolveSrcToStoragePath', () => {
  it('returns null for unrelated http url', () => {
    expect(cache.resolveSrcToStoragePath('https://example.com/foo.jpg', null)).toBeNull()
  })

  it('extracts path when src matches publicBaseUrl', () => {
    expect(
      cache.resolveSrcToStoragePath('https://assets.example.com/images/foo.jpg', 'https://assets.example.com'),
    ).toBe('images/foo.jpg')
  })

  it('handles /images/ prefix', () => {
    expect(cache.resolveSrcToStoragePath('/images/foo.jpg', null)).toBe('images/foo.jpg')
  })

  it('handles images/ prefix', () => {
    expect(cache.resolveSrcToStoragePath('images/foo.jpg', null)).toBe('images/foo.jpg')
  })

  it('strips bang transforms', () => {
    expect(cache.resolveSrcToStoragePath('images/foo.jpg!thumbnail', null)).toBe('images/foo.jpg')
  })

  it('handles bare base url', () => {
    expect(cache.resolveSrcToStoragePath('https://assets.example.com', 'https://assets.example.com')).toBe('')
  })

  it('strips the ?v= cache-buster on site-owned /storage/ srcs', () => {
    expect(cache.resolveSrcToStoragePath('/storage/images/foo.jpg?v=123', null)).toBe('images/foo.jpg')
    expect(cache.resolveSrcToStoragePath('https://moved.example/storage/images/foo.jpg?v=123', null)).toBe(
      'images/foo.jpg',
    )
  })

  it('does not resolve embedded-font URLs to image keys', () => {
    expect(cache.resolveSrcToStoragePath(`/fonts/embedded/${'a'.repeat(64)}/result.css`, null)).toBeNull()
  })
})

describe('images/services/admin-read — listImagesForAdmin', () => {
  it('returns empty when no images', async () => {
    const r = await adminRead.listImagesForAdmin(db, {})
    expect(r.images).toHaveLength(0)
    expect(r.total).toBe(0)
  })

  it('lists images and total', async () => {
    await seedImage({ storagePath: 'images/a.jpg' })
    await seedImage({ storagePath: 'images/b.jpg' })
    const r = await adminRead.listImagesForAdmin(db, { limit: 1 })
    expect(r.images).toHaveLength(1)
    expect(r.total).toBe(2)
    expect(r.hasMore).toBe(true)
  })

  it('filters by kind=category', async () => {
    await seedImage({ storagePath: 'images/categories/a.jpg' })
    await seedImage({ storagePath: 'images/generic/b.jpg' })
    const r = await adminRead.listImagesForAdmin(db, { kind: 'category' })
    expect(r.images).toHaveLength(1)
  })

  it('filters by kind=friend', async () => {
    await seedImage({ storagePath: 'images/links/a.jpg' })
    await seedImage({ storagePath: 'images/generic/b.jpg' })
    const r = await adminRead.listImagesForAdmin(db, { kind: 'friend' })
    expect(r.images).toHaveLength(1)
  })

  it('rejects non-positive limit at the contract boundary and allows up to 200 per page', async () => {
    await seedImage()
    expect(adminImagesListInput.safeParse({ offset: -1, limit: 0 }).success).toBe(false)
    expect(adminImagesListInput.safeParse({ limit: 1.5 }).success).toBe(false)
    expect(adminImagesListInput.safeParse({ limit: 201 }).success).toBe(false)
    expect(adminImagesListInput.safeParse({ limit: 150 }).success).toBe(true)
    const r = await adminRead.listImagesForAdmin(db, adminImagesListInput.parse({}))
    expect(r.images.length).toBeGreaterThan(0)
  })
})

describe('images/services/admin-read — toAdminImageDto', () => {
  it('stringifies ids and includes publicUrl', async () => {
    const img = await seedImage({ storagePath: 'images/dto.jpg' })
    const dto = adminRead.toAdminImageDto(img, 'Uploader')
    expect(dto.id).toBe(String(img.id))
    expect(dto.uploaderName).toBe('Uploader')
    expect(dto.publicUrl).toContain('images/dto.jpg')
  })
})

describe('images/services/admin-mutate — updateImageNote', () => {
  it('throws NOT_FOUND for unknown id', async () => {
    await expect(adminMutate.updateImageNote(db, 9999, 'x', ADMIN_ACTOR)).rejects.toMatchObject({
      descriptor: { messageKey: 'images.error.notFound' },
    })
  })

  it('updates the note and returns the dto', async () => {
    const img = await seedImage({ storagePath: 'images/note.jpg', note: 'old' })
    const dto = await adminMutate.updateImageNote(db, img.id, 'new note', ADMIN_ACTOR)
    expect(dto.note).toBe('new note')
  })

  it('clears the note when null is provided', async () => {
    const img = await seedImage({ storagePath: 'images/note.jpg', note: 'old' })
    const dto = await adminMutate.updateImageNote(db, img.id, null, ADMIN_ACTOR)
    expect(dto.note).toBeNull()
  })
})

describe('images/services/admin-mutate — deleteImage', () => {
  it('throws NOT_FOUND for unknown id', async () => {
    await expect(adminMutate.deleteImage(db, 9999, ADMIN_ACTOR, getTestRuntime())).rejects.toMatchObject({
      descriptor: { messageKey: 'images.error.notFound' },
    })
  })

  it('soft-deletes the image', async () => {
    const img = await seedImage({ storagePath: 'images/delete.jpg', storageDriver: 'local' })
    await adminMutate.deleteImage(db, img.id, ADMIN_ACTOR, getTestRuntime())
    const rows = await db.select().from(image).where(eq(image.id, img.id))
    expect(rows[0].deletedAt).not.toBeNull()
  })
})

describe('images/services/upload — uploadImage', () => {
  it('throws BAD_REQUEST when the buffer is too large', async () => {
    const buf = Buffer.alloc(10)
    await expect(
      upload.uploadImage(
        db,
        {
          kind: { kind: 'generic' },
          buffer: buf,
          maxBytes: 1,
          jpegQuality: 80,
          locale: 'zh-CN',
          uploader: null,
        },
        undefined,
        getTestRuntime(),
      ),
    ).rejects.toMatchObject({ descriptor: { messageKey: 'images.error.tooLarge' } })
  })

  it('throws BAD_REQUEST when mime type is unsupported', async () => {
    const buf = Buffer.alloc(20)
    await expect(
      upload.uploadImage(
        db,
        {
          kind: { kind: 'generic' },
          buffer: buf,
          maxBytes: 1000,
          jpegQuality: 80,
          locale: 'zh-CN',
          uploader: null,
        },
        undefined,
        getTestRuntime(),
      ),
    ).rejects.toMatchObject({ descriptor: { messageKey: 'images.error.unsupportedFormat' } })
  })
})

describe('images/services/resolve — resolveImageRef', () => {
  it('returns null for empty src', async () => {
    expect(await resolve.resolveImageRef(db, '')).toBeNull()
  })

  it('returns null for unrelated src', async () => {
    expect(await resolve.resolveImageRef(db, 'https://example.com/x.png')).toBeNull()
  })

  it('returns null for unknown storage path', async () => {
    expect(await resolve.resolveImageRef(db, 'https://assets.example.com/images/none.jpg')).toBeNull()
  })

  it('returns the lookup for a known src', async () => {
    await seedImage({ storagePath: 'images/known.jpg', width: 100, height: 50, thumbhash: 'th' })
    const r = await resolve.resolveImageRef(db, 'https://assets.example.com/images/known.jpg')
    expect(r).not.toBeNull()
    expect(r!.width).toBe(100)
    expect(r!.thumbhash).toBe('th')
  })
})

describe('images/services/resolve — resolveImageRefs', () => {
  it('returns empty map for empty input', async () => {
    expect(await resolve.resolveImageRefs(db, [])).toEqual(new Map())
  })

  it('resolves a batch of urls', async () => {
    await seedImage({ storagePath: 'images/a.jpg', thumbhash: 'ta' })
    await seedImage({ storagePath: 'images/b.jpg', thumbhash: 'tb' })
    const map = await resolve.resolveImageRefs(db, [
      'https://assets.example.com/images/a.jpg',
      'https://assets.example.com/images/b.jpg',
      'https://assets.example.com/images/missing.jpg',
    ])
    expect(map.size).toBe(2)
  })

  it('resolves every distinct URL even when two share one storage path', async () => {
    await seedImage({ storagePath: 'images/a.jpg', thumbhash: 'ta' })
    const map = await resolve.resolveImageRefs(db, ['https://assets.example.com/images/a.jpg', 'images/a.jpg'])
    expect(map.size).toBe(2)
    expect(map.get('images/a.jpg')?.thumbhash).toBe('ta')
  })
})

describe('images/services/enhance — resolveImageMetaBySources', () => {
  it('projects resolved refs to the sparse Lexical-block meta (dims + thumbhash, no publicUrl)', async () => {
    await seedImage({ storagePath: 'images/a.jpg', width: 10, height: 20, thumbhash: 'th' })
    const m = await enhance.resolveImageMetaBySources(db, ['https://assets.example.com/images/a.jpg'])
    expect(m.get('https://assets.example.com/images/a.jpg')).toEqual({ width: 10, height: 20, thumbhash: 'th' })
  })
})

describe('images/services/enhance — hydrateImageRefs', () => {
  it('calls apply with null when url is empty', async () => {
    const items = [{ cover: '' }]
    const applied: (typeof items)[number][] = []
    await enhance.hydrateImageRefs(
      db,
      items,
      (i) => i.cover,
      (i, lookup) => {
        applied.push(i)
        expect(lookup).toBeNull()
      },
    )
    expect(applied).toHaveLength(1)
  })

  it('calls apply with lookup when resolvable', async () => {
    await seedImage({ storagePath: 'images/h.jpg', width: 1, height: 1 })
    const items = [{ cover: 'https://assets.example.com/images/h.jpg' }]
    await enhance.hydrateImageRefs(
      db,
      items,
      (i) => i.cover,
      (i, lookup) => {
        expect(lookup).not.toBeNull()
        expect(lookup!.width).toBe(1)
      },
    )
  })
})

describe('images/services/upload — UploadKind toKeySpec', () => {
  it('rejects an unknown kind', async () => {
    const buf = Buffer.alloc(20)
    await expect(
      upload.uploadImage(
        db,
        {
          kind: testFixture<never>({ kind: 'unknown' }),
          buffer: buf,
          maxBytes: 1000,
          jpegQuality: 80,
          locale: 'zh-CN',
          uploader: null,
        },
        undefined,
        getTestRuntime(),
      ),
    ).rejects.toThrow()
  })
})
