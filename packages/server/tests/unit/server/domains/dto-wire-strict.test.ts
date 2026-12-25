import type { FontRow, FriendRow, WebmentionRow } from '@kobato/db/sqlite/types'

import { adminFontDto } from '@kobato/api/contracts/admin/fonts'
import { adminFriendsListOutputDto } from '@kobato/api/contracts/admin/friends'
import { adminWebmentionDto } from '@kobato/api/contracts/admin/webmentions'
import { publicWebmentionDto } from '@kobato/api/contracts/public/webmentions'
import { asAdminWebmentionWire, asPublicWebmentionWire } from '@kobato/server/domains/engagement/webmentions/projection'
import { toAdminFriendDto, toPublicFriend } from '@kobato/server/domains/friends/service'
import { toAdminFontDto } from '@kobato/server/domains/media/fonts/read'
import { describe, expect, it } from 'vitest'

describe('DTO mapper outputs match contract wire keys exactly (no missing or extra fields)', () => {
  const now = new Date('2026-01-02T03:04:05.000Z')

  it('webmention admin and public projections have exact contract keys and pass strict schemas', () => {
    const row: WebmentionRow = {
      id: 7,
      sourceUrl: 'https://source.example/a',
      targetUrl: 'https://target.example/b',
      targetType: 'post',
      status: 'approved',
      type: 'mention',
      authorName: 'Alice',
      title: 'Title',
      summary: 'Summary',
      verificationStatus: 'verified',
      lastVerifiedAt: now,
      lastError: null,
      verifyFailStreak: 0,
      targetOwnerId: 42,
      createdAt: now,
      updatedAt: now,
      moderatedAt: null,
    }
    const adminWire = asAdminWebmentionWire(row)
    expect(adminWebmentionDto.strict().safeParse(adminWire).success).toBe(true)
    expect(Object.keys(adminWire).sort()).toEqual([
      'authorName',
      'createdAt',
      'id',
      'lastError',
      'lastVerifiedAt',
      'sourceUrl',
      'status',
      'summary',
      'targetType',
      'targetUrl',
      'title',
      'type',
      'verificationStatus',
      'verifyFailStreak',
    ])

    const publicWire = asPublicWebmentionWire(row)
    expect(publicWebmentionDto.strict().safeParse(publicWire).success).toBe(true)
    expect(Object.keys(publicWire).sort()).toEqual([
      'authorName',
      'createdAt',
      'id',
      'sourceUrl',
      'summary',
      'title',
      'type',
    ])
  })

  it('friend admin and public projections preserve description null vs undefined contract and exact keys', () => {
    const row: FriendRow = {
      id: 3,
      website: 'Example',
      homepage: 'https://example.com',
      description: null,
      poster: 'https://example.com/p.png',
      rssUrl: null,
      visible: true,
      createdAt: now,
      updatedAt: now,
    }
    const adminDto = toAdminFriendDto(row)
    expect(adminFriendsListOutputDto.shape.friends.element.strict().safeParse(adminDto).success).toBe(true)
    expect(Object.keys(adminDto).sort()).toEqual([
      'createdAt',
      'description',
      'homepage',
      'id',
      'poster',
      'rssUrl',
      'updatedAt',
      'visible',
      'website',
    ])

    const publicDto = toPublicFriend(row)
    expect(publicDto.description).toBeUndefined()
    expect(Object.keys(publicDto).sort()).toEqual(['description', 'homepage', 'poster', 'website'])
  })

  it('font admin projection matches adminFontDto strict keys', () => {
    const row: FontRow = {
      id: '11111111-1111-4111-8111-111111111111',
      familyName: 'Inter',
      sourceName: 'inter.ttf',
      hash: 'abc',
      cssKey: 'inter-abc',
      storageDriver: 'local',
      chunkCount: 1,
      totalBytes: 100,
      etag: 'etag-1',
      createdAt: now,
    }
    const dto = toAdminFontDto(row)
    const parsed = adminFontDto.strict().safeParse(dto)
    expect(parsed.success, parsed.success ? '' : JSON.stringify(parsed.error.issues)).toBe(true)
    expect(Object.keys(dto).sort()).toEqual([
      'chunkCount',
      'createdAt',
      'cssKey',
      'etag',
      'familyName',
      'hash',
      'id',
      'sourceName',
      'storageDriver',
      'totalBytes',
    ])
  })
})
