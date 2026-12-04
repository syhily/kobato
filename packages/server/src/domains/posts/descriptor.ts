import type { AdminPostDto } from '@kobato/api/contracts/admin/posts'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { Post } from '@kobato/api/floor/catalog/model'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { Database } from '@kobato/db/sqlite/database'
import type { ContentRow, NewPostMeta, PostMetaRow } from '@kobato/db/sqlite/types'
import type { ViewerIdentity } from '@kobato/server/domains/auth/rbac'
import type { MetaEntityDescriptor, UpsertMetaInputBase } from '@kobato/server/domains/content/entities/descriptor'
import type { OgWarmTarget } from '@kobato/server/domains/content/render-warmup'

import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { idFromString } from '@kobato/api/floor/utils/id'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import {
  findEntityMetaById,
  findEntityMetaBySlug,
  findPublicEntityMetaBySlug,
  insertEntityMeta,
  restoreEntityMeta,
  softDeleteEntityMeta,
  updateEntityMetaById,
} from '@kobato/db/sqlite/operations/content/entity-meta'
import { findContentById } from '@kobato/db/sqlite/operations/content/entity-revision'
import { removePostSearchIndex, upsertPostSearchIndex } from '@kobato/db/sqlite/operations/content/post-search'
import { findCategoryById, findCategoryNamesByIds } from '@kobato/db/sqlite/operations/taxonomy/category'
import { findTagNamesByPostId, findTagNamesByPostIds } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { canEditPost } from '@kobato/server/domains/auth/rbac'
import { makeContentEntityAdapter } from '@kobato/server/domains/content/entities/lifecycle-adapter'
import { makeEntityMutations } from '@kobato/server/domains/content/entities/mutate'
import { invalidateContent } from '@kobato/server/domains/content/invalidate'
import { readRevisionProjection, toAdminMetaDto } from '@kobato/server/domains/content/projection'
import { isLive, isPromoted } from '@kobato/server/domains/content/schemas/live-gate'
import { runPostPublishHooks } from '@kobato/server/domains/posts/publish-hooks'
import { toClientPostFromMeta } from '@kobato/server/domains/posts/repos/shared'
import { indexPostFromRevision } from '@kobato/server/domains/posts/services/search-index'
import { readStringArray } from '@kobato/server/infra/coerce'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { computeBodyText } from '@kobato/server/infra/lexical/lexical-projection'
import { getLogger } from '@kobato/server/infra/logger'
import { resolveSlug } from '@kobato/server/infra/slug/resolve'

const log = getLogger('posts.service')

interface PostAdminExtras {
  tags: string[]
  categoryName: string
}

interface PostMetaWriteInput extends UpsertMetaInputBase {
  visible?: boolean
  pinnedAt?: Date | null
  categoryId?: number | null
  tags?: string[]
  alias?: string[]
}

interface IndexablePostData {
  id: number
  revision: ContentRow
}

const INDEX_FAILURE_WARNING = {
  messageKey: 'content.warning.searchIndexFailed',
  fallbackMessage: 'The search index update failed; this post may not appear in search results.',
} as const satisfies ErrorMessageDescriptor

export function assertOwnPostOr404(meta: PostMetaRow | null, viewer?: ViewerIdentity): asserts meta is PostMetaRow {
  if (!meta) {
    throw new DomainError('NOT_FOUND')
  }
  if (viewer && !canEditPost(viewer, meta)) {
    throw new DomainError('NOT_FOUND')
  }
}

async function resolveCategoryName(db: Database, categoryId: number | null): Promise<string> {
  if (categoryId === null) {
    return ''
  }
  const map = await findCategoryNamesByIds(db, [categoryId])
  return map.get(categoryId) ?? ''
}

