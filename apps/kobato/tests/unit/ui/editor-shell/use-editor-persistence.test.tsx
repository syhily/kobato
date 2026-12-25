// @vitest-environment happy-dom

import type { AdminRevisionDto, SaveBodyOutput } from '@kobato/api/contracts/admin/revision'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { ReactNode } from 'react'
import type { NavigateFunction, NavigateOptions, To } from 'react-router'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { emptyLexicalBody, lexicalBodyWith, lexicalParagraph } from '@kobato/document/tests/utils/lexical'
import { FakeBroadcastChannel } from '@kobato/test/fake-broadcast-channel'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import {
  deferredQueue,
  runCommand,
  settleMicrotasks,
  type Deferred,
  type DeferredQueue,
} from '@tests/utils/deferred-promise'
import { flushDraftStorage, resetDraftDb, seedDraft } from '@tests/utils/draft-db'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

import type { EditorShellDetail, EntityLike, UseEditorPersistenceArgs } from '@/ui/editor-shell/editor-shell-types'

import { DRAFT_STORAGE_VERSION } from '@/ui/editor-shell/drafts/draft-store'
import { useEditorPersistence } from '@/ui/editor-shell/use-editor-persistence'

const WARNING = '图片库同步失败，部分图片可能无法正常显示。'

interface Meta {
  title: string
  slug: string
  published: boolean
  publishedAt: string
}

type Entity = EntityLike

const baseMeta: Meta = { title: 't', slug: 's', published: false, publishedAt: '' }

function body(text: string): LexicalEditorState {
  return lexicalBodyWith([lexicalParagraph(text)])
}

function makeRevision(overrides: Partial<AdminRevisionDto> = {}): AdminRevisionDto {
  return {
    id: 'rev-1',
    revisionNo: 1,
    status: 'draft',
    body: emptyLexicalBody(),
    imageSources: [],
    headings: [],
    authorId: null,
    clientRevisionToken: 'tok-1',
    createdAt: '2026-07-10T00:00:00.000Z',
    updatedAt: '2026-07-10T00:00:00.000Z',
    ...overrides,
  }
}

function savedPayload(overrides: Parameters<typeof makeRevision>[0] = {}, warning?: string): SaveBodyOutput {
  return { status: 'saved', revision: makeRevision(overrides), ...(warning !== undefined ? { warning } : {}) }
}

function conflictPayload(expectedToken = 'tok-server'): SaveBodyOutput {
  return { status: 'conflict', latest: makeRevision(), expectedToken }
}

function savedEntity(overrides: Partial<Entity> = {}): Entity {
  return { id: 'e1', slug: 's', updatedAt: '2026-07-10T00:00:00.000Z', publishedAt: null, ...overrides }
}

function makeDetail(baselineBody?: LexicalEditorState, token = 'tok-1'): EditorShellDetail<Entity> {
  return {
    entity: { id: 'e1', slug: 's', updatedAt: '2026-07-01T00:00:00.000Z', publishedAt: null },
    latestRevision:
      baselineBody !== undefined ? makeRevision({ body: baselineBody, clientRevisionToken: token }) : null,
    publishedRevision: null,
  }
}

interface Legs {
  upsertMeta: DeferredQueue<Entity>
  saveDraft: DeferredQueue<SaveBodyOutput>
  publish: DeferredQueue<SaveBodyOutput>
  unpublish: DeferredQueue<Entity>
  directSave: DeferredQueue<SaveBodyOutput>
}

type Args = UseEditorPersistenceArgs<Meta, Entity>

function makeArgs(
  overrides: {
    detail?: Args['detail']
    draft?: Partial<Args['draft']>
    notifications?: Partial<Args['notifications']>
  } = {},
): {
  args: Args
  legs: Legs
  migrateToEditKey: Mock<(id: string, token: string, body: LexicalEditorState) => void>
  navigate: Mock<(to: To, options?: NavigateOptions) => void>
} {
  const migrateToEditKey = vi.fn<(id: string, token: string, body: LexicalEditorState) => void>()
  const navigate = vi.fn<(to: To, options?: NavigateOptions) => void>()
  const legs: Legs = {
    upsertMeta: deferredQueue<Entity>(),
    saveDraft: deferredQueue<SaveBodyOutput>(),
    publish: deferredQueue<SaveBodyOutput>(),
    unpublish: deferredQueue<Entity>(),
    directSave: deferredQueue<SaveBodyOutput>(),
  }
  const args: Args = {
    detail: overrides.detail,
    draft: {
      meta: baseMeta,
      body: emptyLexicalBody(),
      initialBody: emptyLexicalBody(),
      ...overrides.draft,
    },
    localDraftConfig: {
      keyPrefix: 'test-post:',
      broadcastName: 'test-post-broadcast',
      editType: 'post-edit',
      bodySchema: lexicalEditorStateSchema,
    },
    mutations: {
      upsertMetaFn: legs.upsertMeta.caller,
      saveDraftFn: legs.saveDraft.caller,
      publishFn: legs.publish.caller,
      unpublishFn: legs.unpublish.caller,
      buildUpsertMetaPayload: vi.fn((input: { meta: Meta; id?: string; publishedAt?: string | null }) => input),
      directSaveDraft: legs.directSave.caller,
    },
    metaDraftFromEntity: vi.fn((e: Entity) => ({ ...baseMeta, slug: e.slug })),
    notifications: {
      applyServerMeta: vi.fn(),
      markMetaPublished: vi.fn(),
      replaceBody: vi.fn(),
      ...overrides.notifications,
    },
    routing: { editPath: (id: string) => `/edit/${id}`, navigate: testFixture<NavigateFunction>(navigate) },
    createDraft: { migrateToEditKey },
  }
  return { args, legs, migrateToEditKey, navigate }
}

