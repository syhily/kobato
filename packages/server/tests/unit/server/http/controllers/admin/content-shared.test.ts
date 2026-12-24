import type { AdminRevisionDto } from '@kobato/api/contracts/admin/revision'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { UpsertMetaInputBase } from '../../../../../../src/domains/content/entities/descriptor'
import type { EntityMutations } from '../../../../../../src/domains/content/entities/mutate'
import type { ContentEntityVerbs } from '../../../../../../src/http/controllers/admin/content-shared'
import type { HandlerContext } from '../../../../../../src/http/request-context'

import { pageMutations } from '../../../../../../src/domains/pages/descriptor'
import { postMutations } from '../../../../../../src/domains/posts/descriptor'
import { makeContentEntityVerbs } from '../../../../../../src/http/controllers/admin/content-shared'
import { createServerTranslator } from '../../../../../../src/infra/i18n'
import { makeAuthedCtx } from '../../../../../utils/mock-ctx'

const recordAuditEventFromContext = vi.hoisted(() => vi.fn())

vi.mock('../../../../../../src/domains/audit/services/record', () => ({ recordAuditEventFromContext }))

interface FakeEntity {
  id: string
  title: string
}

interface FakeWireInput {
  id?: string
  title: string
}

const entity: FakeEntity = { id: '7', title: 'Seeded' }

function fakeMutations(
  overrides: Partial<EntityMutations<UpsertMetaInputBase, FakeEntity>> = {},
): EntityMutations<UpsertMetaInputBase, FakeEntity> {
  return {
    entityType: 'post',
    create: async () => entity,
    update: async () => entity,
    remove: async () => ({ deleted: true }),
    restore: async () => ({ restored: true }),
    unpublish: async () => ({ unpublished: true, dto: entity }),
    ...overrides,
  }
}

function fakeDomainInput(input: FakeWireInput): UpsertMetaInputBase {
  return { title: input.title, summary: '', cover: '', og: null }
}

function makeVerbs(
  overrides: Partial<{
    mutations: EntityMutations<UpsertMetaInputBase, FakeEntity>
    passViewer: boolean
    listRevisionsForAdmin: () => Promise<AdminRevisionDto[]>
  }> = {},
): ContentEntityVerbs<FakeWireInput, FakeEntity, 'post'> {
  return makeContentEntityVerbs({
    mutations: overrides.mutations ?? fakeMutations(),
    listRevisionsForAdmin: overrides.listRevisionsForAdmin ?? (async () => []),
    passViewer: overrides.passViewer ?? true,
    project: (published) => ({ post: published }),
    metaFromWire: fakeDomainInput,
  })
}

type VerbOptions = Parameters<ContentEntityVerbs<FakeWireInput, FakeEntity, 'post'>['delete']>[0]
type UpsertVerbOptions = Parameters<ContentEntityVerbs<FakeWireInput, FakeEntity, 'post'>['upsertMeta']>[0]

function verbOptions(context: HandlerContext, input: { id: string }): VerbOptions {
  return unsafeCast<VerbOptions>({ context, input })
}

function upsertVerbOptions(context: HandlerContext, input: FakeWireInput): UpsertVerbOptions {
  return unsafeCast<UpsertVerbOptions>({ context, input })
}

function slugConflictWarning(): ErrorMessageDescriptor {
  return {
    messageKey: 'content.warning.slugTakenOnRestore',
    params: { slug: 'about', occupant: 'post', target: 'page' },
    fallbackMessage: 'slug taken',
  }
}

beforeEach(() => {
  recordAuditEventFromContext.mockClear()
})

