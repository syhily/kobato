import { readSource, walkFiles } from '@tests/arch/repo-files'
import { describe, expect, it } from 'vitest'

const PUBLISHING_SRC = 'packages/server/src/domains/publishing'
const PUBLISHING_HTTP = 'packages/server/src/http/controllers/admin'

const RETIRED_PARALLEL_FUNCTIONS = [
  'createPostMeta',
  'updatePostMeta',
  'deletePostMeta',
  'restorePostMeta',
  'unpublishPostMeta',
  'savePostBody',
  'loadPostDraftPreview',
  'postRevisionLifecycle',
  'createPageMeta',
  'updatePageMeta',
  'deletePageMeta',
  'restorePageMeta',
  'unpublishPageMeta',
  'savePageBody',
  'loadPageDraftPreview',
  'pageRevisionLifecycle',
  'listPostsForAdmin',
  'listPagesForAdmin',
  'getPostDetailForAdmin',
  'getPageDetailForAdmin',
  'listPostRevisionsForAdmin',
  'listPageRevisionsForAdmin',
  'wirePostPublishHook',
  'runPostPublishHooks',
  'wireWebmentionPostPublishHook',
]

function declaresOrReferencesParallelFunction(source: string): boolean {
  return RETIRED_PARALLEL_FUNCTIONS.some((name) => new RegExp(`\\b${name}\\b`).test(source))
}

describe('G7 publishing entity policy surface', () => {
  it('keeps Post and Page mutations, queries, and controllers on the single entity policy kernel', () => {
    const offenders: string[] = []
    const roots = [
      PUBLISHING_SRC,
      `${PUBLISHING_HTTP}/posts.controller.ts`,
      `${PUBLISHING_HTTP}/pages.controller.ts`,
      `${PUBLISHING_HTTP}/content-mutation-handlers.ts`,
      'packages/server/src/domains/engagement/webmentions/enqueue.ts',
      'packages/server/src/bootstrap/db-lifecycle.ts',
    ]
    for (const root of roots) {
      const files = root.endsWith('.ts') ? [root] : walkFiles(root)
      for (const file of files) {
        if (declaresOrReferencesParallelFunction(readSource(file))) {
          offenders.push(file)
        }
      }
    }
    expect(offenders).toEqual([])
    expect(declaresOrReferencesParallelFunction('export function createPostMeta() {}')).toBe(true)
    expect(declaresOrReferencesParallelFunction('export function saveEntityMeta() {}')).toBe(false)
  })

  it('keeps entity policies wired through ENTITY_META_POLICIES without postPublishHook singleton slots', () => {
    const policySource = readSource(`${PUBLISHING_SRC}/policy.ts`)
    expect(policySource).toContain('export const ENTITY_META_POLICIES')
    expect(policySource).not.toContain('let postPublishHook')
    const serviceSource = readSource(`${PUBLISHING_SRC}/service.ts`)
    expect(serviceSource).not.toContain('postPublishHook')
    expect(readSource(`${PUBLISHING_SRC}/entity-store.ts`)).not.toContain('export function createEntityWithSlug')
    expect(readSource('packages/server/src/domains/engagement/service.ts')).toContain(
      'export async function enqueuePostWebmentionOutbox',
    )
  })

  it('declares enqueuePostWebmentionOutbox in exactly one module (the engagement domain service)', () => {
    const declarers = walkFiles('packages/server/src/domains/engagement').filter((file) =>
      readSource(file).includes('export async function enqueuePostWebmentionOutbox('),
    )
    expect(declarers).toEqual(['packages/server/src/domains/engagement/service.ts'])
  })

  it('keeps retired access and meta-store shim imports out of the source tree', () => {
    const offenders: string[] = []
    for (const file of walkFiles('packages/server/src')) {
      const source = readSource(file)
      if (
        source.includes("domains/publishing/access'") ||
        source.includes("from '@kobato/server/domains/publishing/access")
      ) {
        offenders.push(file)
      }
    }
    for (const file of walkFiles('packages/db/src')) {
      const source = readSource(file)
      if (/\b(insertPostMetaRow|insertPageMetaRow|updatePostMetaRow|updatePageMetaRow)\b/.test(source)) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })
})