function renderPersistence(args: Args, locale: 'en-US' | 'zh-CN' = 'zh-CN') {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{wrapWithI18n(children, { locale })}</QueryClientProvider>
  )
  return renderHook((props: { args: Args }) => useEditorPersistence<Meta, Entity>(props.args), {
    wrapper,
    initialProps: { args },
  })
}

function editBodyTo(rerender: (props: { args: Args }) => void, args: Args, nextBody: LexicalEditorState): Args {
  const nextArgs: Args = { ...args, draft: { ...args.draft, body: nextBody } }
  rerender({ args: nextArgs })
  return nextArgs
}

async function advanceAutosaveTick(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5_000)
  })
}

async function settleLeg<T>(leg: Deferred<T>, value: NoInfer<T>): Promise<void> {
  await act(async () => {
    leg.resolve(value)
    await settleMicrotasks()
  })
}

async function failLeg<T>(leg: Deferred<T>, error: Error): Promise<void> {
  await act(async () => {
    leg.reject(error)
    await settleMicrotasks()
  })
}

beforeEach(async () => {
  await resetDraftDb()
  vi.useFakeTimers()
  FakeBroadcastChannel.instances.length = 0
  vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel)
})

describe('ui/admin/editor-shell/useEditorPersistence — initial-return surface', () => {
  it('returns the persist handlers, derived flags, and owned state in create mode', async () => {
    const { args } = makeArgs()
    const { result } = renderPersistence(args)

    expect(result.current.persistCreate).toBeInstanceOf(Function)
    expect(result.current.persistSave).toBeInstanceOf(Function)
    expect(result.current.persistPublish).toBeInstanceOf(Function)
    expect(result.current.persistUnpublish).toBeInstanceOf(Function)
    expect(result.current.isPending).toBe(false)
    expect(result.current.isSavingDraft).toBe(false)
    expect(result.current.isPublishing).toBe(false)
    expect(result.current.isUnpublishing).toBe(false)
    expect(result.current.isCreating).toBe(false)
    expect(result.current.status).toEqual({ kind: 'idle' })
    expect(result.current.previewBanner).toBeNull()
    expect(result.current.displaySaveAtMs).toBeNull()
    expect(result.current.isBodyDirty).toBe(false)

    expect(result.current.expectedToken).toBeNull()
    expect(result.current.latestRevision).toBeNull()
    expect(result.current.publishedRevision).toBeNull()
    expect(result.current.conflict).toBeNull()
    expect(result.current.adoptLocalDraft).toBeInstanceOf(Function)
    expect(result.current.adoptServerVersion).toBeInstanceOf(Function)
    expect(result.current.adoptRevisionFromHistory).toBeInstanceOf(Function)
  })

  it('starts with a null token when no baseline revision exists', async () => {
    const { args } = makeArgs({ detail: makeDetail() })
    const { result } = renderPersistence(args)
    expect(result.current.expectedToken).toBeNull()
  })

  it('derives the owned token from the baseline revision when one exists', async () => {
    const { args } = makeArgs({ detail: makeDetail(body('x'), 'tok-0') })
    const { result } = renderPersistence(args)
    expect(result.current.expectedToken).toBe('tok-0')
  })
})

