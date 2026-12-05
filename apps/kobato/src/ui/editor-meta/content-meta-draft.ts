import type { AdminMetaBaseDto, ContentMetaInputFields } from '@kobato/api/contracts/admin/content-admin-base'

import { futureLocalInputValueOrEmpty } from '@/ui/editor-shell/editor-datetime'

type ContentMetaDraftValue<T> = NonNullable<T> extends boolean ? boolean : string

export type ContentMetaDraftFields = {
  [K in keyof ContentMetaInputFields]-?: ContentMetaDraftValue<ContentMetaInputFields[K]>
}

export const EMPTY_CONTENT_META_DRAFT: ContentMetaDraftFields = {
  slug: '',
  title: '',
  summary: '',
  cover: '',
  og: '',
  published: false,
  commentsEnabled: true,
  webmentionsEnabled: true,
  showToc: false,
  showUpdated: false,
  contentLanguage: '',
  publishedAt: '',
}

export function contentMetaDraftOf(meta: AdminMetaBaseDto): ContentMetaDraftFields {
  return {
    slug: meta.slug,
    title: meta.title,
    summary: meta.summary,
    cover: meta.cover,
    og: meta.og ?? '',
    published: meta.published,
    commentsEnabled: meta.commentsEnabled,
    webmentionsEnabled: meta.webmentionsEnabled,
    showToc: meta.showToc,
    showUpdated: meta.showUpdated,
    contentLanguage: meta.contentLanguage ?? '',
    publishedAt: futureLocalInputValueOrEmpty(meta.publishedAt),
  }
}
