import type { Database } from '@kobato/db/sqlite/database'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ViewerIdentity } from '../../../../../../src/domains/auth/rbac'
import type { SimpleEntityVerbs } from '../../../../../../src/http/controllers/admin/entity-shared'
import type { HandlerContext } from '../../../../../../src/http/request-context'

import { makeSimpleEntityVerbs } from '../../../../../../src/http/controllers/admin/entity-shared'
import { makeAuthedCtx } from '../../../../../utils/mock-ctx'

const recordAuditEventFromContext = vi.hoisted(() => vi.fn())

vi.mock('../../../../../../src/domains/audit/services/record', () => ({ recordAuditEventFromContext }))

interface FakeDto {
  id: string
  name: string
}

interface FakeWireInput {
  id?: string
  name: string
}

interface FakeDomainInput {
  id?: number
  name: string
}

type FakeUpsert = (db: Database, input: FakeDomainInput, viewer?: ViewerIdentity) => Promise<FakeDto>

type FakeRemove = (db: Database, id: number, viewer?: ViewerIdentity) => Promise<boolean>

const dto: FakeDto = { id: '7', name: 'Seeded' }

interface VerbsOverrides {
  upsert?: FakeUpsert
  remove?: FakeRemove
  passViewer?: boolean
}

function makeVerbs(overrides: VerbsOverrides = {}): SimpleEntityVerbs<FakeWireInput, FakeDto, 'tag'> {
  return makeSimpleEntityVerbs({
    entity: 'tag',
    key: 'tag',
    notFoundMessage: 'taxonomy.error.notFound',
    notFoundParams: { entity: 'tag' },
    passViewer: overrides.passViewer ?? false,
    domainInput: (id, input) => ({ id, name: input.name }),
    upsert: overrides.upsert ?? (async () => dto),
    remove: overrides.remove ?? (async () => true),
  })
}

type UpsertOptions = Parameters<SimpleEntityVerbs<FakeWireInput, FakeDto, 'tag'>['upsert']>[0]
type DeleteOptions = Parameters<SimpleEntityVerbs<FakeWireInput, FakeDto, 'tag'>['delete']>[0]

function upsertOptions(context: HandlerContext, input: FakeWireInput): UpsertOptions {
  return unsafeCast<UpsertOptions>({ context, input })
}

function deleteOptions(context: HandlerContext, input: { id: string }): DeleteOptions {
  return unsafeCast<DeleteOptions>({ context, input })
}

beforeEach(() => {
  recordAuditEventFromContext.mockClear()
})

describe('makeSimpleEntityVerbs.upsert', () => {
  it('creates through the mapped wire input without an id, then audits the created action with the returned id', async () => {
    const upsert = vi.fn(async () => dto)
    const verbs = makeVerbs({ upsert })
    const context = makeAuthedCtx({ userId: '3' })

    const result = await verbs.upsert(upsertOptions(context, { name: 'Seeded' }), { name: 'Seeded' })

    expect(result).toEqual({ tag: dto })
    expect(upsert).toHaveBeenCalledExactlyOnceWith(context.db, { id: undefined, name: 'Seeded' }, undefined)
    expect(recordAuditEventFromContext).toHaveBeenCalledExactlyOnceWith(context, {
      action: 'tag_created',
      resourceType: 'tag',
      resourceId: '7',
    })
  })

  it('updates with the parsed wire id and audits the updated action', async () => {
    const upsert = vi.fn(async () => dto)
    const verbs = makeVerbs({ upsert })
    const context = makeAuthedCtx({ userId: '3' })

    const result = await verbs.upsert(upsertOptions(context, { id: '9', name: 'Seeded' }), { id: '9', name: 'Seeded' })

    expect(result).toEqual({ tag: dto })
    expect(upsert).toHaveBeenCalledExactlyOnceWith(context.db, { id: 9, name: 'Seeded' }, undefined)
    expect(recordAuditEventFromContext).toHaveBeenCalledExactlyOnceWith(context, {
      action: 'tag_updated',
      resourceType: 'tag',
      resourceId: '7',
    })
  })
})

describe('makeSimpleEntityVerbs.delete', () => {
  it('answers NOT_FOUND with the configured descriptor and records no audit when the remove misses', async () => {
    const verbs = makeVerbs({ remove: async () => false })
    const context = makeAuthedCtx({ localization: { locale: 'en-US', timeZone: 'UTC' } })

    await expect(verbs.delete(deleteOptions(context, { id: '9' }), { id: '9' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      data: { descriptor: { messageKey: 'taxonomy.error.notFound', params: { entity: 'tag' } } },
    })
    expect(recordAuditEventFromContext).not.toHaveBeenCalled()
  })

  it('removes through the parsed id, then audits the deleted action with the wire id', async () => {
    const remove = vi.fn(async () => true)
    const verbs = makeVerbs({ remove })
    const context = makeAuthedCtx({ userId: '3' })

    await expect(verbs.delete(deleteOptions(context, { id: '9' }), { id: '9' })).resolves.toBeUndefined()

    expect(remove).toHaveBeenCalledExactlyOnceWith(context.db, 9, undefined)
    expect(recordAuditEventFromContext).toHaveBeenCalledExactlyOnceWith(context, {
      action: 'tag_deleted',
      resourceType: 'tag',
      resourceId: '9',
    })
  })
})

describe('makeSimpleEntityVerbs viewer passing', () => {
  it('hands the viewer to both domain calls when passViewer is on', async () => {
    const upsert = vi.fn(async () => dto)
    const remove = vi.fn(async () => true)
    const verbs = makeVerbs({ upsert, remove, passViewer: true })
    const context = makeAuthedCtx({ userId: '3' })

    await verbs.upsert(upsertOptions(context, { name: 'Seeded' }), { name: 'Seeded' })
    await verbs.delete(deleteOptions(context, { id: '9' }), { id: '9' })

    expect(upsert).toHaveBeenCalledExactlyOnceWith(context.db, { id: undefined, name: 'Seeded' }, context.viewer)
    expect(remove).toHaveBeenCalledExactlyOnceWith(context.db, 9, context.viewer)
  })

  it('hands no viewer to the domain calls when passViewer is off', async () => {
    const upsert = vi.fn(async () => dto)
    const remove = vi.fn(async () => true)
    const verbs = makeVerbs({ upsert, remove, passViewer: false })
    const context = makeAuthedCtx({ userId: '3' })

    await verbs.upsert(upsertOptions(context, { name: 'Seeded' }), { name: 'Seeded' })
    await verbs.delete(deleteOptions(context, { id: '9' }), { id: '9' })

    expect(upsert).toHaveBeenCalledExactlyOnceWith(context.db, { id: undefined, name: 'Seeded' }, undefined)
    expect(remove).toHaveBeenCalledExactlyOnceWith(context.db, 9, undefined)
  })
})