describe('ui/admin/editor-shell/useEditorPersistence — handler gating', () => {
  it('persistSave is a no-op (status untouched, no mutation) without detail', async () => {
    const { args, legs } = makeArgs()
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())
    expect(result.current.status).toEqual({ kind: 'idle' })
    expect(legs.upsertMeta.caller).not.toHaveBeenCalled()
    expect(legs.saveDraft.caller).not.toHaveBeenCalled()
  })

  it('persistPublish sets an error status without detail', async () => {
    const { args, legs } = makeArgs()
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistPublish())
    expect(result.current.status).toEqual({ kind: 'error', message: '请先保存基本信息再发布。' })
    expect(legs.publish.caller).not.toHaveBeenCalled()
  })

  it('renders the owned status copy in the active locale', async () => {
    const { args } = makeArgs()
    const { result } = renderPersistence(args, 'en-US')
    await runCommand(() => result.current.persistPublish())
    expect(result.current.status).toEqual({ kind: 'error', message: 'Save the basic info before publishing.' })
  })

  it('persistUnpublish is a no-op without detail', async () => {
    const { args, legs } = makeArgs()
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistUnpublish())
    expect(result.current.status).toEqual({ kind: 'idle' })
    expect(legs.unpublish.caller).not.toHaveBeenCalled()
  })

  it('persistCreate is a no-op in edit mode (detail present)', async () => {
    const { args, legs } = makeArgs({ detail: makeDetail() })
    const { result } = renderPersistence(args)
    await act(async () => {
      await result.current.persistCreate()
    })
    expect(legs.upsertMeta.caller).not.toHaveBeenCalled()
    expect(args.routing.navigate).not.toHaveBeenCalled()
  })
})

describe('ui/admin/editor-shell/useEditorPersistence — edit-mode save dispatch', () => {
  it('persistSave fires only the meta leg when the body matches the last save', async () => {
    const { args, legs } = makeArgs({
      detail: makeDetail(body('same')),
      draft: {
        meta: { ...baseMeta, publishedAt: '2025-01-01T00:00' },
        body: body('same'),
      },
    })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())

    expect(result.current.status).toEqual({ kind: 'saving' })
    expect(legs.upsertMeta.caller).toHaveBeenCalledTimes(1)
    expect(legs.saveDraft.caller).not.toHaveBeenCalled()
    expect(args.mutations.buildUpsertMetaPayload).toHaveBeenCalledWith({
      meta: args.draft.meta,
      id: 'e1',
      publishedAt: testFixture<string>(expect.any(String)),
    })
  })

  it('shows the draft banner after the single meta leg lands (body clean)', async () => {
    const { args, legs } = makeArgs({ detail: makeDetail() })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())
    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    expect(result.current.previewBanner).toEqual({ kind: 'draft', slug: 's' })
    expect(result.current.status).toEqual({ kind: 'saved', at: testFixture<Date>(expect.any(Date)) })
    expect(result.current.displaySaveAtMs).toBe(Date.parse('2026-07-10T00:00:00.000Z'))
    expect(args.notifications.applyServerMeta).toHaveBeenCalledWith({ ...baseMeta, slug: 's' })

    act(() => result.current.dismissPreviewBanner())
    expect(result.current.previewBanner).toBeNull()
  })

  it('arms two legs when the body diverged and shows the banner only after both land', async () => {
    const revision = makeRevision({ body: body('new text'), clientRevisionToken: 'tok-2' })
    const { args, legs } = makeArgs({
      detail: makeDetail(body('old text'), 'tok-0'),
      draft: {
        meta: { ...baseMeta, publishedAt: '' },
        body: body('new text'),
        initialBody: body('old text'),
      },
    })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())

    expect(legs.upsertMeta.caller).toHaveBeenCalledTimes(1)
    expect(legs.saveDraft.caller.mock.calls[0]?.[0]).toEqual({
      id: 'e1',
      body: body('new text'),
      expectedClientRevisionToken: 'tok-0',
    })

    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    expect(result.current.previewBanner).toBeNull()

    await settleLeg(legs.saveDraft.shift(), { status: 'saved', revision })
    expect(result.current.previewBanner).toEqual({ kind: 'draft', slug: 's' })
    expect(result.current.status).toEqual({ kind: 'saved', at: testFixture<Date>(expect.any(Date)) })
    expect(result.current.expectedToken).toBe('tok-2')
    expect(result.current.isBodyDirty).toBe(false)
  })

  it('surfaces a save-result warning and does not let the meta leg clobber it', async () => {
    const { args, legs } = makeArgs({
      detail: makeDetail(body('old text')),
      draft: { body: body('new text') },
    })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())

    await settleLeg(legs.saveDraft.shift(), savedPayload({}, WARNING))
    expect(result.current.status).toEqual({ kind: 'warning', message: WARNING })

    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    expect(result.current.status).toEqual({ kind: 'warning', message: WARNING })
  })

  it('clears the warning on the next clean save', async () => {
    const { args, legs } = makeArgs({
      detail: makeDetail(body('old text')),
      draft: { body: body('new text') },
    })
    const { result, rerender } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())
    await settleLeg(legs.saveDraft.shift(), savedPayload({}, WARNING))
    expect(result.current.status).toEqual({ kind: 'warning', message: WARNING })

    editBodyTo(rerender, args, body('other text'))
    await runCommand(() => result.current.persistSave())
    await settleLeg(legs.saveDraft.shift(), savedPayload({ id: 'rev-2', revisionNo: 2, clientRevisionToken: 'tok-2' }))
    expect(result.current.status).toEqual({ kind: 'saved', at: testFixture<Date>(expect.any(Date)) })
  })

  it('drops the armed banner when the body leg conflicts', async () => {
    const { args, legs } = makeArgs({
      detail: makeDetail(body('old text')),
      draft: { body: body('new text') },
    })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())

    await settleLeg(legs.saveDraft.shift(), conflictPayload())
    expect(result.current.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })

    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    expect(result.current.previewBanner).toBeNull()
  })

  it('surfaces a mutation error in the owned status', async () => {
    const { args, legs } = makeArgs({ detail: makeDetail() })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())
    await failLeg(legs.upsertMeta.shift(), new Error('boom'))
    expect(result.current.status).toEqual({ kind: 'error', message: 'boom' })
  })

  it('re-arms the banner legs when a second save begins over a pending countdown', async () => {
    const { args, legs } = makeArgs({
      detail: makeDetail(body('old text')),
      draft: { body: body('new text') },
    })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())
    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    expect(result.current.previewBanner).toBeNull()

    await runCommand(() => result.current.persistSave())
    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    expect(result.current.previewBanner).toBeNull()

    const secondSave = legs.saveDraft.shift()
    legs.saveDraft.shift()
    await settleLeg(secondSave, savedPayload({ body: body('new text'), clientRevisionToken: 'tok-2' }))
    expect(result.current.previewBanner).toEqual({ kind: 'draft', slug: 's' })
  })
})

