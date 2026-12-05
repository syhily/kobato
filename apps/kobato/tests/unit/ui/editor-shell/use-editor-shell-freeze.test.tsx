// @vitest-environment happy-dom

import type { AdminRevisionDto, SaveBodyOutput } from '@kobato/api/contracts/admin/revision'
import type { ReactNode } from 'react'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { emptyLexicalBody, lexicalBodyWith, lexicalParagraph } from '@kobato/document/tests/utils/lexical'
import { stubMatchMedia } from '@kobato/sdk/tests/utils/stub-match-media'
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
import { resetDraftDb } from '@tests/utils/draft-db'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { EntityLike, UseEditorShellStateArgs } from '@/ui/editor-shell/editor-shell-types'

import { useEditorShellState } from '@/ui/editor-shell/use-editor-shell-state'

interface Meta {
  title: string
  slug: string
  published: boolean
  publishedAt: string
}

const emptyMeta: Meta = { title: '', slug: '', published: false, publishedAt: '' }

type Entity = EntityLike

interface FreezeLegs {
  upsertMeta: DeferredQueue<Entity>
  saveDraft: DeferredQueue<SaveBodyOutput>
  directSave: DeferredQueue<SaveBodyOutput>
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

function conflictPayload(): SaveBodyOutput {
  return { status: 'conflict', latest: makeRevision(), expectedToken: 'tok-server' }
}

function makeEditArgs(): UseEditorShellStateArgs<Meta, EntityLike> {
  const detail = {
    entity: {
      id: 'post-1',
      slug: 'hello-world',
      updatedAt: '2026-07-01T00:00:00.000Z',
      publishedAt: null,
    },
    latestRevision: null,
    publishedRevision: null,
  }
  return {
    mode: 'edit' as const,
    detail,
    emptyMeta,
    metaDraftFromEntity: vi.fn((e: EntityLike) => ({
      title: '',
      slug: e.slug,
      published: false,
      publishedAt: '',
    })),
    metaDraftsEqual: vi.fn((a: Meta, b: Meta) => a.title === b.title && a.slug === b.slug),
    localDraftConfig: {
      keyPrefix: 'test-post:',
      broadcastName: 'test-post-broadcast',
      editType: 'post-edit',
      bodySchema: lexicalEditorStateSchema,
    },
    createDraftConfig: {
      keyPrefix: 'test-post-new',
      sessionKey: 'test-post-new-session',
      broadcastName: 'test-post-new-broadcast',
      createType: 'post-create',
      editType: 'post-edit',
      editKeyPrefix: 'test-post:',
      bodySchema: lexicalEditorStateSchema,
    },
    upsertMetaFn: vi.fn(),
    saveDraftFn: vi.fn(),
    publishFn: vi.fn(),
    unpublishFn: vi.fn(),
    buildUpsertMetaPayload: vi.fn(),
    directSaveDraft: vi.fn(),
    editPath: (id: string) => `/admin/posts/${id}/edit`,
    navigate: vi.fn(),
  }
}

function makeFreezeHarness(): {
  legs: FreezeLegs
  result: { current: ReturnType<typeof useEditorShellState<Meta, EntityLike>> }
} {
  const legs: FreezeLegs = {
    upsertMeta: deferredQueue<Entity>(),
    saveDraft: deferredQueue<SaveBodyOutput>(),
    directSave: deferredQueue<SaveBodyOutput>(),
  }
  const args = {
    ...makeEditArgs(),
    upsertMetaFn: legs.upsertMeta.caller,
    saveDraftFn: legs.saveDraft.caller,
    directSaveDraft: legs.directSave.caller,
  }
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const harness = renderHook(
    (props: { args: UseEditorShellStateArgs<Meta, EntityLike> }) => useEditorShellState<Meta, EntityLike>(props.args),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{wrapWithI18n(children)}</QueryClientProvider>
      ),
      initialProps: { args },
    },
  )
  return { legs, result: harness.result }
}

async function settleLeg<T>(leg: Deferred<T>, value: T): Promise<void> {
  await act(async () => {
    leg.resolve(value)
    await settleMicrotasks()
  })
}

async function advanceAutosaveTick(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5_000)
  })
}

beforeEach(async () => {
  await resetDraftDb()
  vi.useFakeTimers()
  stubMatchMedia()
  FakeBroadcastChannel.instances.length = 0
  vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel)
})

describe('ui/admin/editor-shell/useEditorShellState — merged autosave freeze', () => {
  it('freezes on a server revision conflict and unfreezes on the next clean save', async () => {
    const { legs, result } = makeFreezeHarness()
    const editedBody = lexicalBodyWith([lexicalParagraph('edited body')])
    act(() => result.current.setBody(editedBody))
    await runCommand(() => result.current.toolbar.persistSave())

    await settleLeg(legs.saveDraft.shift(), conflictPayload())
    expect(result.current.sidebar.saveStatus).toEqual({ kind: 'conflict' })
    await settleLeg(legs.upsertMeta.shift(), {
      id: 'post-1',
      slug: 'hello-world',
      updatedAt: '2026-07-10T00:00:00.000Z',
      publishedAt: null,
    })
    expect(result.current.sidebar.saveStatus).toEqual({ kind: 'conflict' })

    await advanceAutosaveTick()
    expect(legs.directSave.caller).not.toHaveBeenCalled()

    await runCommand(() => result.current.toolbar.persistSave())
    await settleLeg(legs.saveDraft.shift(), {
      status: 'saved',
      revision: makeRevision({ id: 'rev-2', revisionNo: 2, clientRevisionToken: 'tok-2', body: editedBody }),
    })
    await settleLeg(legs.upsertMeta.shift(), {
      id: 'post-1',
      slug: 'hello-world',
      updatedAt: '2026-07-10T00:00:00.000Z',
      publishedAt: null,
    })
    expect(result.current.sidebar.expectedToken).toBe('tok-2')

    const nextBody = lexicalBodyWith([lexicalParagraph('post-conflict edit')])
    act(() => result.current.setBody(nextBody))
    await advanceAutosaveTick()
    expect(legs.directSave.caller).toHaveBeenCalledTimes(1)
    expect(legs.directSave.caller.mock.calls.at(-1)?.[0]).toMatchObject({
      expectedClientRevisionToken: 'tok-2',
    })
  })

  it('keeps autosave frozen when a later save conflicts again (no clean save in between)', async () => {
    const { legs, result } = makeFreezeHarness()
    act(() => result.current.setBody(lexicalBodyWith([lexicalParagraph('edited body')])))
    await runCommand(() => result.current.toolbar.persistSave())
    await settleLeg(legs.saveDraft.shift(), conflictPayload())
    await settleLeg(legs.upsertMeta.shift(), {
      id: 'post-1',
      slug: 'hello-world',
      updatedAt: '2026-07-10T00:00:00.000Z',
      publishedAt: null,
    })

    await runCommand(() => result.current.toolbar.persistSave())
    await settleLeg(legs.saveDraft.shift(), conflictPayload())
    await settleLeg(legs.upsertMeta.shift(), {
      id: 'post-1',
      slug: 'hello-world',
      updatedAt: '2026-07-10T00:00:00.000Z',
      publishedAt: null,
    })
    expect(result.current.sidebar.saveStatus).toEqual({ kind: 'conflict' })

    await advanceAutosaveTick()
    expect(legs.directSave.caller).not.toHaveBeenCalled()
  })
})
