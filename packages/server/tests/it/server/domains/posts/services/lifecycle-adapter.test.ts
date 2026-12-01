import type { PostMetaRow } from '@kobato/db/sqlite/types'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { postLifecycleAdapter } from '@kobato/server/domains/posts/services/lifecycle-adapter'
import { adminUser, authorUser, regularUser } from '@kobato/server/tests/utils/session'
import { describe, expect, it } from 'vitest'

const AUTHOR_ID = Number(authorUser().id)

function meta(authorId: number | null): PostMetaRow {
  return unsafeCast<PostMetaRow>({ authorId })
}

describe('postLifecycleAdapter.canPreviewDraft', () => {
  it.each([
    { label: 'admin on someone else’s draft', viewer: adminUser(), authorId: 99, expected: true },
    { label: 'admin on an orphaned draft', viewer: adminUser(), authorId: null, expected: true },
    { label: 'author on their own draft', viewer: authorUser(), authorId: AUTHOR_ID, expected: true },
    { label: 'author on another author’s draft', viewer: authorUser(), authorId: 99, expected: false },
    { label: 'author on an orphaned draft', viewer: authorUser(), authorId: null, expected: false },
    {
      label: 'visitor on a row that names them',
      viewer: regularUser(),
      authorId: Number(regularUser().id),
      expected: false,
    },
    { label: 'anonymous', viewer: null, authorId: AUTHOR_ID, expected: false },
    { label: 'missing viewer', viewer: undefined, authorId: AUTHOR_ID, expected: false },
  ])('returns $expected for $label', ({ viewer, authorId, expected }) => {
    expect(postLifecycleAdapter.canPreviewDraft(viewer ?? undefined, meta(authorId))).toBe(expected)
  })
})