describe('ui/admin/editor-shell/useEditorPersistence — manual save advances the autosave baseline', () => {
  it('marks the submitted body snapshot persisted after a clean manual body save', async () => {
    const divergedBody = body('new text')
    const { args, legs } = makeArgs({
      detail: makeDetail(body('old text')),
      draft: { body: body('old text') },
    })
    const { result, rerender } = renderPersistence(args)
    editBodyTo(rerender, args, divergedBody)
    await runCommand(() => result.current.persistSave())

    await settleLeg(legs.saveDraft.shift(), savedPayload({ body: divergedBody }))
    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    await advanceAutosaveTick()

    expect(legs.saveDraft.caller).toHaveBeenCalledTimes(1)
    expect(legs.directSave.caller).not.toHaveBeenCalled()
  })

  it('does not touch the baseline on a meta-only save (body clean)', async () => {
    const { args, legs } = makeArgs({
      detail: makeDetail(body('same')),
      draft: { body: body('same') },
    })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())
    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    await advanceAutosaveTick()
    expect(legs.directSave.caller).not.toHaveBeenCalled()
  })

  it('a conflicting manual body save keeps autosave frozen until the next clean save, which then flushes with the new token', async () => {
    const conflictedBody = body('new text')
    const { args, legs } = makeArgs({
      detail: makeDetail(body('old text')),
      draft: { body: body('old text') },
    })
    const { result, rerender } = renderPersistence(args)
    editBodyTo(rerender, args, conflictedBody)
    await runCommand(() => result.current.persistSave())

    await settleLeg(legs.saveDraft.shift(), conflictPayload())
    expect(result.current.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })
    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    expect(result.current.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })

    await advanceAutosaveTick()
    expect(legs.directSave.caller).not.toHaveBeenCalled()

    await runCommand(() => result.current.persistSave())
    await settleLeg(
      legs.saveDraft.shift(),
      savedPayload({ id: 'rev-2', revisionNo: 2, clientRevisionToken: 'tok-2', body: conflictedBody }),
    )
    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    await advanceAutosaveTick()
    expect(legs.directSave.caller).not.toHaveBeenCalled()

    const nextBody = body('post-conflict edit')
    editBodyTo(rerender, args, nextBody)
    await advanceAutosaveTick()
    expect(legs.directSave.caller).toHaveBeenCalledTimes(1)
    expect(legs.directSave.caller.mock.calls.at(-1)?.[0]).toEqual({
      id: 'e1',
      body: nextBody,
      expectedClientRevisionToken: 'tok-2',
    })
  })
})

describe('ui/admin/editor-shell/useEditorPersistence — opening body seeds the autosave baseline', () => {
  it('seeds the engine baseline with the opening body on mount', async () => {
    const { args, legs } = makeArgs({
      detail: makeDetail(body('server state')),
      draft: { body: body('server state'), initialBody: body('server state') },
    })
    renderPersistence(args)
    await advanceAutosaveTick()
    expect(legs.directSave.caller).not.toHaveBeenCalled()
  })

  it('seeds only once — a later body change keeps the mount-time baseline reference', async () => {
    const editedBody = body('user edit')
    const { args, legs } = makeArgs({
      detail: makeDetail(body('server state')),
      draft: { body: body('server state'), initialBody: body('server state') },
    })
    const hook = renderPersistence(args)
    editBodyTo(hook.rerender, args, editedBody)
    await advanceAutosaveTick()

    expect(legs.directSave.caller).toHaveBeenCalledTimes(1)
    expect(legs.directSave.caller.mock.calls.at(-1)?.[0]).toEqual({
      id: 'e1',
      body: editedBody,
      expectedClientRevisionToken: 'tok-1',
    })
    await settleLeg(legs.directSave.shift(), savedPayload({ body: editedBody }))
  })
})

