import type {
  ContentMetaDtoFields,
  UpsertMetaBaseInput,
  UpsertMetaBaseSchemaInput,
} from '@kobato/api/contracts/admin/content-admin-base'

import { canonicalContentLanguage } from '@kobato/api/floor/i18n/content-language'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

type OptionalKeys<T> = {
  [K in keyof T]-?: undefined extends T[K] ? K : never
}[keyof T]

type ContentMetaWriteValueKeys = Exclude<keyof UpsertMetaBaseInput, 'id' | 'publishedAt'>
type ContentMetaWriteOptionalKeys = Extract<ContentMetaWriteValueKeys, OptionalKeys<UpsertMetaBaseSchemaInput>>

export type ContentMetaWriteFields = Pick<
  UpsertMetaBaseInput,
  Exclude<ContentMetaWriteValueKeys, ContentMetaWriteOptionalKeys>
> &
  Partial<Pick<UpsertMetaBaseInput, ContentMetaWriteOptionalKeys>> & {
    id?: number
    publishedAt?: Date | null
  }

export type ContentMetaIdentityFields = Omit<ContentMetaDtoFields, 'publishedAt'>
export type ContentMetaRowFields = ContentMetaIdentityFields & { publishedAt: Date }

export function resolveContentLanguage(value: string | null | undefined): string | null | undefined {
  if (value === undefined || value === null || value.trim() === '') {
    return value === undefined ? undefined : null
  }
  const canonical = canonicalContentLanguage(value)
  if (canonical === null) {
    const descriptor = descriptorFor('admin.editor.contentLanguage.error')
    throw new DomainError('BAD_REQUEST', descriptor, [{ ...descriptor, code: 'custom', path: ['contentLanguage'] }])
  }
  return canonical
}

export function metaDateFromWire(value: string | null | undefined): Date | null | undefined {
  return value === undefined || value === null ? value : new Date(value)
}

export function metaWriteInputFromWire(input: UpsertMetaBaseInput): Omit<ContentMetaWriteFields, 'id'> {
  const { id: _wireId, publishedAt, ...fields } = input
  return { ...fields, publishedAt: metaDateFromWire(publishedAt) }
}

export function mergedMetaPatch(
  input: ContentMetaWriteFields,
  existing: ContentMetaRowFields,
  slug: string,
  contentLanguage: string | null | undefined,
  now: Date,
): {
  slug: string
  title: string
  summary: string
  cover: string
  og: string | null
  commentsEnabled: boolean
  webmentionsEnabled: boolean
  showToc: boolean
  showUpdated: boolean
  contentLanguage: string | null
  publishedAt: Date
  published?: false
} {
  return {
    slug,
    title: input.title,
    summary: input.summary ?? existing.summary,
    cover: input.cover ?? existing.cover,
    og: input.og === undefined ? existing.og : input.og,
    commentsEnabled: input.commentsEnabled ?? existing.commentsEnabled,
    webmentionsEnabled: input.webmentionsEnabled ?? existing.webmentionsEnabled,
    showToc: input.showToc ?? existing.showToc,
    showUpdated: input.showUpdated ?? existing.showUpdated,
    contentLanguage: contentLanguage === undefined ? existing.contentLanguage : contentLanguage,
    publishedAt: input.publishedAt === undefined ? existing.publishedAt : (input.publishedAt ?? now),
    ...(input.publishedAt === null ? { published: false } : {}),
  }
}

export function contentMetaDtoFields(row: ContentMetaRowFields): ContentMetaIdentityFields {
  return {
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    cover: row.cover,
    og: row.og,
    published: row.published,
    commentsEnabled: row.commentsEnabled,
    webmentionsEnabled: row.webmentionsEnabled,
    showToc: row.showToc,
    showUpdated: row.showUpdated,
    contentLanguage: row.contentLanguage,
  }
}

export interface MetaRowBase extends ContentMetaRowFields {
  id: number
  createdAt: Date
  updatedAt: Date
  deletedAt: Date | null
  publishedRevisionId: number | null
  firstPublishedAt: Date | null
  authorId: number | null
}
