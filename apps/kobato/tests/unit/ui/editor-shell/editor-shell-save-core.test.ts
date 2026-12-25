import type { AdminRevisionDto, SaveBodyOutput } from '@kobato/api/contracts/admin/revision'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { EMPTY_LEXICAL_EDITOR_STATE } from '@kobato/api/floor/lexical/schema'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { emptyLexicalBody, lexicalBodyWith, lexicalParagraph } from '@kobato/document/tests/utils/lexical'
import { describe, expect, it, vi } from 'vitest'

import type { EditorSaveNotifications } from '@/ui/editor-shell/editor-shell-save-core'
import type { EditorShellDetail, EditorShellStatus, EntityLike } from '@/ui/editor-shell/editor-shell-types'

import { createEditorSaveCore } from '@/ui/editor-shell/editor-shell-save-core'

interface Meta {
  title: string
  slug: string
  published: boolean
  publishedAt: string
}

type Entity = EntityLike

const baseMeta: Meta = { title: 't', slug: 's', published: false, publishedAt: '' }
const NOW_MS = Date.parse('2026-07-10T12:00:00.000Z')
const NOW = new Date(NOW_MS)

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

function makeCore(
  detail?: EditorShellDetail<Entity>,
  notificationsOverrides: Partial<EditorSaveNotifications<Meta>> = {},
) {
  const notifications: EditorSaveNotifications<Meta> = {
    applyServerMeta: vi.fn<(meta: Meta) => void>(),
    markMetaPublished: vi.fn<() => void>(),
    ...notificationsOverrides,
  }
  const advanceAutosaveBaseline = vi.fn<(body: LexicalEditorState) => void>()
  const core = createEditorSaveCore<Meta, Entity>({
    detail,
    metaDraftFromEntity: (entity: Entity) => ({ ...baseMeta, slug: entity.slug }),
    notifications,
  })
  core.bindAutosaveBaselineAdvance(advanceAutosaveBaseline)
  return { core, notifications, advanceAutosaveBaseline }
}

describe('ui/admin/editor-shell/editor-shell-save-core — initial state', () => {
  it('seeds every channel from the baseline revision when one exists', () => {
    const { core } = makeCore(makeDetail(body('server'), 'tok-0'))

    expect(core.state.expectedToken).toBe('tok-0')
    expect(core.state.lastSavedBody).toEqual(body('server'))
    expect(core.state.latestRevision).toEqual(makeRevision({ body: body('server'), clientRevisionToken: 'tok-0' }))
    expect(core.state.publishedRevision).toBeNull()
    expect(core.state.serverPublishedAtIso).toBeNull()
    expect(core.state.displaySaveAtMs).toBe(Date.parse('2026-07-10T00:00:00.000Z'))
    expect(core.state.status).toEqual({ kind: 'idle' })
    expect(core.state.banner).toBeNull()
    expect(core.state.isCreating).toBe(false)
    expect(core.state.serverConflicted).toBe(false)
  })

  it('falls back to the entity updatedAt when the detail holds no revisions', () => {
    const { core } = makeCore(makeDetail())
    expect(core.state.expectedToken).toBeNull()
    expect(core.state.lastSavedBody).toEqual(EMPTY_LEXICAL_EDITOR_STATE)
    expect(core.state.displaySaveAtMs).toBe(Date.parse('2026-07-01T00:00:00.000Z'))
  })

  it('seeds a null channel set in create mode', () => {
    const { core } = makeCore()
    expect(core.state.expectedToken).toBeNull()
    expect(core.state.latestRevision).toBeNull()
    expect(core.state.publishedRevision).toBeNull()
    expect(core.state.serverPublishedAtIso).toBeNull()
    expect(core.state.displaySaveAtMs).toBeNull()
  })

  it('seeds the server publishedAt from the entity', () => {
    const detail = makeDetail()
    detail.entity = { ...detail.entity, publishedAt: '2026-01-01T00:00:00.000Z' }
    const { core } = makeCore(detail)
    expect(core.state.serverPublishedAtIso).toBe('2026-01-01T00:00:00.000Z')
  })
})