describe('ui/admin/editor-shell/useEditorPersistence — owned conflict freeze', () => {
  it('a flush conflict freezes autosave and no saved tick clobbers the status', async () => {
    const { args, legs } = makeArgs({ detail: makeDetail() })
    const { result, rerender } = renderPersistence(args)
    editBodyTo(rerender, args, body('autosave body'))
    await advanceAutosaveTick()

    await runCommand(() => result.current.persistSave())
    await settleLeg(legs.directSave.shift(), conflictPayload())
    expect(result.current.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })

    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    expect(result.current.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })

    await settleLeg(legs.saveDraft.shift(), conflictPayload())
    await advanceAutosaveTick()
    expect(legs.directSave.caller).toHaveBeenCalledTimes(1)
  })

  it('the next clean save unfreezes autosave and advances the owned token', async () => {
    const { args, legs } = makeArgs({ detail: makeDetail() })
    const { result, rerender } = renderPersistence(args)
    const autosaveBody = body('autosave body')
    editBodyTo(rerender, args, autosaveBody)
    await advanceAutosaveTick()

    await settleLeg(legs.directSave.shift(), conflictPayload())
    expect(result.current.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })

    await runCommand(() => result.current.persistSave())
    await settleLeg(
      legs.saveDraft.shift(),
      savedPayload({ id: 'rev-2', revisionNo: 2, clientRevisionToken: 'tok-2', body: autosaveBody }),
    )
    expect(result.current.expectedToken).toBe('tok-2')
    await settleLeg(legs.upsertMeta.shift(), savedEntity())

    const nextBody = body('post-conflict edit')
    editBodyTo(rerender, args, nextBody)
    await advanceAutosaveTick()
    expect(legs.directSave.caller).toHaveBeenCalledTimes(2)
    expect(legs.directSave.caller.mock.calls.at(-1)?.[0]).toEqual({
      id: 'e1',
      body: nextBody,
      expectedClientRevisionToken: 'tok-2',
    })
  })

  it('a diverging stored local draft freezes autosave until the dialog resolves', async () => {
    const serverBody = body('server state')
    const localBody = body('local draft')
    await seedDraft({
      key: 'test-post:e1:tok-1',
      type: 'post-edit',
      body: localBody,
      savedAt: 123,
      version: DRAFT_STORAGE_VERSION,
    })
    const { args, legs } = makeArgs({
      detail: makeDetail(serverBody, 'tok-1'),
      draft: { body: serverBody, initialBody: serverBody },
    })
    const hook = renderPersistence(args)
    await flushDraftStorage()
    expect(hook.result.current.conflict).toEqual({ localBody, localSavedAt: 123 })

    await advanceAutosaveTick()
    expect(legs.directSave.caller).not.toHaveBeenCalled()

    act(() => hook.result.current.adoptServerVersion())
    expect(hook.result.current.conflict).toBeNull()
    expect(args.notifications.replaceBody).toHaveBeenCalledWith(serverBody, expect.stringContaining('adopt-server'))

    const editedBody = body('post-adopt edit')
    editBodyTo(hook.rerender, args, editedBody)
    await advanceAutosaveTick()
    expect(legs.directSave.caller).toHaveBeenCalledTimes(1)
    expect(legs.directSave.caller.mock.calls.at(-1)?.[0]).toEqual({
      id: 'e1',
      body: editedBody,
      expectedClientRevisionToken: 'tok-1',
    })
  })

  it('a manual save while the conflict dialog is open keeps the conflict', async () => {
    const serverBody = body('server state')
    const localBody = body('local draft')
    const editedBody = body('edited while the dialog is open')
    await seedDraft({
      key: 'test-post:e1:tok-1',
      type: 'post-edit',
      body: localBody,
      savedAt: 123,
      version: DRAFT_STORAGE_VERSION,
    })
    const { args, legs } = makeArgs({
      detail: makeDetail(serverBody, 'tok-1'),
      draft: { body: editedBody, initialBody: serverBody },
    })
    const { result } = renderPersistence(args)
    await flushDraftStorage()
    expect(result.current.conflict).toEqual({ localBody, localSavedAt: 123 })

    await runCommand(() => result.current.persistSave())
    await settleLeg(
      legs.saveDraft.shift(),
      savedPayload({ id: 'rev-2', revisionNo: 2, clientRevisionToken: 'tok-2', body: editedBody }),
    )
    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    await flushDraftStorage()

    expect(result.current.status).toEqual({ kind: 'saved', at: testFixture<Date>(expect.any(Date)) })
    expect(result.current.conflict).toEqual({ localBody, localSavedAt: 123 })
  })

  it('a draft cleared from another tab keeps the open conflict', async () => {
    const serverBody = body('server state')
    const localBody = body('local draft')
    await seedDraft({
      key: 'test-post:e1:tok-1',
      type: 'post-edit',
      body: localBody,
      savedAt: 123,
      version: DRAFT_STORAGE_VERSION,
    })
    const { args } = makeArgs({
      detail: makeDetail(serverBody, 'tok-1'),
      draft: { body: serverBody, initialBody: serverBody },
    })
    const { result } = renderPersistence(args)
    await flushDraftStorage()
    expect(result.current.conflict).toEqual({ localBody, localSavedAt: 123 })

    await act(async () => {
      const peer = new FakeBroadcastChannel('test-post-broadcast')
      peer.postMessage({ kind: 'cleared', key: 'test-post:e1:tok-1' })
      peer.close()
      await settleMicrotasks()
    })

    expect(result.current.conflict).toEqual({ localBody, localSavedAt: 123 })
  })
})