describe('makeContentEntityVerbs.delete', () => {
  it('forwards the parsed id and the viewer, then audits the deleted action', async () => {
    const remove = vi.fn(async () => ({ deleted: true }))
    const verbs = makeVerbs({ mutations: fakeMutations({ remove }) })
    const context = makeAuthedCtx({ userId: '3' })

    await expect(verbs.delete(verbOptions(context, { id: '9' }), { id: '9' })).resolves.toBeUndefined()

    expect(remove).toHaveBeenCalledExactlyOnceWith(context.db, 9, context.viewer)
    expect(recordAuditEventFromContext).toHaveBeenCalledExactlyOnceWith(context, {
      action: 'post_deleted',
      resourceType: 'post',
      resourceId: '9',
    })
  })

  it('answers NOT_FOUND with the entity descriptor and records no audit when the remove misses', async () => {
    const verbs = makeVerbs({ mutations: fakeMutations({ remove: async () => ({ deleted: false }) }) })
    const context = makeAuthedCtx({ localization: { locale: 'en-US', timeZone: 'UTC' } })

    await expect(verbs.delete(verbOptions(context, { id: '9' }), { id: '9' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      data: { descriptor: { messageKey: 'content.error.entityNotFound', params: { entity: 'post' } } },
    })
    expect(recordAuditEventFromContext).not.toHaveBeenCalled()
  })

  it('names the configured entity in the not-found descriptor', async () => {
    const verbs = makeVerbs({
      mutations: fakeMutations({ entityType: 'page', remove: async () => ({ deleted: false }) }),
    })
    const context = makeAuthedCtx({ localization: { locale: 'en-US', timeZone: 'UTC' } })

    await expect(verbs.delete(verbOptions(context, { id: '9' }), { id: '9' })).rejects.toMatchObject({
      data: { descriptor: { params: { entity: 'page' } } },
    })
  })

  it('derives the audit action and resource type from the mutations entity type', async () => {
    const remove = vi.fn(async () => ({ deleted: true }))
    const verbs = makeVerbs({ mutations: fakeMutations({ remove, entityType: 'page' }) })
    const context = makeAuthedCtx({ userId: '3' })

    await verbs.delete(verbOptions(context, { id: '9' }), { id: '9' })

    expect(recordAuditEventFromContext).toHaveBeenCalledExactlyOnceWith(context, {
      action: 'page_deleted',
      resourceType: 'page',
      resourceId: '9',
    })
  })

  it('carries the descriptor entity type on the real mutations sets', () => {
    expect(postMutations.entityType).toBe('post')
    expect(pageMutations.entityType).toBe('page')
  })
})

describe('makeContentEntityVerbs.restore', () => {
  it('returns success without a warning when the restore raises no descriptors', async () => {
    const verbs = makeVerbs({ mutations: fakeMutations({ restore: async () => ({ restored: true }) }) })
    const context = makeAuthedCtx({ localization: { locale: 'en-US', timeZone: 'UTC' } })

    const result = await verbs.restore(verbOptions(context, { id: '9' }), { id: '9' })

    expect(result).toEqual({ success: true, warning: undefined })
    expect(recordAuditEventFromContext).toHaveBeenCalledExactlyOnceWith(context, {
      action: 'post_restored',
      resourceType: 'post',
      resourceId: '9',
    })
  })

  it('localizes the warning descriptors through the context locale', async () => {
    const verbs = makeVerbs({
      mutations: fakeMutations({
        restore: async () => ({ restored: true, warningDescriptors: [slugConflictWarning()] }),
      }),
    })
    const english = makeAuthedCtx({ localization: { locale: 'en-US', timeZone: 'UTC' } })
    const chinese = makeAuthedCtx({ localization: { locale: 'zh-CN', timeZone: 'Asia/Shanghai' } })

    const englishResult = await verbs.restore(verbOptions(english, { id: '9' }), { id: '9' })
    const chineseResult = await verbs.restore(verbOptions(chinese, { id: '9' }), { id: '9' })

    expect(englishResult.warning).toBe(
      createServerTranslator('en-US').format('content.warning.slugTakenOnRestore', {
        slug: 'about',
        occupant: 'post',
        target: 'page',
      }),
    )
    expect(englishResult.warning).not.toBe(chineseResult.warning)
  })

  it('answers NOT_FOUND with the entityNotDeleted descriptor and records no audit when the restore misses', async () => {
    const verbs = makeVerbs({ mutations: fakeMutations({ restore: async () => ({ restored: false }) }) })
    const context = makeAuthedCtx({ localization: { locale: 'en-US', timeZone: 'UTC' } })

    await expect(verbs.restore(verbOptions(context, { id: '9' }), { id: '9' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      data: { descriptor: { messageKey: 'content.error.entityNotDeleted', params: { entity: 'post' } } },
    })
    expect(recordAuditEventFromContext).not.toHaveBeenCalled()
  })
})

describe('makeContentEntityVerbs.unpublish', () => {
  it('projects the entity response key and audits the unpublished action when it unpublished', async () => {
    const unpublish = vi.fn(async () => ({ unpublished: true, dto: entity }))
    const verbs = makeVerbs({ mutations: fakeMutations({ unpublish }) })
    const context = makeAuthedCtx({ userId: '3' })

    const result = await verbs.unpublish(verbOptions(context, { id: '9' }), { id: '9' })

    expect(result).toEqual({ post: entity })
    expect(unpublish).toHaveBeenCalledExactlyOnceWith(context.db, 9, context.viewer)
    expect(recordAuditEventFromContext).toHaveBeenCalledExactlyOnceWith(context, {
      action: 'post_unpublished',
      resourceType: 'post',
      resourceId: '9',
    })
  })

  it('answers the same projected dto without auditing when the entity was already a draft', async () => {
    const unpublish = vi.fn(async () => ({ unpublished: false, dto: entity }))
    const verbs = makeVerbs({ mutations: fakeMutations({ unpublish }) })
    const context = makeAuthedCtx({ userId: '3' })

    const result = await verbs.unpublish(verbOptions(context, { id: '9' }), { id: '9' })

    expect(result).toEqual({ post: entity })
    expect(unpublish).toHaveBeenCalledExactlyOnceWith(context.db, 9, context.viewer)
    expect(recordAuditEventFromContext).not.toHaveBeenCalled()
  })
})

describe('makeContentEntityVerbs.listRevisions', () => {
  it('returns the admin query revisions and forwards the parsed id and viewer', async () => {
    const revisions = [unsafeCast<AdminRevisionDto>({ id: 'r1' })]
    const listRevisionsForAdmin = vi.fn(async () => revisions)
    const verbs = makeVerbs({ listRevisionsForAdmin })
    const context = makeAuthedCtx({ userId: '3' })

    const result = await verbs.listRevisions(verbOptions(context, { id: '9' }), { id: '9' })

    expect(result).toEqual({ revisions })
    expect(listRevisionsForAdmin).toHaveBeenCalledExactlyOnceWith(context.db, 9, context.viewer)
    expect(recordAuditEventFromContext).not.toHaveBeenCalled()
  })
})

describe('makeContentEntityVerbs.upsertMeta', () => {
  it('creates through the mapped wire input, passes the viewer, and audits the created action', async () => {
    const create = vi.fn(async () => entity)
    const update = vi.fn(async () => entity)
    const verbs = makeVerbs({ mutations: fakeMutations({ create, update }) })
    const context = makeAuthedCtx({ userId: '3' })

    const result = await verbs.upsertMeta(upsertVerbOptions(context, { title: 'Seeded' }), { title: 'Seeded' })

    expect(result).toEqual({ post: entity })
    expect(create).toHaveBeenCalledExactlyOnceWith(
      context.db,
      { title: 'Seeded', summary: '', cover: '', og: null },
      3,
      context.viewer,
    )
    expect(update).not.toHaveBeenCalled()
    expect(recordAuditEventFromContext).toHaveBeenCalledExactlyOnceWith(context, {
      action: 'post_created',
      resourceType: 'post',
      resourceId: '7',
    })
  })

  it('updates with the parsed wire id and audits the meta-updated action for the entity type', async () => {
    const create = vi.fn(async () => entity)
    const update = vi.fn(async () => entity)
    const verbs = makeVerbs({ mutations: fakeMutations({ create, update, entityType: 'page' }) })
    const context = makeAuthedCtx({ userId: '3' })

    const result = await verbs.upsertMeta(upsertVerbOptions(context, { id: '9', title: 'Seeded' }), {
      id: '9',
      title: 'Seeded',
    })

    expect(result).toEqual({ post: entity })
    expect(update).toHaveBeenCalledExactlyOnceWith(
      context.db,
      { title: 'Seeded', summary: '', cover: '', og: null, id: 9 },
      context.viewer,
    )
    expect(create).not.toHaveBeenCalled()
    expect(recordAuditEventFromContext).toHaveBeenCalledExactlyOnceWith(context, {
      action: 'page_meta_updated',
      resourceType: 'page',
      resourceId: '7',
    })
  })
})

describe('makeContentEntityVerbs viewer passing', () => {
  it('hands no viewer to the mutations when passViewer is off', async () => {
    const remove = vi.fn(async () => ({ deleted: true }))
    const restore = vi.fn(async () => ({ restored: true }))
    const unpublish = vi.fn(async () => ({ unpublished: true, dto: entity }))
    const create = vi.fn(async () => entity)
    const listRevisionsForAdmin = vi.fn(async () => [])
    const verbs = makeVerbs({
      mutations: fakeMutations({ remove, restore, unpublish, create }),
      passViewer: false,
      listRevisionsForAdmin,
    })
    const context = makeAuthedCtx({ userId: '3' })

    await verbs.delete(verbOptions(context, { id: '9' }), { id: '9' })
    await verbs.restore(verbOptions(context, { id: '9' }), { id: '9' })
    await verbs.unpublish(verbOptions(context, { id: '9' }), { id: '9' })
    await verbs.listRevisions(verbOptions(context, { id: '9' }), { id: '9' })
    await verbs.upsertMeta(upsertVerbOptions(context, { title: 'Seeded' }), { title: 'Seeded' })

    expect(remove).toHaveBeenCalledExactlyOnceWith(context.db, 9, undefined)
    expect(restore).toHaveBeenCalledExactlyOnceWith(context.db, 9, undefined)
    expect(unpublish).toHaveBeenCalledExactlyOnceWith(context.db, 9, undefined)
    expect(listRevisionsForAdmin).toHaveBeenCalledExactlyOnceWith(context.db, 9, undefined)
    expect(create).toHaveBeenCalledExactlyOnceWith(
      context.db,
      { title: 'Seeded', summary: '', cover: '', og: null },
      3,
      undefined,
    )
  })
})
