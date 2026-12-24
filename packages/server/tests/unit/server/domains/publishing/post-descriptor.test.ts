import { canPreviewPostDraft } from '@kobato/server/domains/publishing/access'
import { adminActor, authorUser, regularUser } from '@kobato/server/tests/utils/session'
import { describe, expect, it } from 'vitest'

const AUTHOR_ID = Number(authorUser().id)
const VISITOR_ID = Number(regularUser().id)

describe('posts canPreviewPostDraft', () => {
  it.each([
    { label: 'admin on someone else’s draft', actor: adminActor(), authorId: 99, expected: true },
    { label: 'admin on an orphaned draft', actor: adminActor(), authorId: null, expected: true },
    {
      label: 'author on their own draft',
      actor: { id: AUTHOR_ID, role: 'author' as const },
      authorId: AUTHOR_ID,
      expected: true,
    },
    {
      label: 'author on another author’s draft',
      actor: { id: AUTHOR_ID, role: 'author' as const },
      authorId: 99,
      expected: false,
    },
    {
      label: 'author on an orphaned draft',
      actor: { id: AUTHOR_ID, role: 'author' as const },
      authorId: null,
      expected: false,
    },
    {
      label: 'visitor on a row that names them',
      actor: { id: VISITOR_ID, role: 'visitor' as const },
      authorId: VISITOR_ID,
      expected: false,
    },
  ])('returns $expected for $label', ({ actor, authorId, expected }) => {
    expect(canPreviewPostDraft(actor, { authorId })).toBe(expected)
  })
})