describe('ui/admin/editor-shell/useEditorPersistence — cancel schedule on picker clear', () => {
  it('sends publishedAt: null when the picker is cleared on a server-scheduled entity', async () => {
    const detail = makeDetail()
    detail.entity = { ...detail.entity, publishedAt: '2099-06-01T12:00:00.000Z' }
    const { args, legs } = makeArgs({ detail, draft: { meta: { ...baseMeta, publishedAt: '' } } })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())

    expect(args.mutations.buildUpsertMetaPayload).toHaveBeenCalledWith({
      meta: args.draft.meta,
      id: 'e1',
      publishedAt: null,
    })
    expect(legs.upsertMeta.caller).toHaveBeenCalledTimes(1)
  })

  it('omits publishedAt when the picker is cleared and the server holds no schedule', async () => {
    const { args, legs } = makeArgs({ detail: makeDetail(), draft: { meta: { ...baseMeta, publishedAt: '' } } })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())

    expect(args.mutations.buildUpsertMetaPayload).toHaveBeenCalledWith({
      meta: args.draft.meta,
      id: 'e1',
      publishedAt: undefined,
    })
    expect(legs.upsertMeta.caller).toHaveBeenCalledTimes(1)
  })
})

describe('ui/admin/editor-shell/useEditorPersistence — success legs never downgrade conflict / warning', () => {
  it('keeps the conflict status when the meta leg resolves after a body-leg conflict', async () => {
    const { args, legs } = makeArgs({
      detail: makeDetail(body('old text')),
      draft: { body: body('new text') },
    })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())

    await settleLeg(legs.saveDraft.shift(), conflictPayload())
    expect(result.current.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })

    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    expect(result.current.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })
  })

  it('keeps the conflict status when the unpublish leg resolves after a body-leg conflict', async () => {
    const { args, legs } = makeArgs({
      detail: makeDetail(body('old text')),
      draft: { body: body('new text') },
    })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())
    await runCommand(() => result.current.persistUnpublish())

    await settleLeg(legs.saveDraft.shift(), conflictPayload())
    expect(result.current.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })

    await settleLeg(legs.unpublish.shift(), savedEntity())
    expect(result.current.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })
  })

  it('keeps the warning status when the unpublish leg resolves after a body-leg warning', async () => {
    const { args, legs } = makeArgs({
      detail: makeDetail(body('old text')),
      draft: { body: body('new text') },
    })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistSave())
    await runCommand(() => result.current.persistUnpublish())

    await settleLeg(legs.saveDraft.shift(), savedPayload({}, WARNING))
    expect(result.current.status).toEqual({ kind: 'warning', message: WARNING })

    await settleLeg(legs.unpublish.shift(), savedEntity())
    expect(result.current.status).toEqual({ kind: 'warning', message: WARNING })
  })
})