describe('ui/admin/editor-shell/editor-shell-save-core — subscribe', () => {
  it('emits a fresh status snapshot to subscribers on every transition', () => {
    const { core } = makeCore(makeDetail())
    const seen: EditorShellStatus[] = []
    core.subscribe((state) => seen.push(state.status))

    core.beginSave()
    core.dismissBanner()

    expect(seen).toEqual([{ kind: 'saving' }, { kind: 'saving' }])
    expect(core.state.status).toEqual({ kind: 'saving' })
  })

  it('stops emitting after the disposer runs', () => {
    const { core } = makeCore(makeDetail())
    const seen: EditorShellStatus[] = []
    const dispose = core.subscribe((state) => seen.push(state.status))

    core.beginSave()
    dispose()
    core.dismissBanner()

    expect(seen).toEqual([{ kind: 'saving' }])
  })
})

describe('ui/admin/editor-shell/editor-shell-save-core — beginDraftSave', () => {
  it('flips the status to saving and plans publishedAt from the picker value', () => {
    const { core } = makeCore(makeDetail())
    const plan = core.beginDraftSave({
      pickerPublishedAt: '2025-01-01T00:00',
      body: emptyLexicalBody(),
      now: NOW_MS,
    })

    expect(core.state.status).toEqual({ kind: 'saving' })
    expect(plan.publishedAt).toBe(new Date('2025-01-01T00:00').toISOString())
    expect(plan.bodyDiverged).toBe(false)
  })

  it('sends null when the picker is cleared over a scheduled server value and undefined otherwise', () => {
    const scheduled = makeDetail()
    scheduled.entity = { ...scheduled.entity, publishedAt: '2099-06-01T12:00:00.000Z' }
    const scheduledCore = makeCore(scheduled).core
    expect(
      scheduledCore.beginDraftSave({ pickerPublishedAt: '', body: emptyLexicalBody(), now: NOW_MS }).publishedAt,
    ).toBeNull()

    const unscheduledCore = makeCore(makeDetail()).core
    expect(
      unscheduledCore.beginDraftSave({ pickerPublishedAt: '', body: emptyLexicalBody(), now: NOW_MS }).publishedAt,
    ).toBeUndefined()
  })

  it('plans divergence against the core-owned lastSavedBody and arms two banner legs', () => {
    const { core } = makeCore(makeDetail(body('server')))
    const first = core.beginDraftSave({ pickerPublishedAt: '', body: body('edit'), now: NOW_MS })
    expect(first.bodyDiverged).toBe(true)

    core.noteBodySaved(savedPayload({ body: body('edit'), clientRevisionToken: 'tok-2' }), NOW, 's')

    const second = core.beginDraftSave({ pickerPublishedAt: '', body: body('edit'), now: NOW_MS })
    expect(second.bodyDiverged).toBe(false)

    core.noteMetaSaved(savedEntity())
    expect(core.state.banner).toEqual({ kind: 'draft', slug: 's' })
  })

  it('advances the bound autosave baseline with the pending manual snapshot on a clean settle', () => {
    const { core, advanceAutosaveBaseline } = makeCore(makeDetail(body('server')))
    core.beginDraftSave({ pickerPublishedAt: '', body: body('edit'), now: NOW_MS })

    const verdict = core.noteBodySaved(savedPayload({ body: body('edit'), clientRevisionToken: 'tok-2' }), NOW, 's')

    expect(advanceAutosaveBaseline).toHaveBeenCalledTimes(1)
    expect(advanceAutosaveBaseline).toHaveBeenCalledWith(body('edit'))
    expect(verdict).toEqual({
      kind: 'saved',
      revision: makeRevision({ body: body('edit'), clientRevisionToken: 'tok-2' }),
      warning: undefined,
    })
    expect(core.state.lastSavedBody).toEqual(body('edit'))
    expect(core.state.expectedToken).toBe('tok-2')
  })

  it('does not advance the baseline for an autosave flush (no pending snapshot)', () => {
    const { core, advanceAutosaveBaseline } = makeCore(makeDetail(body('server')))
    const verdict = core.noteBodySaved(savedPayload({ body: body('flush') }), NOW, 's')

    expect(advanceAutosaveBaseline).not.toHaveBeenCalled()
    expect(verdict.kind).toBe('saved')
    expect(core.state.lastSavedBody).toEqual(body('flush'))
  })
})

