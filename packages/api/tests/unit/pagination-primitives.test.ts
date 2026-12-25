import { commentLoadMineInputSchema } from '@kobato/api/contracts/account/comments'
import {
  adminCommentsLoadAllInput,
  adminCommentsPendingDashboardInput,
  adminCommentFilterAutocompleteInput,
} from '@kobato/api/contracts/admin/comments'
import { listFriendsSchema } from '@kobato/api/contracts/admin/friends'
import { adminImagesListInput } from '@kobato/api/contracts/admin/images'
import { adminMusicListInput, adminMusicSearchInput } from '@kobato/api/contracts/admin/music'
import { listPagesSchema } from '@kobato/api/contracts/admin/pages'
import { listPostsSchema } from '@kobato/api/contracts/admin/posts'
import { adminTagsListInput } from '@kobato/api/contracts/admin/tags'
import { describe, expect, it } from 'vitest'

describe('shared pagination contract primitives', () => {
  it('coerces numeric query strings and preserves defaults', () => {
    expect(adminTagsListInput.parse({ offset: '5', limit: '20' })).toMatchObject({ offset: 5, limit: 20 })
    expect(commentLoadMineInputSchema.parse({ offset: '3', limit: '15' })).toMatchObject({ offset: 3, limit: 15 })
    expect(commentLoadMineInputSchema.parse({})).toMatchObject({ offset: 0, limit: 20 })
    expect(adminCommentFilterAutocompleteInput.parse({ q: 'a' }).limit).toBe(20)
    expect(listPostsSchema.parse({}).limit).toBeUndefined()
  })

  it('rejects negative, zero, fractional, and above-cap limit values at the contract boundary', () => {
    const capped100 = [adminTagsListInput, adminMusicListInput, listFriendsSchema, listPagesSchema, listPostsSchema]
    for (const schema of capped100) {
      expect(schema.safeParse({ offset: -1 }).success).toBe(false)
      expect(schema.safeParse({ limit: 0 }).success).toBe(false)
      expect(schema.safeParse({ limit: -5 }).success).toBe(false)
      expect(schema.safeParse({ limit: 1.5 }).success).toBe(false)
      expect(schema.safeParse({ offset: 2.5 }).success).toBe(false)
      expect(schema.safeParse({ limit: 101 }).success).toBe(false)
      expect(schema.safeParse({ offset: 0, limit: 100 }).success).toBe(true)
    }
  })

  it('keeps explicit business caps for images (200), music search (100), autocomplete (50), and required comment paging', () => {
    expect(adminImagesListInput.safeParse({ limit: 200 }).success).toBe(true)
    expect(adminImagesListInput.safeParse({ limit: 201 }).success).toBe(false)
    expect(adminImagesListInput.safeParse({ limit: 0 }).success).toBe(false)

    expect(adminMusicSearchInput.safeParse({ keyword: 'x', limit: 100 }).success).toBe(true)
    expect(adminMusicSearchInput.safeParse({ keyword: 'x', limit: 101 }).success).toBe(false)
    expect(adminMusicSearchInput.safeParse({ keyword: 'x', limit: 0 }).success).toBe(false)

    expect(adminCommentFilterAutocompleteInput.safeParse({ q: 'x', limit: 50 }).success).toBe(true)
    expect(adminCommentFilterAutocompleteInput.safeParse({ q: 'x', limit: 51 }).success).toBe(false)

    expect(adminCommentsLoadAllInput.safeParse({ offset: 0.5, limit: 20 }).success).toBe(false)
    expect(adminCommentsLoadAllInput.safeParse({ offset: 0, limit: 101 }).success).toBe(false)
    expect(adminCommentsPendingDashboardInput.safeParse({ offset: -1 }).success).toBe(false)
    expect(adminCommentsPendingDashboardInput.safeParse({ limit: 0 }).success).toBe(false)
    expect(commentLoadMineInputSchema.safeParse({ offset: 1.2 }).success).toBe(false)
    expect(commentLoadMineInputSchema.safeParse({ limit: 1.2 }).success).toBe(false)
  })
})