describe('ui/admin/editor-shell/useEditorPersistence — publish / unpublish', () => {
  it('persistPublish fires the publish leg, marks meta published, and retains the server publishedAt', async () => {
    const { args, legs } = makeArgs({
      detail: makeDetail(body('x')),
      draft: {
        meta: { ...baseMeta, publishedAt: '2099-06-01T12:00' },
        body: body('x'),
      },
    })
    const { result, rerender } = renderPersistence(args)
    await runCommand(() => result.current.persistPublish())

    expect(result.current.status).toEqual({ kind: 'saving' })
    expect(legs.publish.caller.mock.calls[0]?.[0]).toEqual({
      id: 'e1',
      body: body('x'),
      expectedClientRevisionToken: 'tok-1',
      publishedAt: new Date('2099-06-01T12:00').toISOString(),
    })

    await settleLeg(legs.publish.shift(), savedPayload({ status: 'published' }))
    expect(args.notifications.markMetaPublished).toHaveBeenCalledTimes(1)
    expect(result.current.previewBanner).toEqual({ kind: 'published', slug: 's' })
    expect(result.current.publishedRevision).not.toBeNull()

    const nextArgs: Args = { ...args, draft: { ...args.draft, meta: { ...baseMeta, publishedAt: '' } } }
    rerender({ args: nextArgs })
    await runCommand(() => result.current.persistSave())
    expect(args.mutations.buildUpsertMetaPayload).toHaveBeenLastCalledWith({
      meta: nextArgs.draft.meta,
      id: 'e1',
      publishedAt: null,
    })
  })

  it('reverts the optimistic server publishedAt when the publish leg fails (V3-07)', async () => {
    const detail = makeDetail(body('x'))
    detail.entity = { ...detail.entity, publishedAt: '2026-01-01T00:00:00.000Z' }
    const { args, legs } = makeArgs({
      detail,
      draft: {
        meta: { ...baseMeta, published: true, publishedAt: '2099-06-01T12:00' },
        body: body('x'),
      },
    })
    const { result, rerender } = renderPersistence(args)
    await runCommand(() => result.current.persistPublish())
    await failLeg(legs.publish.shift(), new Error('boom'))
    expect(result.current.status).toEqual({ kind: 'error', message: 'boom' })

    const nextArgs: Args = {
      ...args,
      draft: { ...args.draft, meta: { ...baseMeta, published: true, publishedAt: '' } },
    }
    rerender({ args: nextArgs })
    await runCommand(() => result.current.persistSave())
    expect(args.mutations.buildUpsertMetaPayload).toHaveBeenLastCalledWith({
      meta: nextArgs.draft.meta,
      id: 'e1',
      publishedAt: undefined,
    })
  })

  it('persistUnpublish fires the unpublish leg and reports the saved entity', async () => {
    const { args, legs } = makeArgs({ detail: makeDetail() })
    const { result } = renderPersistence(args)
    await runCommand(() => result.current.persistUnpublish())

    expect(result.current.status).toEqual({ kind: 'saving' })
    expect(legs.unpublish.caller).toHaveBeenCalledTimes(1)

    await settleLeg(legs.unpublish.shift(), savedEntity())
    expect(result.current.status).toEqual({ kind: 'saved', at: testFixture<Date>(expect.any(Date)) })
    expect(args.notifications.applyServerMeta).toHaveBeenCalledWith({ ...baseMeta, slug: 's' })
  })
})

describe('ui/admin/editor-shell/useEditorPersistence — create path', () => {
  it('persists a create as meta then body, migrates the draft key, then navigates', async () => {
    const createdBody = body('created body')
    const { args, legs, migrateToEditKey, navigate } = makeArgs({
      draft: { meta: { ...baseMeta, title: 'new post' }, body: createdBody },
    })
    const { result } = renderPersistence(args)
    await act(async () => {
      const creation = result.current.persistCreate()
      await settleMicrotasks()
      legs.upsertMeta.shift().resolve(savedEntity({ id: 'e9' }))
      await settleMicrotasks()
      legs.directSave.shift().resolve(savedPayload({ id: 'rev-9', clientRevisionToken: 'tok-9', body: createdBody }))
      await creation
      await settleMicrotasks()
    })

    expect(legs.upsertMeta.caller).toHaveBeenCalledTimes(1)
    expect(legs.directSave.caller).toHaveBeenCalledTimes(1)
    expect(args.mutations.buildUpsertMetaPayload).toHaveBeenCalledWith({
      meta: args.draft.meta,
      publishedAt: undefined,
    })
    expect(legs.directSave.caller.mock.calls[0]?.[0]).toEqual({
      id: 'e9',
      body: createdBody,
      expectedClientRevisionToken: null,
    })
    expect(migrateToEditKey).toHaveBeenCalledWith('e9', 'tok-9', createdBody)
    expect(navigate).toHaveBeenCalledWith('/edit/e9', { replace: true })
    expect(legs.upsertMeta.caller.mock.invocationCallOrder[0]).toBeLessThan(
      legs.directSave.caller.mock.invocationCallOrder[0],
    )
    expect(legs.directSave.caller.mock.invocationCallOrder[0]).toBeLessThan(
      migrateToEditKey.mock.invocationCallOrder[0],
    )
    expect(migrateToEditKey.mock.invocationCallOrder[0]).toBeLessThan(navigate.mock.invocationCallOrder[0])
    expect(result.current.status).toEqual({ kind: 'saved', at: testFixture<Date>(expect.any(Date)) })
    expect(result.current.expectedToken).toBe('tok-9')
    expect(result.current.latestRevision).toEqual(
      makeRevision({ id: 'rev-9', clientRevisionToken: 'tok-9', body: createdBody }),
    )
    expect(result.current.displaySaveAtMs).toBe(Date.parse('2026-07-10T00:00:00.000Z'))
    expect(result.current.isCreating).toBe(false)
  })

  it('changing the body and advancing the timers issues no save', async () => {
    const { args, legs } = makeArgs()
    const hook = renderPersistence(args)
    editBodyTo(hook.rerender, args, body('user edit'))
    await advanceAutosaveTick()
    expect(legs.directSave.caller).not.toHaveBeenCalled()
    expect(legs.saveDraft.caller).not.toHaveBeenCalled()
    expect(legs.upsertMeta.caller).not.toHaveBeenCalled()
  })

  it('navigates and notes the conflict when the create body leg conflicts', async () => {
    const { args, legs, migrateToEditKey, navigate } = makeArgs({
      draft: { meta: { ...baseMeta, title: 'new post' }, body: body('created body') },
    })
    const { result } = renderPersistence(args)
    await act(async () => {
      const creation = result.current.persistCreate()
      await settleMicrotasks()
      legs.upsertMeta.shift().resolve(savedEntity({ id: 'e9' }))
      await settleMicrotasks()
      legs.directSave.shift().resolve(conflictPayload())
      await creation
      await settleMicrotasks()
    })

    expect(migrateToEditKey).not.toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith('/edit/e9', { replace: true })
    expect(result.current.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })
    expect(result.current.isCreating).toBe(false)
  })
})