describe('ui/admin/editor-shell/editor-shell-save-core — noteBodySaved', () => {
  it('surfaces the saved tick with the revision updatedAt', () => {
    const { core } = makeCore(makeDetail(body('server'), 'tok-0'))
    core.beginSave()
    core.noteBodySaved(
      savedPayload({ id: 'rev-2', revisionNo: 2, clientRevisionToken: 'tok-2' }, undefined),
      new Date(Date.parse('2026-07-10T18:00:00.000Z')),
      's',
    )

    expect(core.state.status).toEqual({ kind: 'saved', at: new Date(Date.parse('2026-07-10T18:00:00.000Z')) })
    expect(core.state.displaySaveAtMs).toBe(Date.parse('2026-07-10T00:00:00.000Z'))
    expect(core.state.latestRevision?.id).toBe('rev-2')
    expect(core.state.publishedRevision).toBeNull()
  })

  it('surfaces a warning instead of the saved tick and keeps it over the next entity leg', () => {
    const { core } = makeCore(makeDetail())
    core.beginDraftSave({ pickerPublishedAt: '', body: body('edit'), now: NOW_MS })
    core.noteBodySaved(savedPayload({ body: body('edit') }, '图片库同步失败。'), NOW, 's')
    expect(core.state.status).toEqual({ kind: 'warning', message: '图片库同步失败。' })

    core.noteMetaSaved(savedEntity())
    expect(core.state.status).toEqual({ kind: 'warning', message: '图片库同步失败。' })
  })

  it('moves the published revision forward when the payload is published', () => {
    const { core } = makeCore(makeDetail())
    core.noteBodySaved(savedPayload({ status: 'published', revisionNo: 3 }), NOW, 's')
    expect(core.state.publishedRevision?.revisionNo).toBe(3)
    expect(core.state.latestRevision?.status).toBe('published')
  })

  it('enters the server conflict freeze, cancels armed legs, and drops the pending snapshot', () => {
    const { core, advanceAutosaveBaseline } = makeCore(makeDetail(body('server')))
    core.beginDraftSave({ pickerPublishedAt: '', body: body('edit'), now: NOW_MS })
    const verdict = core.noteBodySaved(conflictPayload('tok-server'), NOW, 's')

    expect(verdict).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })
    expect(core.state.serverConflicted).toBe(true)
    expect(core.state.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })
    expect(core.state.expectedToken).toBe('tok-1')
    expect(advanceAutosaveBaseline).not.toHaveBeenCalled()

    core.noteMetaSaved(savedEntity())
    expect(core.state.banner).toBeNull()

    const later = core.noteBodySaved(savedPayload({ body: body('later') }), NOW, 's')
    expect(later.kind).toBe('saved')
    expect(advanceAutosaveBaseline).not.toHaveBeenCalled()
  })

  it('clears the server freeze on the next clean save', () => {
    const { core } = makeCore(makeDetail())
    core.noteBodySaved(conflictPayload(), NOW, 's')
    expect(core.state.serverConflicted).toBe(true)

    core.noteBodySaved(savedPayload({ clientRevisionToken: 'tok-2' }), NOW, 's')
    expect(core.state.serverConflicted).toBe(false)
    expect(core.state.status).toEqual({ kind: 'saved', at: NOW })
  })
})

describe('ui/admin/editor-shell/editor-shell-save-core — banner legs', () => {
  it('settles the draft banner only after both legs land', () => {
    const { core } = makeCore(makeDetail(body('server')))
    core.beginDraftSave({ pickerPublishedAt: '', body: body('edit'), now: NOW_MS })

    core.noteMetaSaved(savedEntity())
    expect(core.state.banner).toBeNull()

    core.noteBodySaved(savedPayload({ body: body('edit'), clientRevisionToken: 'tok-2' }), NOW, 'banner-slug')
    expect(core.state.banner).toEqual({ kind: 'draft', slug: 'banner-slug' })
  })

  it('re-arms the legs when a second save begins over a pending countdown', () => {
    const { core } = makeCore(makeDetail(body('server')))
    core.beginDraftSave({ pickerPublishedAt: '', body: body('edit'), now: NOW_MS })
    core.noteMetaSaved(savedEntity())

    core.beginDraftSave({ pickerPublishedAt: '', body: body('edit'), now: NOW_MS })
    core.noteMetaSaved(savedEntity())
    expect(core.state.banner).toBeNull()

    core.noteBodySaved(savedPayload({ body: body('edit') }), NOW, 's')
    expect(core.state.banner).toEqual({ kind: 'draft', slug: 's' })
  })

  it('dismisses the visible banner on the unpublish leg', () => {
    const { core } = makeCore(makeDetail())
    core.beginDraftSave({ pickerPublishedAt: '', body: emptyLexicalBody(), now: NOW_MS })
    core.noteMetaSaved(savedEntity())
    expect(core.state.banner).toEqual({ kind: 'draft', slug: 's' })

    core.noteUnpublishSaved(savedEntity())
    expect(core.state.banner).toBeNull()
  })

  it('keeps the conflict status over a later entity leg', () => {
    const { core } = makeCore(makeDetail(body('server')))
    core.beginDraftSave({ pickerPublishedAt: '', body: body('edit'), now: NOW_MS })
    core.noteBodySaved(conflictPayload('tok-server'), NOW, 's')

    core.noteMetaSaved(savedEntity())
    expect(core.state.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })
  })
})