export function toCmsPost(
  meta: PostMetaRow,
  publishedRevision: ContentRow | null,
  options: {
    coverThumbhash?: string
    coverWidth?: number
    coverHeight?: number
    tags?: string[]
    categoryName?: string
  } = {},
): Post {
  const { bodyHtml, bodyHtmlFeed, bodyState, imageSources, headings } = readRevisionProjection(publishedRevision)

  return {
    ...toClientPostFromMeta(meta, options.tags ?? [], options.categoryName ?? ''),
    coverThumbhash: options.coverThumbhash,
    headings,
    bodyHtml,
    bodyHtmlFeed,
    bodyState,
    imageSources,
    publishedRevisionId: meta.publishedRevisionId,
  }
}

export function toAdminPostDto(
  row: PostMetaRow & { authorName?: string | null },
  options: { commentCount?: number; commentPublicId?: string; tags?: string[]; categoryName?: string } = {},
): AdminPostDto {
  return {
    ...toAdminMetaDto(row, options),
    visible: row.visible,
    category: options.categoryName ?? '',
    categoryId: row.categoryId === null ? null : String(row.categoryId),
    tags: options.tags ?? [],
    alias: readStringArray(row.alias),
    pinnedAt: row.pinnedAt === null ? null : row.pinnedAt.toISOString(),
    firstPublishedAt: row.firstPublishedAt === null ? null : row.firstPublishedAt.toISOString(),
  }
}

function postOgTarget(meta: PostMetaRow): OgWarmTarget {
  return {
    slug: meta.slug,
    title: meta.title,
    summary: meta.summary,
    cover: meta.cover,
  }
}

async function indexPostRecord(
  db: Database,
  postId: number,
  source: { kind: 'body'; body: LexicalEditorState } | { kind: 'revision'; revision: ContentRow },
): Promise<ErrorMessageDescriptor | undefined> {
  try {
    if (source.kind === 'body') {
      upsertPostSearchIndex(db, postId, computeBodyText(source.body))
      return undefined
    }
    const indexed = await indexPostFromRevision(db, postId, source.revision)
    if (!indexed) {
      log.warn('post search index skipped: the revision body is not a Lexical state', { postId: postId.toString() })
      return INDEX_FAILURE_WARNING
    }
    return undefined
  } catch (err: unknown) {
    log.warn('index post failed', { postId, error: err })
    return INDEX_FAILURE_WARNING
  }
}

export const postDescriptor: MetaEntityDescriptor<
  PostMetaRow,
  NewPostMeta,
  PostMetaWriteInput,
  PostAdminExtras,
  AdminPostDto,
  Post,
  IndexablePostData | null