describe('ui/admin/editor-shell/useEditorPersistence — autosave and manual save racing', () => {
  it('an autosave flush and a manual save racing on the same body', async () => {
    const racedBody = body('raced text')
    const { args, legs } = makeArgs({
      detail: makeDetail(body('old text')),
      draft: { body: body('old text') },
    })
    const { result, rerender } = renderPersistence(args)
    editBodyTo(rerender, args, racedBody)
    await advanceAutosaveTick()
    expect(legs.directSave.caller).toHaveBeenCalledTimes(1)

    await runCommand(() => result.current.persistSave())
    expect(legs.upsertMeta.caller).toHaveBeenCalledTimes(1)
    expect(legs.saveDraft.caller).toHaveBeenCalledTimes(1)

    await settleLeg(
      legs.directSave.shift(),
      savedPayload({ id: 'rev-2', revisionNo: 2, clientRevisionToken: 'tok-2', body: racedBody }),
    )
    expect(result.current.previewBanner).toBeNull()
    expect(result.current.expectedToken).toBe('tok-2')

    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    expect(result.current.previewBanner).toEqual({ kind: 'draft', slug: 's' })

    await settleLeg(
      legs.saveDraft.shift(),
      savedPayload({ id: 'rev-3', revisionNo: 3, clientRevisionToken: 'tok-3', body: racedBody }),
    )
    expect(result.current.previewBanner).toEqual({ kind: 'draft', slug: 's' })
    expect(result.current.status).toEqual({ kind: 'saved', at: testFixture<Date>(expect.any(Date)) })
    expect(result.current.expectedToken).toBe('tok-3')

    await advanceAutosaveTick()
    expect(legs.directSave.caller).toHaveBeenCalledTimes(1)
  })

  it('an autosave flush conflicting while a manual save is in flight', async () => {
    const racedBody = body('raced text')
    const { args, legs } = makeArgs({
      detail: makeDetail(body('old text')),
      draft: { body: body('old text') },
    })
    const { result, rerender } = renderPersistence(args)
    editBodyTo(rerender, args, racedBody)
    await advanceAutosaveTick()

    await runCommand(() => result.current.persistSave())
    expect(legs.upsertMeta.caller).toHaveBeenCalledTimes(1)
    expect(legs.saveDraft.caller).toHaveBeenCalledTimes(1)

    await settleLeg(legs.directSave.shift(), conflictPayload())
    expect(result.current.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })
    expect(result.current.previewBanner).toBeNull()

    await settleLeg(
      legs.saveDraft.shift(),
      savedPayload({ id: 'rev-2', revisionNo: 2, clientRevisionToken: 'tok-2', body: racedBody }),
    )
    expect(result.current.status).toEqual({ kind: 'saved', at: testFixture<Date>(expect.any(Date)) })
    expect(result.current.expectedToken).toBe('tok-2')

    await settleLeg(legs.upsertMeta.shift(), savedEntity())
    expect(result.current.previewBanner).toBeNull()

    const laterBody = body('post-race edit')
    editBodyTo(rerender, args, laterBody)
    await advanceAutosaveTick()
    expect(legs.directSave.caller).toHaveBeenCalledTimes(2)
    expect(legs.directSave.caller.mock.calls.at(-1)?.[0]).toEqual({
      id: 'e1',
      body: laterBody,
      expectedClientRevisionToken: 'tok-2',
    })
  })
})