describe('ui/admin/editor-shell/editor-shell-save-core — entity legs', () => {
  it('reports the saved entity through the mapped meta and the server facts', () => {
    const { core, notifications } = makeCore(makeDetail())
    core.noteMetaSaved(savedEntity({ slug: 'renamed', updatedAt: '2026-07-11T00:00:00.000Z' }))

    expect(notifications.applyServerMeta).toHaveBeenCalledWith({ ...baseMeta, slug: 'renamed' })
    expect(core.state.serverPublishedAtIso).toBeNull()
    expect(core.state.displaySaveAtMs).toBe(Date.parse('2026-07-11T00:00:00.000Z'))
    expect(core.state.status).toEqual({ kind: 'saved', at: testFixture<Date>(expect.any(Date)) })
  })

  it('keeps the previous save time when the entity updatedAt is not parseable', () => {
    const { core } = makeCore(makeDetail())
    core.noteMetaSaved(savedEntity({ updatedAt: 'not-a-date' }))
    expect(core.state.displaySaveAtMs).toBe(Date.parse('2026-07-01T00:00:00.000Z'))
  })
})

describe('ui/admin/editor-shell/editor-shell-save-core — publish', () => {
  it('optimistically moves the server publishedAt and marks meta published on a saved settle', () => {
    const detail = makeDetail(body('x'))
    detail.entity = { ...detail.entity, publishedAt: '2026-01-01T00:00:00.000Z' }
    const { core, notifications, advanceAutosaveBaseline } = makeCore(detail)

    const plan = core.beginPublish({
      pickerPublishedAt: '2099-06-01T12:00',
      body: body('x'),
      nowIso: '2026-07-10T12:00:00.000Z',
    })
    expect(plan.publishedAtField).toBe(new Date('2099-06-01T12:00').toISOString())
    expect(core.state.serverPublishedAtIso).toBe(new Date('2099-06-01T12:00').toISOString())

    const verdict = core.notePublishSaved(savedPayload({ status: 'published', revisionNo: 2 }), NOW, 's')

    expect(notifications.markMetaPublished).toHaveBeenCalledTimes(1)
    expect(advanceAutosaveBaseline).toHaveBeenCalledWith(body('x'))
    expect(verdict.kind).toBe('saved')
    expect(core.state.banner).toEqual({ kind: 'published', slug: 's' })
    expect(core.state.publishedRevision?.revisionNo).toBe(2)
    expect(core.state.serverPublishedAtIso).toBe(new Date('2099-06-01T12:00').toISOString())
  })

  it('uses the now fallback for the optimistic value when the picker is cleared', () => {
    const { core } = makeCore(makeDetail())
    core.beginPublish({ pickerPublishedAt: '', body: emptyLexicalBody(), nowIso: '2026-07-10T12:00:00.000Z' })
    expect(core.state.serverPublishedAtIso).toBe('2026-07-10T12:00:00.000Z')
  })

  it('does not mark meta published when the publish leg conflicts and keeps the optimistic value', () => {
    const { core, notifications } = makeCore(makeDetail())
    core.beginPublish({ pickerPublishedAt: '', body: emptyLexicalBody(), nowIso: '2026-07-10T12:00:00.000Z' })

    core.notePublishSaved(conflictPayload('tok-server'), NOW, 's')

    expect(notifications.markMetaPublished).not.toHaveBeenCalled()
    expect(core.state.serverConflicted).toBe(true)
    expect(core.state.serverPublishedAtIso).toBe('2026-07-10T12:00:00.000Z')
    expect(core.state.banner).toBeNull()
  })

  it('rolls the optimistic publishedAt back on a failed publish leg', () => {
    const detail = makeDetail(body('x'))
    detail.entity = { ...detail.entity, publishedAt: '2026-01-01T00:00:00.000Z' }
    const { core } = makeCore(detail)
    core.beginPublish({ pickerPublishedAt: '', body: body('x'), nowIso: '2026-07-10T12:00:00.000Z' })

    core.failPublish(new Error('boom'), 'fallback')

    expect(core.state.serverPublishedAtIso).toBe('2026-01-01T00:00:00.000Z')
    expect(core.state.status).toEqual({ kind: 'error', message: 'boom' })
    expect(core.state.banner).toBeNull()
  })

  it('marks meta published and surfaces the warning for a saved-with-warning publish', () => {
    const { core, notifications, advanceAutosaveBaseline } = makeCore(makeDetail(body('x')))
    core.beginPublish({ pickerPublishedAt: '', body: body('x'), nowIso: '2026-07-10T12:00:00.000Z' })

    const verdict = core.notePublishSaved(savedPayload({ status: 'published' }, '图片库同步失败。'), NOW, 's')

    expect(notifications.markMetaPublished).toHaveBeenCalledTimes(1)
    expect(advanceAutosaveBaseline).toHaveBeenCalledWith(body('x'))
    expect(verdict).toEqual({
      kind: 'saved',
      revision: makeRevision({ status: 'published' }),
      warning: '图片库同步失败。',
    })
    expect(core.state.status).toEqual({ kind: 'warning', message: '图片库同步失败。' })
    expect(core.state.banner).toEqual({ kind: 'published', slug: 's' })
    expect(core.state.publishedRevision?.status).toBe('published')
  })

  it('replaces pending draft banner legs with its own single leg', () => {
    const { core } = makeCore(makeDetail(body('server')))
    core.beginDraftSave({ pickerPublishedAt: '', body: body('edit'), now: NOW_MS })
    core.beginPublish({ pickerPublishedAt: '', body: body('edit'), nowIso: '2026-07-10T12:00:00.000Z' })

    core.noteMetaSaved(savedEntity())

    expect(core.state.banner).toEqual({ kind: 'published', slug: 's' })
  })

  it('plans no publishedAt field when the picker is cleared', () => {
    const { core } = makeCore(makeDetail())
    const plan = core.beginPublish({
      pickerPublishedAt: '',
      body: emptyLexicalBody(),
      nowIso: '2026-07-10T12:00:00.000Z',
    })
    expect(plan.publishedAtField).toBeUndefined()
  })
})

