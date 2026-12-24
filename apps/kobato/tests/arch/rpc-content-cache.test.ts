import { countOccurrences, expectLivePaths, readRaw, walkFiles } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const CONTROLLERS = 'packages/server/src/http/controllers'
const HTTP = 'packages/server/src/http'

function httpSources(dir: string): { rel: string; source: string }[] {
  return walkFiles(dir, { extensions: ['.ts'] }).map((rel) => ({ rel, source: readRaw(rel) }))
}

const CONTENT_WRITERS: [string, number][] = [
  [`${CONTROLLERS}/admin/posts.controller.ts`, 5],
  [`${CONTROLLERS}/admin/pages.controller.ts`, 5],
  [`${CONTROLLERS}/admin/categories.controller.ts`, 3],
  [`${CONTROLLERS}/admin/tags.controller.ts`, 2],
  [`${CONTROLLERS}/admin/friends.controller.ts`, 2],
]

describe('rpc content cache wiring', () => {
  it('pins CONTENT_WRITERS rows to files that exist', () => {
    expectLivePaths(
      CONTENT_WRITERS.map(([rel]) => rel),
      'CONTENT_WRITERS',
    )
  })

  it.each(CONTENT_WRITERS)('%s crosses the contentWrite seam on %i write procedures', (rel, count) => {
    expect(countOccurrences(readRaw(rel), '.use(contentWrite)')).toBe(count)
  })

  it('contentWrite is the only composer under http/ — no module restates the cache middlewares', () => {
    for (const { rel, source } of httpSources(HTTP)) {
      if (rel === `${HTTP}/rpc-cache.ts`) {
        continue
      }
      expect(source, rel).not.toContain('rpcCacheContext')
      expect(source, rel).not.toContain('revalidate(')
    }
  })

  it('draft saves never revalidate the public read cache', () => {
    for (const rel of [`${CONTROLLERS}/admin/posts.controller.ts`, `${CONTROLLERS}/admin/pages.controller.ts`]) {
      const source = readRaw(rel)
      expect(source).toContain('const saveDraft = impl.saveDraft.handler(')
      expect(source).not.toContain('const saveDraft = impl.saveDraft.use(')
    }
  })

  it('the public document reads run through rpcReadCache and bootstrap/comments stay uncached', () => {
    const source = readRaw(`${CONTROLLERS}/public/content.controller.ts`)
    const sliceBetween = (start: string, end: string): string => {
      const from = source.indexOf(start)
      const to = source.indexOf(end)
      expect(from, start).toBeGreaterThan(-1)
      expect(to, end).toBeGreaterThan(from)
      return source.slice(from, to)
    }
    const listingBlock = sliceBetween('const home = impl.home.handler(', 'async function loadPostDetailEntry')
    const detailBlock = sliceBetween(
      'const postBySlug = impl.posts.bySlug.handler(',
      'const commentsByKey = impl.comments.byKey.handler(',
    )
    const bootstrapBlock = sliceBetween('const bootstrap = impl.bootstrap.handler(', 'const home = impl.home.handler(')
    const commentsBlock = source.slice(source.indexOf('const commentsByKey = impl.comments.byKey.handler('))
    expect(countOccurrences(listingBlock, 'rpcReadCache(')).toBe(4)
    expect(countOccurrences(detailBlock, 'rpcReadCache(')).toBe(2)
    expect(countOccurrences(bootstrapBlock, 'rpcReadCache(')).toBe(0)
    expect(countOccurrences(commentsBlock, 'rpcReadCache(')).toBe(0)
  })

  it('restore and admin clear-all reset the rpc read cache', () => {
    expect(readRaw('packages/server/src/infra/cache/registry.ts')).toContain('resetRpcCacheStore()')
    expect(readRaw('packages/server/src/infra/cache/admin-ops.ts')).toContain('resetRpcCacheStore()')
  })
})
