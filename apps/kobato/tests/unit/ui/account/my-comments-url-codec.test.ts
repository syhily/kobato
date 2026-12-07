import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { describe, expect, it } from 'vitest'

import type { ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'

import { buildMyCommentFilterFields, myCommentFilterCodec } from '@/ui/account/filter-fields'

const codec = myCommentFilterCodec
const urlCodec = codec.url!
const fields = buildMyCommentFilterFields([{ value: 'post:1', label: 'Post One' }], tZhCN)
const bareFields = buildMyCommentFilterFields([], tZhCN)
const fromSearch = (search: string) => urlCodec.fromSearch(search, tZhCN, fields)

describe('my-comment codec fromSearch — exact param names', () => {
  it('parses status, entity and q into pills', () => {
    expect(fromSearch('?status=pending&q=hello&entity=post:1')).toEqual([
      { field: 'status', value: 'pending', label: '待审' },
      { field: 'page', value: 'post:1', label: 'Post One' },
      {
        field: 'text',
        value: JSON.stringify({ op: 'contains', value: 'hello' }),
        label: '包含「hello」',
      },
    ])
  })

  it('ignores status=all and unknown statuses', () => {
    expect(fromSearch('?status=all')).toEqual([])
    expect(fromSearch('?status=bogus')).toEqual([])
  })

  it('falls back to the serialized entity value when the field options have no match', () => {
    expect(urlCodec.fromSearch('?entity=post:9', tZhCN, bareFields)).toEqual([
      { field: 'page', value: 'post:9', label: 'post:9' },
    ])
  })

  it('ignores entities that fail to parse', () => {
    expect(fromSearch('?entity=garbage')).toEqual([])
    expect(fromSearch('?entity=post:')).toEqual([])
  })

  it('trims the q param before building the text pill', () => {
    const filters = fromSearch('?q=%20spaced%20')
    expect(filters).toHaveLength(1)
    expect(filters[0]).toMatchObject({ field: 'text', value: JSON.stringify({ op: 'contains', value: 'spaced' }) })
  })
})

describe('my-comment codec toSearch — exact param names', () => {
  it('round-trips the parsed pills back to status/entity/q', () => {
    expect(urlCodec.toSearch(fromSearch('?status=pending&q=hello&entity=post:1'), '')).toBe(
      '?status=pending&entity=post%3A1&q=hello',
    )
  })

  it('returns null when the URL already matches, preserving unrelated params', () => {
    expect(urlCodec.toSearch(fromSearch('?status=pending'), '?status=pending&foo=bar')).toBeNull()
  })

  it('deletes only the governed params when pills are cleared', () => {
    expect(urlCodec.toSearch([], '?status=pending&q=hello&entity=post:1&foo=bar')).toBe('?foo=bar')
  })

  it('drops the status param for an all pill and drops q for a whitespace-only text pill', () => {
    const all: ActiveFilter<'status' | 'page' | 'text'>[] = [{ field: 'status', value: 'all', label: '全部' }]
    expect(urlCodec.toSearch(all, '?status=pending')).toBe('')
    const transient: ActiveFilter<'status' | 'page' | 'text'>[] = [
      { field: 'status', value: 'pending', label: '待审' },
      { field: 'text', value: JSON.stringify({ op: 'contains', value: '   ' }), label: '内容' },
    ]
    expect(urlCodec.toSearch(transient, '?q=hello&status=pending')).toBe('?status=pending')
  })

  it('returns null when nothing changes for a transient empty text pill', () => {
    const transient: ActiveFilter<'status' | 'page' | 'text'>[] = [
      { field: 'text', value: JSON.stringify({ op: 'contains', value: '' }), label: '内容' },
    ]
    expect(urlCodec.toSearch(transient, '')).toBeNull()
  })
})

describe('myCommentFilterCodec.toQuery — the my-comments query shape', () => {
  it('derives status, entity and the trimmed q from the pills', () => {
    expect(codec.toQuery(fromSearch('?status=pending&q=hello&entity=post:1'), fields)).toEqual({
      status: 'pending',
      entity: 'post:1',
      q: 'hello',
    })
  })

  it('stays empty when no pills are active', () => {
    expect(codec.toQuery([], fields)).toEqual({})
  })

  it('drops an all status pill, a whitespace-only text pill and keeps the entity pill', () => {
    const filters: ActiveFilter<'status' | 'page' | 'text'>[] = [
      { field: 'status', value: 'all', label: '全部' },
      { field: 'page', value: 'post:1', label: 'Post One' },
      { field: 'text', value: JSON.stringify({ op: 'contains', value: '   ' }), label: '内容' },
    ]
    expect(codec.toQuery(filters, fields)).toEqual({ entity: 'post:1' })
  })
})
