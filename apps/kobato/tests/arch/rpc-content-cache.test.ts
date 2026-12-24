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

  it('the public document reads run through rpcReadCache', () => {
    expect(countOccurrences(readRaw(`${CONTROLLERS}/public/content-listings.controller.ts`), 'rpcReadCache(')).toBe(4)
    expect(countOccurrences(readRaw(`${CONTROLLERS}/public/content-detail.controller.ts`), 'rpcReadCache(')).toBe(2)
  })

  it('bootstrap and comments stay uncached', () => {
    const content = readRaw(`${CONTROLLERS}/public/content-bootstrap.controller.ts`)
    const comments = readRaw(`${CONTROLLERS}/public/content-comments.controller.ts`)
    expect(countOccurrences(content, 'rpcReadCache(')).toBe(0)
    expect(countOccurrences(comments, 'rpcReadCache(')).toBe(0)
  })

  it('restore and admin clear-all reset the rpc read cache', () => {
    expect(readRaw('packages/server/src/infra/cache/registry.ts')).toContain('resetRpcCacheStore()')
    expect(readRaw('packages/server/src/infra/cache/admin-ops.ts')).toContain('resetRpcCacheStore()')
  })
})
