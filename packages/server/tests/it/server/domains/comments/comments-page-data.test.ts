import type { Database } from '@kobato/db/sqlite/database'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/base/tests/utils/blog-settings'
import { seedMetric } from '@kobato/server/tests/utils/db'
import { regularSession } from '@kobato/server/tests/utils/session'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const commentShared = await import('@kobato/server/domains/comments/services/shared')
const commentPublicQuery = await import('@kobato/server/domains/comments/services/public-query')
const likes = await import('@kobato/server/domains/comments/services/likes')
const sidebar = await import('@kobato/server/http/loaders/sidebar')

const ensureCommentPage = vi.spyOn(commentShared, 'ensureCommentPage').mockImplementation(async () => seedMetric())
const loadCommentsSpy = vi.spyOn(commentPublicQuery, 'loadComments')
vi.spyOn(commentPublicQuery, 'parseComments').mockImplementation(async () => [])
const commentThreadFingerprint = vi
  .spyOn(commentPublicQuery, 'commentThreadFingerprint')
  .mockImplementation(async () => 'comments-fingerprint')
const queryLikes = vi.spyOn(likes, 'queryLikes')
vi.spyOn(likes, 'startLikeTokenSweep')
const loadSidebarData = vi.spyOn(sidebar, 'loadSidebarData')
const { loadCommentsAndItems, loadDetailPageCritical } = await import('@kobato/server/http/loaders/comments')

afterAll(() => {
  vi.restoreAllMocks()
})

const POST_TIMING = { type: 'post' as const, ownerId: 1 }
const POST_EMPTY = { type: 'post' as const, ownerId: 2 }
const POST_ONE_UPSERT = { type: 'post' as const, ownerId: 3 }

const mockDb = {} as Database

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

beforeEach(() => {
  vi.clearAllMocks()
  ensureCommentPage.mockResolvedValue(seedMetric())
})

describe('services/comments/page-data — comments/critical split', () => {
  it('loadComments + queryLikes + loadSidebarData + fingerprint are all in flight before any of them resolves', async () => {
    const commentsGate = deferred<Awaited<ReturnType<typeof commentPublicQuery.loadComments>>>()
    const likesGate = deferred<number>()
    const sidebarGate = deferred<Awaited<ReturnType<typeof sidebar.loadSidebarData>>>()
    const fingerprintGate = deferred<string>()
    loadCommentsSpy.mockImplementation(() => commentsGate.promise)
    queryLikes.mockImplementation(() => likesGate.promise)
    loadSidebarData.mockImplementation(() => sidebarGate.promise)
    commentThreadFingerprint.mockImplementation(() => fingerprintGate.promise)

    const loaders = Promise.all([
      loadCommentsAndItems(mockDb, regularSession(), POST_TIMING),
      loadDetailPageCritical(mockDb, regularSession(), POST_TIMING, TEST_BLOG_SETTINGS_BUNDLE),
    ])

    await vi.waitFor(() => {
      expect(loadCommentsSpy).toHaveBeenCalledOnce()
      expect(queryLikes).toHaveBeenCalledOnce()
      expect(loadSidebarData).toHaveBeenCalledOnce()
      expect(commentThreadFingerprint).toHaveBeenCalledOnce()
    })

    commentsGate.resolve({ count: 0, roots_count: 0, comments: [] })
    likesGate.resolve(0)
    sidebarGate.resolve({
      recentPosts: [],
      recentComments: [],
      pendingComments: [],
      tags: [],
      isAdmin: false,
    } as unknown as Awaited<ReturnType<typeof sidebar.loadSidebarData>>)
    fingerprintGate.resolve('comments-fingerprint')

    const [{ commentItems }, critical] = await loaders

    expect(commentItems).toEqual([])
    expect(critical.likes).toBe(0)
    expect(critical.commentsFingerprint).toBe('comments-fingerprint')
  })

  it('skips parseComments entirely when there are zero comments (short-circuit)', async () => {
    loadCommentsSpy.mockResolvedValue({
      count: 0,
      roots_count: 0,
      comments: [],
    })

    const { commentItems } = await loadCommentsAndItems(mockDb, regularSession(), POST_EMPTY)

    expect(commentItems).toEqual([])
    expect(commentPublicQuery.parseComments).not.toHaveBeenCalled()
  })

  it('ensures the page row once, then loads comments without a second upsert', async () => {
    loadCommentsSpy.mockResolvedValue({
      count: 0,
      roots_count: 0,
      comments: [],
    })
    queryLikes.mockResolvedValue(0)
    loadSidebarData.mockResolvedValue({
      recentPosts: [],
      recentComments: [],
      pendingComments: [],
      tags: [],
      isAdmin: false,
    } as unknown as Awaited<ReturnType<typeof sidebar.loadSidebarData>>)
    const session = regularSession()

    await loadDetailPageCritical(mockDb, session, POST_ONE_UPSERT, TEST_BLOG_SETTINGS_BUNDLE)
    await loadCommentsAndItems(mockDb, session, POST_ONE_UPSERT)

    expect(ensureCommentPage).toHaveBeenCalledOnce()
    expect(commentPublicQuery.loadComments).toHaveBeenCalledWith(mockDb, session, POST_ONE_UPSERT, 0, {
      ensurePage: false,
    })
  })
})