describe('ui/admin/editor-shell/editor-shell-save-core — failures', () => {
  it('reports the rejection message and drops the pending snapshot and armed legs', () => {
    const { core, advanceAutosaveBaseline } = makeCore(makeDetail(body('server')))
    core.beginDraftSave({ pickerPublishedAt: '', body: body('edit'), now: NOW_MS })

    core.failSave(new Error('boom'), 'fallback')

    expect(core.state.status).toEqual({ kind: 'error', message: 'boom' })
    expect(core.state.banner).toBeNull()
    core.noteBodySaved(savedPayload({ body: body('later') }), NOW, 's')
    expect(advanceAutosaveBaseline).not.toHaveBeenCalled()
    expect(core.state.lastSavedBody).toEqual(body('later'))
  })

  it('falls back on a non-Error rejection', () => {
    const { core } = makeCore(makeDetail())
    core.failSave('boom-string', 'fallback')
    expect(core.state.status).toEqual({ kind: 'error', message: 'fallback' })
  })

  it('noteStatusError only flips the status', () => {
    const { core } = makeCore(makeDetail())
    core.beginDraftSave({ pickerPublishedAt: '', body: emptyLexicalBody(), now: NOW_MS })
    core.noteStatusError('请先保存基本信息再发布。')

    expect(core.state.status).toEqual({ kind: 'error', message: '请先保存基本信息再发布。' })
    core.noteMetaSaved(savedEntity())
    expect(core.state.banner).toEqual({ kind: 'draft', slug: 's' })
  })
})

