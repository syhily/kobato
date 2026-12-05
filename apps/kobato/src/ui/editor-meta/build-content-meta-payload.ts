import type { ContentMetaInputFields } from '@kobato/api/contracts/admin/content-admin-base'

import { isContentLanguageInput } from '@kobato/api/floor/i18n/content-language'

import type { ContentMetaDraftFields } from '@/ui/editor-meta/content-meta-draft'

export function contentMetaPayloadFields(
  meta: ContentMetaDraftFields,
): Omit<ContentMetaInputFields, 'id' | 'publishedAt' | 'published'> {
  const contentLanguage = meta.contentLanguage.trim()
  return {
    ...(meta.slug.trim() !== '' ? { slug: meta.slug.trim() } : {}),
    title: meta.title.trim(),
    summary: meta.summary.trim(),
    cover: meta.cover.trim(),
    og: meta.og.trim() === '' ? null : meta.og.trim(),
    commentsEnabled: meta.commentsEnabled,
    webmentionsEnabled: meta.webmentionsEnabled,
    showToc: meta.showToc,
    showUpdated: meta.showUpdated,
    ...(isContentLanguageInput(contentLanguage)
      ? { contentLanguage: contentLanguage === '' ? null : contentLanguage }
      : {}),
  }
}
