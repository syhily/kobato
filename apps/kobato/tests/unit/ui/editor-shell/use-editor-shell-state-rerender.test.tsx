// @vitest-environment happy-dom

import type { AdminRevisionDto, SaveBodyOutput } from '@kobato/api/contracts/admin/revision'
import type { ReactNode } from 'react'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { emptyLexicalBody, lexicalBodyWith, lexicalParagraph } from '@kobato/document/tests/utils/lexical'
import { stubMatchMedia } from '@kobato/sdk/tests/utils/stub-match-media'
import { FakeBroadcastChannel } from '@kobato/test/fake-broadcast-channel'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { deferredQueue, settleMicrotasks } from '@tests/utils/deferred-promise'
import { flushDraftStorage, resetDraftDb, seedDraft } from '@tests/utils/draft-db'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditorShellDetail, EntityLike, UseEditorShellStateArgs } from '@/ui/editor-shell/editor-shell-types'

import { DRAFT_STORAGE_VERSION } from '@/ui/editor-shell/drafts/draft-store'
import { useEditorShellState } from '@/ui/editor-shell/use-editor-shell-state'

interface Meta {
  title: string
  slug: string
  published: boolean
  publishedAt: string
}

const emptyMeta: Meta = { title: '', slug: '', published: false, publishedAt: '' }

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

function makeCreateArgs(): UseEditorShellStateArgs<Meta, EntityLike> {
  return {
    mode: 'create' as const,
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

function makeEditArgs(): UseEditorShellStateArgs<Meta, EntityLike> {
  const detail: EditorShellDetail<EntityLike> = {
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
    ...makeCreateArgs(),
    mode: 'edit' as const,
    detail,
  }
}

function makeEditArgsWithBaseline(): UseEditorShellStateArgs<Meta, EntityLike> {
  const args = makeEditArgs()
  return {
    ...args,
    detail: {
      entity: { id: 'post-1', slug: 'hello-world', updatedAt: '2026-07-01T00:00:00.000Z', publishedAt: null },
      latestRevision: makeRevision({ body: emptyLexicalBody(), clientRevisionToken: 'tok-1' }),
      publishedRevision: null,
    },
  }
}

interface ShellHarness {
  result: { current: ReturnType<typeof useEditorShellState<Meta, EntityLike>> }
  rerender: (props: { args: UseEditorShellStateArgs<Meta, EntityLike> }) => void
}

function renderShell(args: UseEditorShellStateArgs<Meta, EntityLike>): ShellHarness {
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
  return { result: harness.result, rerender: harness.rerender }
}

beforeEach(async () => {
  await resetDraftDb()
  vi.useFakeTimers()
  stubMatchMedia()
  FakeBroadcastChannel.instances.length = 0
  vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel)
})

describe('ui/admin/editor-shell/useEditorShellState — client re-renders', () => {
  it('create mode survives re-renders with a referentially stable initialBody', () => {
    const args = makeCreateArgs()
    const { result, rerender } = renderShell(args)
    const firstBody = result.current.initialBody
    rerender({ args })
    rerender({ args })
    expect(result.current.initialBody).toBe(firstBody)
    expect(result.current.dialog.conflict).toBeNull()
  })

  it('edit mode with zero revisions survives re-renders with a referentially stable initialBody', () => {
    const args = makeEditArgs()
    const { result, rerender } = renderShell(args)
    const firstBody = result.current.initialBody
    rerender({ args })
    rerender({ args })
    expect(result.current.initialBody).toBe(firstBody)
    expect(result.current.dialog.conflict).toBeNull()
  })
})

describe('ui/admin/editor-shell/useEditorShellState — adoptLocalDraft (V3-04)', () => {
  it('advances the autosave baseline after adopting a local draft so the next tick does not re-send it', async () => {
    const localBody = lexicalBodyWith([lexicalParagraph('local draft')])
    const directSave = deferredQueue<SaveBodyOutput>()
    const args = { ...makeEditArgsWithBaseline(), directSaveDraft: directSave.caller }
    await seedDraft({
      key: 'test-post:post-1:tok-1',
      type: 'post-edit',
      body: localBody,
      savedAt: 123,
      version: DRAFT_STORAGE_VERSION,
    })
    const { result } = renderShell(args)
    await flushDraftStorage()

    expect(result.current.dialog.conflict).toEqual({ localBody, localSavedAt: 123 })

    await act(async () => {
      const adoption = result.current.dialog.adoptLocalDraft()
      directSave.shift().resolve({ status: 'saved', revision: makeRevision({ id: 'rev-2', body: localBody }) })
      await adoption
      await settleMicrotasks()
    })

    expect(directSave.caller.mock.calls[0]?.[0]).toEqual({
      id: 'post-1',
      body: localBody,
      expectedClientRevisionToken: 'tok-1',
      force: true,
    })
    expect(result.current.body).toEqual(localBody)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    expect(directSave.caller).toHaveBeenCalledTimes(1)
  })
})
