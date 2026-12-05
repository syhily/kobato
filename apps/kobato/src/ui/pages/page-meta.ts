import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

import { type ContentMetaDraftFields, EMPTY_CONTENT_META_DRAFT } from '@/ui/editor-meta/content-meta-draft'

export interface PageMetaDraft extends ContentMetaDraftFields {
  showFriends: boolean
}

export const EMPTY_PAGE_META_DRAFT: PageMetaDraft = {
  ...EMPTY_CONTENT_META_DRAFT,
  showFriends: false,
}

const PAGE_META_DRAFT_KEYS = unsafeCast<Array<keyof PageMetaDraft>>(Object.keys(EMPTY_PAGE_META_DRAFT))

export function pageMetaDraftsEqual(a: PageMetaDraft, b: PageMetaDraft): boolean {
  return PAGE_META_DRAFT_KEYS.every((key) => a[key] === b[key])
}

export type PageMetaToggleKey = 'commentsEnabled' | 'webmentionsEnabled' | 'showToc' | 'showUpdated' | 'showFriends'

export interface PageMetaToggleField {
  key: PageMetaToggleKey
  id: string
  labelId: UiMessageId
  descriptionId: UiMessageId
}

export const PAGE_META_TOGGLE_FIELDS: ReadonlyArray<PageMetaToggleField> = [
  {
    key: 'commentsEnabled',
    id: 'page-comments',
    labelId: 'admin.editor.toggle.page.comments.label',
    descriptionId: 'admin.editor.toggle.page.comments.description',
  },
  {
    key: 'webmentionsEnabled',
    id: 'page-webmentions',
    labelId: 'admin.editor.toggle.page.webmentions.label',
    descriptionId: 'admin.editor.toggle.page.webmentions.description',
  },
  {
    key: 'showToc',
    id: 'page-toc',
    labelId: 'admin.editor.toggle.page.toc.label',
    descriptionId: 'admin.editor.toggle.page.toc.description',
  },
  {
    key: 'showUpdated',
    id: 'page-show-updated',
    labelId: 'admin.editor.toggle.page.updated.label',
    descriptionId: 'admin.editor.toggle.page.updated.description',
  },
  {
    key: 'showFriends',
    id: 'page-friends',
    labelId: 'admin.editor.toggle.page.friends.label',
    descriptionId: 'admin.editor.toggle.page.friends.description',
  },
]
