import { canPreviewPageDraft } from '@kobato/server/domains/pages/mutations'
import { adminUser, authorUser, regularUser } from '@kobato/server/tests/utils/session'
import { describe, expect, it } from 'vitest'

describe('pages canPreviewDraft', () => {
  it.each([
    { label: 'admin', viewer: adminUser(), expected: true },
    { label: 'author', viewer: authorUser(), expected: false },
    { label: 'visitor', viewer: regularUser(), expected: false },
    { label: 'anonymous', viewer: null, expected: false },
    { label: 'missing viewer', viewer: undefined, expected: false },
  ])('returns $expected for $label', ({ viewer, expected }) => {
    expect(canPreviewPageDraft(viewer ?? undefined)).toBe(expected)
  })
})
