import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { seedMetric } from '@kobato/server/tests/utils/db'
import { regularSession } from '@kobato/server/tests/utils/session'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const commentPublicQuery = await import('@kobato/server/domains/engagement/comments/public-query')
const likes = await import('@kobato/server/domains/engagement/likes')
const sidebar = await import('@kobato/server/http/pipelines/sidebar')

const ensureMetricSpy = vi
  .spyOn(await import('@kobato/db/sqlite/operations/system/metric'), 'ensureMetric')
  .mockImplementation(async () => seedMetric())
const loadCommentsSpy = vi.spyOn(commentPublicQuery, 'loadComments')
vi.spyOn(commentPublicQuery, 'parseComments').mockImplementation(async () => [])
const commentThreadFingerprint = vi
  .spyOn(commentPublicQuery, 'commentThreadFingerprint')
  .mockImplementation(async () => 'comments-fingerprint')
const countEntityLikesSpy = vi.spyOn(await import('@kobato/db/sqlite/operations/engagement/like'), 'countEntityLikes')
vi.spyOn(likes, 'startLikeTokenSweep')
const loadSidebarData = vi.spyOn(sidebar, 'loadSidebarData')
const { loadCommentsAndItems, loadDetailPageCritical } = await import('@kobato/server/http/pipelines/comments')

afterAll(() => {
  vi.restoreAllMocks()
})

const POST_TIMING = { type: 'post' as const, ownerId: 1 }
const POST_EMPTY = { type: 'post' as const, ownerId: 2 }
const POST_ONE_UPSERT = { type: 'post' as const, ownerId: 3 }

const mockDb = drizzle.mock()

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

beforeEach(() => {
  vi.clearAllMocks()
  ensureMetricSpy.mockResolvedValue(seedMetric())
})

describe('services/comments/page-data — comments/critical split', () => {
  it('loadComments + countEntityLikes + loadSidebarData + fingerprint are all in flight before any of them resolves', async () => {
    const commentsGate = deferred<Awaited<ReturnType<typeof commentPublicQuery.loadComments>>>()
    const likesGate = deferred<number>()
    const sidebarGate = deferred<Awaited<ReturnType<typeof sidebar.loadSidebarData>>>()
    const fingerprintGate = deferred<string>()
    loadCommentsSpy.mockImplementation(() => commentsGate.promise)
    countEntityLikesSpy.mockImplementation(() => likesGate.promise)
    loadSidebarData.mockImplementation(() => sidebarGate.promise)
    commentThreadFingerprint.mockImplementation(() => fingerprintGate.promise)

    const loaders = Promise.all([
      loadCommentsAndItems(mockDb, regularSession(), POST_TIMING, TEST_BLOG_SETTINGS_BUNDLE),
      loadDetailPageCritical(mockDb, regularSession(), POST_TIMING, TEST_BLOG_SETTINGS_BUNDLE),
    ])

    await vi.waitFor(() => {
      expect(loadCommentsSpy).toHaveBeenCalledOnce()
      expect(countEntityLikesSpy).toHaveBeenCalledOnce()
      expect(loadSidebarData).toHaveBeenCalledOnce()
      expect(commentThreadFingerprint).toHaveBeenCalledOnce()
    })

    commentsGate.resolve({ count: 0, roots_count: 0, comments: [] })
    likesGate.resolve(0)
    sidebarGate.resolve(
      unsafeCast<Awaited<ReturnType<typeof sidebar.loadSidebarData>>>({
        recentPosts: [],
        recentComments: [],
        pendingComments: [],
        tags: [],
        isAdmin: false,
      }),
    )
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

    const { commentItems } = await loadCommentsAndItems(mockDb, regularSession(), POST_EMPTY, TEST_BLOG_SETTINGS_BUNDLE)

    expect(commentItems).toEqual([])
    expect(commentPublicQuery.parseComments).not.toHaveBeenCalled()
  })

  it('ensures the page row once, then loads comments without a second upsert', async () => {
    loadCommentsSpy.mockResolvedValue({
      count: 0,
      roots_count: 0,
      comments: [],
    })
    countEntityLikesSpy.mockResolvedValue(0)
    loadSidebarData.mockResolvedValue(
      unsafeCast<Awaited<ReturnType<typeof sidebar.loadSidebarData>>>({
        recentPosts: [],
        recentComments: [],
        pendingComments: [],
        tags: [],
        isAdmin: false,
      }),
    )
    const session = regularSession()

    await loadDetailPageCritical(mockDb, session, POST_ONE_UPSERT, TEST_BLOG_SETTINGS_BUNDLE)
    await loadCommentsAndItems(mockDb, session, POST_ONE_UPSERT, getBlogSettingsBundleSync())

    expect(ensureMetricSpy).toHaveBeenCalledOnce()
    expect(commentPublicQuery.loadComments).toHaveBeenCalledWith(mockDb, session, POST_ONE_UPSERT, 0, {
      ensurePage: false,
      settings: getBlogSettingsBundleSync(),
    })
  })
})