describe('ui/admin/editor-shell/editor-shell-save-core — autosave ticks', () => {
  it('maps saving, saved, and retrying ticks onto the owned status', () => {
    const { core } = makeCore(makeDetail())

    core.noteAutosaveStatus({ kind: 'saving' })
    expect(core.state.status).toEqual({ kind: 'saving' })

    core.noteAutosaveStatus({ kind: 'saved', at: Date.parse('2026-07-10T18:00:00.000Z') })
    expect(core.state.status).toEqual({ kind: 'saved', at: new Date(Date.parse('2026-07-10T18:00:00.000Z')) })

    core.noteAutosaveStatus({ kind: 'retrying', attempt: 1, nextAttemptAt: NOW_MS, message: '网络中断' })
    expect(core.state.status).toEqual({ kind: 'error', message: '网络中断' })
  })

  it('a saving autosave tick overwrites a warning outright', () => {
    const { core } = makeCore(makeDetail())
    core.noteBodySaved(savedPayload({}, '图片库同步失败。'), NOW, 's')
    expect(core.state.status).toEqual({ kind: 'warning', message: '图片库同步失败。' })

    core.noteAutosaveStatus({ kind: 'saving' })
    expect(core.state.status).toEqual({ kind: 'saving' })
  })

  it('a saved tick never downgrades a warning, and an idle tick is a no-op', () => {
    const { core } = makeCore(makeDetail())
    core.noteBodySaved(savedPayload({}, '图片库同步失败。'), NOW, 's')
    expect(core.state.status).toEqual({ kind: 'warning', message: '图片库同步失败。' })

    core.noteAutosaveStatus({ kind: 'saved', at: NOW_MS })
    expect(core.state.status).toEqual({ kind: 'warning', message: '图片库同步失败。' })

    core.noteAutosaveStatus({ kind: 'idle' })
    expect(core.state.status).toEqual({ kind: 'warning', message: '图片库同步失败。' })
  })
})

describe('ui/admin/editor-shell/editor-shell-save-core — create', () => {
  it('begins a create with the saving status and the planned publishedAt', () => {
    const { core } = makeCore()
    const plan = core.beginCreate({ pickerPublishedAt: '2025-01-01T00:00' })

    expect(core.state.isCreating).toBe(true)
    expect(core.state.status).toEqual({ kind: 'saving' })
    expect(plan.publishedAt).toBe(new Date('2025-01-01T00:00').toISOString())

    const cleared = makeCore().core
    expect(cleared.beginCreate({ pickerPublishedAt: '' }).publishedAt).toBeUndefined()
    expect(cleared.state.isCreating).toBe(true)
  })

  it('ends the create on every terminal body outcome', () => {
    const { core } = makeCore()
    core.beginCreate({ pickerPublishedAt: '' })
    core.noteBodySaved(savedPayload({ clientRevisionToken: 'tok-9' }), NOW, '')
    expect(core.state.isCreating).toBe(false)

    const conflicted = makeCore().core
    conflicted.beginCreate({ pickerPublishedAt: '' })
    conflicted.noteBodySaved(conflictPayload(), NOW, '')
    expect(conflicted.state.isCreating).toBe(false)
    expect(conflicted.state.status).toEqual({ kind: 'conflict', expectedToken: 'tok-server' })

    const failed = makeCore().core
    failed.beginCreate({ pickerPublishedAt: '' })
    failed.failSave(new Error('boom'), 'fallback')
    expect(failed.state.isCreating).toBe(false)
    expect(failed.state.status).toEqual({ kind: 'error', message: 'boom' })
  })
})

describe('ui/admin/editor-shell/editor-shell-save-core — adoptions and info', () => {
  it('adoptServerBody moves the saved body without touching the status', () => {
    const { core } = makeCore(makeDetail(body('server')))
    core.noteBodySaved(savedPayload({ body: body('edit') }), NOW, 's')
    core.beginSave()

    core.adoptServerBody(body('server'))
    expect(core.state.lastSavedBody).toEqual(body('server'))
    expect(core.state.status).toEqual({ kind: 'saving' })
  })

  it('noteRevisionLoaded reports the info status and dismissBanner clears the settled banner', () => {
    const { core } = makeCore(makeDetail())
    core.noteRevisionLoaded('已载入修订 #3。')
    expect(core.state.status).toEqual({ kind: 'info', message: '已载入修订 #3。' })

    core.beginDraftSave({ pickerPublishedAt: '', body: emptyLexicalBody(), now: NOW_MS })
    core.noteMetaSaved(savedEntity())
    expect(core.state.banner).toEqual({ kind: 'draft', slug: 's' })

    core.dismissBanner()
    expect(core.state.banner).toBeNull()
  })
})
