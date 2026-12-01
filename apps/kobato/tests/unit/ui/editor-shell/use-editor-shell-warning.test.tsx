// @vitest-environment happy-dom

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { renderHookWithI18n } from '@kobato/ui/tests/utils/i18n-render'
import { act } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

interface MutationSlot {
  onSuccess?: (data: unknown) => void
  onError?: (error: Error) => void
}

const slots: MutationSlot[] = []
let useMutationCalls = 0

vi.mock('@tanstack/react-query', () => ({
  useMutation: vi.fn((config: MutationSlot) => {
    slots[useMutationCalls % 4] = config
    useMutationCalls += 1
    return {
      mutate: vi.fn(),
      mutateAsync: vi.fn().mockResolvedValue(undefined),
      isPending: false,
      isError: false,
      isSuccess: false,
    }
  }),
}))

vi.mock('@/ui/editor-shell/drafts/use-autosave', () => ({
  useAutosave: vi.fn(() => ({ forceFlush: vi.fn(), setBaseline: vi.fn() })),
}))

vi.mock('@/ui/editor-shell/drafts/use-local-draft', () => ({
  useLocalDraft: vi.fn(() => ({ loadedDraft: null, clearDraft: vi.fn() })),
}))

vi.mock('@/ui/editor-shell/drafts/use-create-draft', () => ({
  useCreateDraft: vi.fn(() => ({
    sessionId: 'sess-1',
    loadedDraft: null,
    migrateToEditKey: vi.fn(),
    clearDraft: vi.fn(),
  })),
}))

vi.mock('@/ui/editor-shell/use-editor-shell-layout', () => ({
  useEditorShellLayout: vi.fn(() => ({
    metaOpen: true,
    setMetaOpen: vi.fn(),
    isLg: true,
  })),
}))

vi.mock('@/ui/editor-shell/use-editor-keyboard-shortcuts', () => ({
  useEditorKeyboardShortcuts: vi.fn(),
}))

import type { AdminRevisionDto, SaveBodyOutput } from '@kobato/api/contracts/admin/revision'

import { emptyLexicalBody } from '@kobato/inkling/tests/utils/lexical'

import type { EditorShellDetail, EntityLike, UseEditorShellStateArgs } from '@/ui/editor-shell/editor-shell-types'

import { useEditorShellState } from '@/ui/editor-shell/use-editor-shell-state'

const renderHook = renderHookWithI18n

const WARNING = '图片库同步失败，部分图片可能无法正常显示。'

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
      keyPrefix: 'test-post',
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
      editKeyPrefix: 'test-post',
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

describe('ui/admin/editor-shell/useEditorShellState — save-result warnings', () => {
  it('surfaces a saved-with-warning payload in the shell and sidebar status', () => {
    const { result } = renderHook(() => useEditorShellState<Meta, EntityLike>(makeEditArgs()))
    const payload: SaveBodyOutput = { status: 'saved', revision: makeRevision(), warning: WARNING }

    act(() => slots[1]?.onSuccess?.(payload))

    expect(result.current.sidebar.saveStatus).toEqual({ kind: 'warning', message: WARNING })
    expect(result.current.sidebar.expectedToken).toBe('tok-1')
  })

  it('does not let the concurrent meta leg clobber a body-leg warning', () => {
    const { result } = renderHook(() => useEditorShellState<Meta, EntityLike>(makeEditArgs()))
    const payload: SaveBodyOutput = { status: 'saved', revision: makeRevision(), warning: WARNING }

    act(() => slots[1]?.onSuccess?.(payload))
    act(() =>
      slots[0]?.onSuccess?.({
        id: 'post-1',
        slug: 'hello-world',
        updatedAt: '2026-07-10T00:00:00.000Z',
        publishedAt: null,
      }),
    )

    expect(result.current.sidebar.saveStatus).toEqual({ kind: 'warning', message: WARNING })
  })

  it('clears the warning on the next clean save', () => {
    const { result } = renderHook(() => useEditorShellState<Meta, EntityLike>(makeEditArgs()))
    const warned: SaveBodyOutput = { status: 'saved', revision: makeRevision(), warning: WARNING }
    const clean: SaveBodyOutput = {
      status: 'saved',
      revision: makeRevision({ id: 'rev-2', revisionNo: 2, clientRevisionToken: 'tok-2' }),
    }

    act(() => slots[1]?.onSuccess?.(warned))
    expect(result.current.sidebar.saveStatus).toEqual({ kind: 'warning', message: WARNING })

    act(() => slots[1]?.onSuccess?.(clean))
    expect(result.current.sidebar.saveStatus).toEqual({
      kind: 'saved',
      atMs: Date.parse('2026-07-10T00:00:00.000Z'),
    })
  })
})
