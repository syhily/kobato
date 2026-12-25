import { ENTITY_META_POLICIES } from '@kobato/server/domains/publishing/policy'
import { adminActor, authorUser } from '@kobato/server/tests/utils/session'
import { describe, expect, it } from 'vitest'

describe('pages canPreviewDraft', () => {
  it.each([
    { label: 'admin', actor: adminActor(), expected: true },
    { label: 'author', actor: { id: Number(authorUser().id), role: 'author' as const }, expected: false },
  ])('returns $expected for $label', ({ actor, expected }) => {
    expect(ENTITY_META_POLICIES.page.canPreviewDraft(actor, { authorId: null })).toBe(expected)
  })
})
