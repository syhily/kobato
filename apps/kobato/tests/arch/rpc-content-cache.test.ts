import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const PROJECT_ROOT = process.cwd()
const CONTROLLERS = 'packages/server/src/http/controllers'

function readSource(rel: string): string {
  return readFileSync(join(PROJECT_ROOT, rel), 'utf-8')
}

function countOccurrences(source: string, needle: string): number {
  return source.split(needle).length - 1
}

const REVALIDATED_WRITERS: [string, number][] = [
  [`${CONTROLLERS}/admin/posts.controller.ts`, 4],
  [`${CONTROLLERS}/admin/pages.controller.ts`, 4],
  [`${CONTROLLERS}/admin/categories.controller.ts`, 3],
  [`${CONTROLLERS}/admin/tags.controller.ts`, 2],
  [`${CONTROLLERS}/admin/friends.controller.ts`, 2],
  [`${CONTROLLERS}/admin/revision-shared.ts`, 1],
]

describe('rpc content cache wiring', () => {
  it.each(REVALIDATED_WRITERS)('%s revalidates the content tag on %i write procedures', (rel, count) => {
    const source = readSource(rel)
    expect(countOccurrences(source, '.use(rpcCacheContext)')).toBe(count)
    expect(countOccurrences(source, 'revalidate({ tags: [CONTENT_CACHE_TAG] })')).toBe(count)
  })

  it('draft saves never revalidate the public read cache', () => {
    const source = readSource(`${CONTROLLERS}/admin/revision-shared.ts`)
    expect(source).toContain('const saveDraft = impl.saveDraft.handler(')
  })

  it('the public document reads run through rpcReadCache', () => {
    expect(countOccurrences(readSource(`${CONTROLLERS}/public/content-listings.controller.ts`), 'rpcReadCache(')).toBe(
      4,
    )
    expect(countOccurrences(readSource(`${CONTROLLERS}/public/content-detail.controller.ts`), 'rpcReadCache(')).toBe(2)
  })

  it('bootstrap and comments stay uncached', () => {
    const content = readSource(`${CONTROLLERS}/public/content-bootstrap.controller.ts`)
    const comments = readSource(`${CONTROLLERS}/public/content-comments.controller.ts`)
    expect(countOccurrences(content, 'rpcReadCache(')).toBe(0)
    expect(countOccurrences(comments, 'rpcReadCache(')).toBe(0)
  })

  it('restore and admin clear-all reset the rpc read cache', () => {
    expect(readSource('packages/server/src/infra/cache/registry.ts')).toContain('resetRpcCacheStore()')
    expect(readSource('packages/server/src/infra/cache/admin-ops.ts')).toContain('resetRpcCacheStore()')
  })
})
