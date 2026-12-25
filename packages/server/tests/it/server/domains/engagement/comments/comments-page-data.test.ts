import type { CommentsPipelinePorts } from '@kobato/server/http/pipelines/comments'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { seedMetric } from '@kobato/server/tests/utils/db'
import { regularSession } from '@kobato/server/tests/utils/session'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { describe, expect, it, vi } from 'vitest'

const { loadCommentsAndItems, loadDetailPageCritical } = await import('@kobato/server/http/pipelines/comments')

const POST_TIMING = { type: 'post' as const, ownerId: 1 }
const POST_EMPTY = { type: 'post' as const, ownerId: 2 }
const POST_ONE_UPSERT = { type: 'post' as const, ownerId: 3 }

const db = drizzle.mock()

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

describe('services/comments/page-data — comments/critical split', () => {
  it('loadComments + countEntityLikes + loadSidebarData + fingerprint are all in flight before any of them resolves', async () => {
    type LoadCommentsResult = Awaited<ReturnType<NonNullable<CommentsPipelinePorts['loadComments']>>>
    type SidebarResult = Awaited<ReturnType<NonNullable<CommentsPipelinePorts['loadSidebarData']>>>
    const commentsGate = deferred<LoadCommentsResult>()
    const likesGate = deferred<number>()
    const sidebarGate = deferred<SidebarResult>()
    const fingerprintGate = deferred<string>()

    const loadComments = vi.fn<NonNullable<CommentsPipelinePorts['loadComments']>>(() => commentsGate.promise)
    const countEntityLikes = vi.fn<NonNullable<CommentsPipelinePorts['countEntityLikes']>>(() => likesGate.promise)
    const loadSidebarData = vi.fn<NonNullable<CommentsPipelinePorts['loadSidebarData']>>(() => sidebarGate.promise)
    const commentThreadFingerprint = vi.fn<NonNullable<CommentsPipelinePorts['commentThreadFingerprint']>>(
      () => fingerprintGate.promise,
    )
    const ensureMetric = vi.fn<NonNullable<CommentsPipelinePorts['ensureMetric']>>(async () => seedMetric())
    const ports: CommentsPipelinePorts = {
      loadComments,
      countEntityLikes,
      loadSidebarData,
      commentThreadFingerprint,
      ensureMetric,
    }

    const session = regularSession()
    const loaders = Promise.all([
      loadCommentsAndItems(db, session, POST_TIMING, TEST_BLOG_SETTINGS_BUNDLE, ports),
      loadDetailPageCritical(db, session, POST_TIMING, TEST_BLOG_SETTINGS_BUNDLE, ports),
    ])

    await vi.waitFor(() => {
      expect(loadComments).toHaveBeenCalledTimes(1)
      expect(countEntityLikes).toHaveBeenCalledTimes(1)
      expect(loadSidebarData).toHaveBeenCalledTimes(1)
      expect(commentThreadFingerprint).toHaveBeenCalledTimes(1)
    })

    commentsGate.resolve({ count: 0, roots_count: 0, comments: [] })
    likesGate.resolve(0)
    sidebarGate.resolve({ admin: false, recentComments: [] })
    fingerprintGate.resolve('comments-fingerprint')

    const [{ commentItems }, critical] = await loaders

    expect(commentItems).toEqual([])
    expect(critical.likes).toBe(0)
    expect(critical.commentsFingerprint).toBe('comments-fingerprint')
  })

  it('skips parseComments entirely when there are zero comments (short-circuit)', async () => {
    const loadComments = vi.fn<NonNullable<CommentsPipelinePorts['loadComments']>>(async () => ({
      count: 0,
      roots_count: 0,
      comments: [],
    }))
    const parseComments = vi.fn<NonNullable<CommentsPipelinePorts['parseComments']>>(async () => [])
    const { commentItems } = await loadCommentsAndItems(db, regularSession(), POST_EMPTY, TEST_BLOG_SETTINGS_BUNDLE, {
      loadComments,
      parseComments,
    })

    expect(commentItems).toEqual([])
    expect(parseComments).not.toHaveBeenCalled()
  })

  it('ensures the page row once, then loads comments without a second upsert', async () => {
    const ensureMetric = vi.fn<NonNullable<CommentsPipelinePorts['ensureMetric']>>(async () => seedMetric())
    const loadComments = vi.fn<NonNullable<CommentsPipelinePorts['loadComments']>>(async () => ({
      count: 0,
      roots_count: 0,
      comments: [],
    }))
    const countEntityLikes = vi.fn<NonNullable<CommentsPipelinePorts['countEntityLikes']>>(async () => 0)
    const loadSidebarData = vi.fn<NonNullable<CommentsPipelinePorts['loadSidebarData']>>(async () => ({
      admin: false,
      recentComments: [],
    }))
    const commentThreadFingerprint = vi.fn<NonNullable<CommentsPipelinePorts['commentThreadFingerprint']>>(
      async () => 'fp',
    )
    const ports: CommentsPipelinePorts = {
      ensureMetric,
      loadComments,
      countEntityLikes,
      loadSidebarData,
      commentThreadFingerprint,
    }
    const session = regularSession()

    await loadDetailPageCritical(db, session, POST_ONE_UPSERT, TEST_BLOG_SETTINGS_BUNDLE, ports)
    await loadCommentsAndItems(db, session, POST_ONE_UPSERT, TEST_BLOG_SETTINGS_BUNDLE, ports)

    expect(ensureMetric).toHaveBeenCalledTimes(1)
    expect(loadComments).toHaveBeenCalledWith(db, session, POST_ONE_UPSERT, 0, {
      ensurePage: false,
      settings: TEST_BLOG_SETTINGS_BUNDLE,
    })
  })
})
