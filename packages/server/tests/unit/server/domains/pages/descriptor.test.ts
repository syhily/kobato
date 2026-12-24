import { describe, expect, it } from 'vitest'

import { canPreviewPageDraft } from '../../../../../src/domains/pages/mutations'
import { adminUser, authorUser, regularUser } from '../../../../utils/session'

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
