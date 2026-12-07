import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { describe, expect, it } from 'vitest'

import type { ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'

import {
  buildCommentFilterFields,
  commentFilterCodec,
  commentFiltersFromSearch,
  commentFiltersToSearch,
  parseCommentFiltersFromSearchParams,
  type CommentFilterFieldKey,
} from '@/ui/comments/filter-fields'

const fields = buildCommentFilterFields(tZhCN)
const fromSearch = (search: string) => commentFiltersFromSearch(search, tZhCN)

describe('commentFiltersFromSearch — exact param names', () => {
  it('parses status, pageKey, userId, q/match and date/dateOp into pills', () => {
    const search =
      '?status=pending&pageKey=pid-1&userId=42&q=foo&match=does-not-contain&date=2026-06-01&dateOp=is-greater'
    const filters = fromSearch(search)
    expect(filters).toHaveLength(5)
    expect(filters[0]).toEqual({ field: 'status', value: 'pending', label: '待审核' })
    expect(filters[1]).toEqual({ field: 'page', value: 'pid-1', label: 'pid-1' })
    expect(filters[2]).toEqual({ field: 'author', value: '42', label: '42' })
    expect(filters[3]).toEqual({
      field: 'text',
      value: JSON.stringify({ op: 'does-not-contain', value: 'foo' }),
      label: '不包含「foo」',
    })
    expect(filters[4]).toMatchObject({
      field: 'date',
      value: JSON.stringify({ date: '2026-06-01', op: 'is-greater' }),
    })
  })

  it('falls back to the contains operator when match is missing or invalid', () => {
    const filters = fromSearch('?q=foo&match=bogus')
    expect(filters).toHaveLength(1)
    expect(filters[0]).toMatchObject({ field: 'text', value: JSON.stringify({ op: 'contains', value: 'foo' }) })
  })

  it('falls back to the default date operator when dateOp is missing or invalid', () => {
    const filters = fromSearch('?date=2026-06-01&dateOp=bogus')
    expect(filters).toHaveLength(1)
    expect(filters[0]).toMatchObject({ field: 'date', value: JSON.stringify({ date: '2026-06-01', op: 'is-or-less' }) })
  })

  it('ignores status=all and keeps unknown statuses with their raw value', () => {
    expect(fromSearch('?status=all')).toEqual([])
    expect(fromSearch('?status=bogus')).toEqual([{ field: 'status', value: 'bogus', label: 'bogus' }])
  })
})

describe('commentFiltersToSearch — exact param names', () => {
  it('round-trips the parsed pills back to the same params', () => {
    const search =
      '?status=pending&pageKey=pid-1&userId=42&q=foo&match=does-not-contain&date=2026-06-01&dateOp=is-greater'
    expect(commentFiltersToSearch(fromSearch(search), '')).toBe(search)
  })

  it('returns null when the URL already matches the pills', () => {
    expect(commentFiltersToSearch(fromSearch('?status=pending'), '?status=pending')).toBeNull()
    expect(commentFiltersToSearch([], '')).toBeNull()
  })

  it('normalizes a missing dateOp once', () => {
    expect(commentFiltersToSearch(fromSearch('?date=2026-06-01'), '?date=2026-06-01')).toBe(
      '?date=2026-06-01&dateOp=is-or-less',
    )
  })

  it('rebuilds the search from scratch, dropping unrelated params', () => {
    const pills: ActiveFilter<CommentFilterFieldKey>[] = [{ field: 'page', value: 'p-1', label: 'p-1' }]
    expect(commentFiltersToSearch(pills, '?tab=x&pageKey=old')).toBe('?pageKey=p-1')
  })

  it('clears the search when the last pill is removed', () => {
    expect(commentFiltersToSearch([], '?status=pending&q=foo')).toBe('')
  })

  it('skips the status param for an all pill and never throws on malformed pills', () => {
    const all: ActiveFilter<CommentFilterFieldKey>[] = [{ field: 'status', value: 'all', label: '全部' }]
    expect(commentFiltersToSearch(all, '?status=pending')).toBe('')
    const malformed: ActiveFilter<CommentFilterFieldKey>[] = [{ field: 'text', value: '{not json', label: '内容' }]
    expect(commentFiltersToSearch(malformed, '?q=foo')).toBe('')
  })
})

describe('parseCommentFiltersFromSearchParams', () => {
  it('accepts URLSearchParams directly and returns no pills for an empty search', () => {
    expect(parseCommentFiltersFromSearchParams(new URLSearchParams(), tZhCN)).toEqual([])
    expect(parseCommentFiltersFromSearchParams(new URLSearchParams('status=approved'), tZhCN)).toEqual([
      { field: 'status', value: 'approved', label: '已审核' },
    ])
  })
})

describe('commentFilterCodec.toQuery — the typed list query', () => {
  it('merges every active field’s toQuery patch', () => {
    const filters: ActiveFilter<CommentFilterFieldKey>[] = [
      { field: 'status', value: 'pending', label: '待审核' },
      { field: 'page', value: 'page-1', label: 'Page' },
      { field: 'author', value: 'user-42', label: 'Author' },
      { field: 'text', value: JSON.stringify({ op: 'contains', value: 'foo' }), label: 'Text' },
      { field: 'date', value: JSON.stringify({ date: '2024-03-15', op: 'is-greater' }), label: 'Date' },
    ]

    const expectedEnd = new Date('2024-03-15')
    expectedEnd.setHours(23, 59, 59, 999)
    expect(commentFilterCodec.toQuery(filters, fields)).toEqual({
      status: 'pending',
      pageKey: 'page-1',
      userId: 'user-42',
      q: 'foo',
      match: 'contains',
      createdAfter: expectedEnd.toISOString(),
    })
  })

  it('contributes nothing for empty codec defaults (fresh instant-added pills)', () => {
    const filters: ActiveFilter<CommentFilterFieldKey>[] = [
      { field: 'text', value: JSON.stringify({ op: 'contains', value: '' }), label: '内容' },
      { field: 'date', value: JSON.stringify({ date: '', op: 'is-or-less' }), label: '时间' },
    ]
    expect(commentFilterCodec.toQuery(filters, fields)).toEqual({})
  })

  it('returns the typed CommentsFilterQuery for a parsed search', () => {
    expect(commentFilterCodec.toQuery(fromSearch('?status=approved&q=foo&match=does-not-contain'), fields)).toEqual({
      status: 'approved',
      q: 'foo',
      match: 'does-not-contain',
    })
  })
})
