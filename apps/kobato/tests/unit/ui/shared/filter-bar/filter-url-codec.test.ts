import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { describe, expect, it } from 'vitest'

import { buildMyCommentFilterCodec } from '@/ui/account/filter-fields'
import { buildCommentFilterCodec } from '@/ui/comments/filter-fields'
import { buildPostFilterCodec } from '@/ui/posts/filter-fields'

const postCodec = buildPostFilterCodec({ categories: [], tags: [], authors: [] }, tZhCN)
const commentCodec = buildCommentFilterCodec(tZhCN)

describe('T5 filter URL codec explicit compatibility pins', () => {
  it('posts: maps hidden->unlisted, drops status=all, ignores author in URL, preserves unrelated params', () => {
    const url = postCodec.url!
    expect(url.fromSearch('?status=hidden&from=home', tZhCN)).toEqual([
      { field: 'status', value: 'unlisted', label: '不列出' },
    ])
    expect(url.fromSearch('?status=all&status=bogus&category=c1', tZhCN)).toEqual([
      { field: 'category', value: 'c1', label: 'c1' },
    ])
    // Original postFiltersToSearch writes non-empty filter.value verbatim (including 'all' if passed by a caller)
    expect(url.toSearch([{ field: 'status', value: 'draft', label: '草稿' }], '?foo=1&status=old')).toBe(
      '?foo=1&status=draft',
    )
    expect(url.toSearch([{ field: 'author', value: 'u1', label: 'A' }], '?from=x')).toBeNull()
    expect(url.toSearch([], '?tag=a&foo=1')).toBe('?foo=1')
  })

  it('comments: writes q+match and date+dateOp, drops unrelated params (preserveUnrelated=false), keeps unknown status raw', () => {
    const url = commentCodec.url!
    expect(url.fromSearch('?status=unknownVal&match=bad', tZhCN)).toEqual([
      { field: 'status', value: 'unknownVal', label: 'unknownVal' },
    ])
    const filters = url.fromSearch('?q=foo&match=bogus&date=2026-06-01&dateOp=bad', tZhCN)
    expect(url.toSearch(filters, '?unrelated=1&page=9')).toBe('?q=foo&match=contains&date=2026-06-01&dateOp=is-or-less')
    expect(url.toSearch([], '?status=pending&foo=bar')).toBe('')
  })

  it('account/my-comments: writes only q without match, preserves unrelated params, normalizes entity refs', () => {
    const codec = buildMyCommentFilterCodec([{ value: 'post:12', label: '标题十二' }], tZhCN)
    const url = codec.url!
    expect(url.fromSearch('?q=%20hi%20&entity=post:12', tZhCN)).toEqual([
      { field: 'page', value: 'post:12', label: '标题十二' },
      { field: 'text', value: JSON.stringify({ op: 'contains', value: 'hi' }), label: '包含「hi」' },
    ])
    const textPill = { field: 'text' as const, value: JSON.stringify({ op: 'contains', value: 'abc' }), label: 'abc' }
    expect(url.toSearch([textPill], '?keep=1')).toBe('?keep=1&q=abc')
    expect(url.toSearch([textPill], '?keep=1&match=old')).toBe('?keep=1&match=old&q=abc')
    expect(url.toSearch([], '?status=pending&entity=post%3A1&q=abc&keep=1')).toBe('?keep=1')
  })
})