> = {
  entityType: 'post',
  repos: {
    findMetaById: (db, id) => unsafeCast<PostMetaRow | null>(findEntityMetaById(db, 'post', id)),
    findMetaBySlug: (db, slug) => unsafeCast<PostMetaRow | null>(findEntityMetaBySlug(db, 'post', slug)),
    findMetaBySlugForUpdate: (db, slug) => unsafeCast<PostMetaRow | null>(findEntityMetaBySlug(db, 'post', slug)),
    findPublicMetaBySlug: (db, slug) => unsafeCast<PostMetaRow | null>(findPublicEntityMetaBySlug(db, 'post', slug)),
    insertMeta: (db, values) => unsafeCast<PostMetaRow>(insertEntityMeta(db, 'post', values)),
    updateMetaById: (db, id, patch) => unsafeCast<PostMetaRow | null>(updateEntityMetaById(db, 'post', id, patch)),
    softDeleteMeta: (db, id) => softDeleteEntityMeta(db, 'post', id),
    restoreMeta: (db, id) => restoreEntityMeta(db, 'post', id),
  },
  defaultAdminListLimit: 20,
  access: {
    assertAccess: assertOwnPostOr404,
    canPreviewDraft: (viewer, meta) =>
      viewer !== undefined && hasAtLeast(viewer.role, 'author') && canEditPost(viewer, meta),
    scopeListFilters: (filters, viewer) =>
      viewer.role !== 'admin' ? { ...filters, authorId: idFromString(viewer.id) } : filters,
  },
  audit: { loggerScope: 'audit.cms.posts', metaIdKey: 'postMetaId' },
  preview: {
    project: (meta, revision) => toCmsPost(meta, revision),
    async afterPublish(db, meta, body, warnings) {
      invalidateContent({ entity: 'post' }, postOgTarget(meta))
      const warning = await indexPostRecord(db, meta.id, { kind: 'body', body })
      if (warning !== undefined) {
        warnings.push(warning)
      }
      await runPostPublishHooks(db, meta, body, warnings)
    },
  },
  adminDto: {
    project: toAdminPostDto,
    async loadListExtras(db, rows) {
      const [tagMap, categoryMap] = await Promise.all([
        findTagNamesByPostIds(
          db,
          rows.map((row) => row.id),
        ),
        findCategoryNamesByIds(
          db,
          rows.map((row) => row.categoryId).filter((id): id is number => id !== null),
        ),
      ])
      return new Map(
        rows.map((row) => [
          row.id,
          {
            tags: tagMap.get(row.id) ?? [],
            categoryName: categoryMap.get(row.categoryId ?? -1) ?? '',
          },
        ]),
      )
    },
    async loadDetailExtras(db, meta) {
      const [tags, categoryName] = await Promise.all([
        findTagNamesByPostId(db, meta.id),
        resolveCategoryName(db, meta.categoryId),
      ])
      return { tags, categoryName }
    },
  },
  mutations: {
    resolveAuthorId: (authorId, viewer) => (viewer && viewer.role !== 'admin' ? idFromString(viewer.id) : authorId),
    async preflightUpsert(db, input) {
      if (input.categoryId != null && (await findCategoryById(db, input.categoryId)) === null) {
        throw new DomainError('BAD_REQUEST', descriptorFor('content.error.categoryNotFound'))
      }
    },
    insertExtras: (input) => ({
      visible: input.visible ?? true,
      pinnedAt: input.pinnedAt === undefined ? null : input.pinnedAt,
      categoryId: input.categoryId ?? null,
      alias: input.alias ?? [],
    }),
    updateExtras: (input, existing) => ({
      visible: input.visible ?? existing.visible,
      pinnedAt:
        input.pinnedAt === undefined
          ? existing.pinnedAt
          : input.pinnedAt === null
            ? null
            : (existing.pinnedAt ?? input.pinnedAt),
      categoryId: input.categoryId === undefined ? existing.categoryId : input.categoryId,
      alias: input.alias ?? existing.alias,
    }),
    tagSeedsFor(input) {
      return (input.tags ?? []).map((name) => ({ name, slug: resolveSlug(undefined, name, { entity: 'taxonomy' }) }))
    },
    async mutationExtras(db, meta, source) {
      const [tags, categoryName] = await Promise.all([
        source.kind === 'upsert' ? Promise.resolve(source.input.tags ?? []) : findTagNamesByPostId(db, meta.id),
        resolveCategoryName(db, meta.categoryId),
      ])
      return { tags, categoryName }
    },
    async afterMutation(db, meta, event) {
      if ((event === 'create' || event === 'update') && !isPromoted(meta)) {
        return
      }
      invalidateContent({ entity: 'post' }, isLive(meta) ? postOgTarget(meta) : null)
      if (event === 'unpublish') {
        try {
          removePostSearchIndex(db, meta.id)
        } catch (err: unknown) {
          log.warn('remove post index failed', { postId: meta.id, error: err })
        }
        return
      }
      if (event === 'update' && isPromoted(meta)) {
        const revision = findContentById(db, meta.publishedRevisionId)
        if (revision === null) {
          return
        }
        await indexPostRecord(db, meta.id, { kind: 'revision', revision })
      }
    },
    buildRestoreContext(result) {
      if (result.meta === null || !isPromoted(result.meta) || result.publishedRevision === null) {
        return null
      }
      const meta = unsafeCast<PostMetaRow>(result.meta)
      return { id: meta.id, revision: result.publishedRevision }
    },
    async afterRestore(db, indexable) {
      invalidateContent({ entity: 'post' })
      if (indexable === null) {
        return undefined
      }
      return indexPostRecord(db, indexable.id, { kind: 'revision', revision: indexable.revision })
    },
  },
}

export const postLifecycleAdapter = makeContentEntityAdapter(postDescriptor)

export const postMutations = makeEntityMutations(postDescriptor)
