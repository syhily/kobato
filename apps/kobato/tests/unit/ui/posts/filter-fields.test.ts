import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { describe, expect, it } from 'vitest'

import { type ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'
import { deriveStatusQueryFields, POST_STATUS_QUERY_MAP } from '@/ui/design/components/filter-bar/status-fields'
import {
  buildPostFilterCodec,
  type PostFilterFieldKey,
  postFiltersFromSearch as postFiltersFromSearchBase,
  postFiltersToSearch,
} from '@/ui/posts/filter-fields'

const codec = buildPostFilterCodec(
  {
    categories: [{ id: 'c-1', name: '前端' }],
    tags: ['react'],
    authors: [{ id: 'u-1', name: '雨帆' }],
  },
  tZhCN,
)
const fields = codec.fields
const postFiltersFromSearch = (search: string) => postFiltersFromSearchBase(search, tZhCN)

function fieldSpec(key: PostFilterFieldKey) {
  const field = fields.find((f) => f.key === key)
  if (field?.kind !== 'options') {
    throw new Error(`expected an options field for ${key}`)
  }
  return field
}

const deriveStatusFields = (status: string) => deriveStatusQueryFields(status, POST_STATUS_QUERY_MAP)

describe('ui/admin/posts/deriveStatusFields', () => {
  it('maps all to the normal (unfiltered) flags', () => {
    expect(deriveStatusFields('all')).toEqual({ deletedStatus: 'normal' })
  })

  it('maps published to published + visible', () => {
    expect(deriveStatusFields('published')).toEqual({ deletedStatus: 'normal', published: true, visible: true })
  })

  it('maps draft to unpublished', () => {
    expect(deriveStatusFields('draft')).toEqual({ deletedStatus: 'normal', published: false })
  })

  it('maps unlisted to published + visible=false', () => {
    expect(deriveStatusFields('unlisted')).toEqual({ deletedStatus: 'normal', published: true, visible: false })
  })

  it('maps deleted to the deleted flag only', () => {
    expect(deriveStatusFields('deleted')).toEqual({ deletedStatus: 'deleted' })
  })

  it('maps an unknown status to the unfiltered query', () => {
    expect(deriveStatusFields('bogus')).toEqual({ deletedStatus: 'normal' })
  })
})

describe('ui/admin/posts/buildPostFilterFields — toQuery projections', () => {
  it('projects every status value onto the list query input', () => {
    const status = fieldSpec('status')
    expect(status.toQuery('published')).toEqual({ deletedStatus: 'normal', published: true, visible: true })
    expect(status.toQuery('draft')).toEqual({ deletedStatus: 'normal', published: false })
    expect(status.toQuery('unlisted')).toEqual({ deletedStatus: 'normal', published: true, visible: false })
    expect(status.toQuery('deleted')).toEqual({ deletedStatus: 'deleted' })
  })

  it('keeps the unlisted leg among the status options', () => {
    const status = fieldSpec('status')
    expect(status.options.map((o) => [o.value, o.label])).toEqual([
      ['published', '已发布'],
      ['draft', '草稿'],
      ['unlisted', '不列出'],
      ['deleted', '已删除'],
    ])
  })

  it('projects the category pill onto categoryId', () => {
    const category = fieldSpec('category')
    expect(category.options).toEqual([{ value: 'c-1', label: '前端' }])
    expect(category.toQuery('c-1')).toEqual({ categoryId: 'c-1' })
  })

  it('projects the tag pill onto tag', () => {
    const tag = fieldSpec('tag')
    expect(tag.options).toEqual([{ value: 'react', label: 'react' }])
    expect(tag.toQuery('react')).toEqual({ tag: 'react' })
  })

  it('projects the author pill onto authorId', () => {
    const author = fieldSpec('author')
    expect(author.options).toEqual([{ value: 'u-1', label: '雨帆' }])
    expect(author.toQuery('u-1')).toEqual({ authorId: 'u-1' })
  })
})

describe('ui/admin/posts/buildPostFilterCodec — the typed list query', () => {
  it('merges the active pills into the PostsFilterQuery', () => {
    const pills: ActiveFilter<PostFilterFieldKey>[] = [
      { field: 'status', value: 'unlisted', label: '不列出' },
      { field: 'category', value: 'c-1', label: '前端' },
      { field: 'tag', value: 'react', label: 'react' },
      { field: 'author', value: 'u-1', label: '雨帆' },
    ]
    expect(codec.toQuery(pills)).toEqual({
      deletedStatus: 'normal',
      published: true,
      visible: false,
      categoryId: 'c-1',
      tag: 'react',
      authorId: 'u-1',
    })
  })

  it('yields the wire-accepted boolean for a published pill', () => {
    const query = codec.toQuery([{ field: 'status', value: 'published', label: '已发布' }])
    expect(query.published).toBe(true)
    expect(query.visible).toBe(true)
    expect(query.deletedStatus).toBe('normal')
  })

  it('returns an empty query when no pills are active', () => {
    expect(codec.toQuery([])).toEqual({})
  })
})

describe('ui/admin/posts/postFiltersFromSearch', () => {
  it('seeds no pills from an empty search', () => {
    expect(postFiltersFromSearch('')).toEqual([])
  })

  it('seeds status, category and tag pills from the URL', () => {
    expect(postFiltersFromSearch('?status=published&category=c-1&tag=react')).toEqual([
      { field: 'status', value: 'published', label: '已发布' },
      { field: 'category', value: 'c-1', label: 'c-1' },
      { field: 'tag', value: 'react', label: 'react' },
    ])
  })

  it.each(['published', 'draft', 'unlisted', 'deleted'])('accepts the %s status from the URL', (value) => {
    const pills = postFiltersFromSearch(`?status=${value}`)
    expect(pills).toHaveLength(1)
    expect(pills[0]).toMatchObject({ field: 'status', value })
  })

  it('maps the pre-rename hidden status to unlisted (fix-review)', () => {
    expect(postFiltersFromSearch('?status=hidden')).toEqual([{ field: 'status', value: 'unlisted', label: '不列出' }])
  })

  it('ignores unknown and all statuses', () => {
    expect(postFiltersFromSearch('?status=unknown')).toEqual([])
    expect(postFiltersFromSearch('?status=all')).toEqual([])
  })
})

describe('ui/admin/posts/postFiltersToSearch', () => {
  it('returns null when the URL already matches the pills', () => {
    const pills: ActiveFilter<PostFilterFieldKey>[] = [{ field: 'status', value: 'draft', label: '草稿' }]
    expect(postFiltersToSearch(pills, '?status=draft')).toBeNull()
    expect(postFiltersToSearch([], '')).toBeNull()
  })

  it('writes the active URL-backed pills into the search', () => {
    const pills: ActiveFilter<PostFilterFieldKey>[] = [
      { field: 'status', value: 'deleted', label: '已删除' },
      { field: 'tag', value: 'react', label: 'react' },
    ]
    expect(postFiltersToSearch(pills, '')).toBe('?status=deleted&tag=react')
  })

  it('replaces a stale status and drops cleared pills', () => {
    const pills: ActiveFilter<PostFilterFieldKey>[] = [{ field: 'category', value: 'c-1', label: '前端' }]
    expect(postFiltersToSearch(pills, '?status=draft')).toBe('?category=c-1')
  })

  it('clears the search entirely when the last pill is removed', () => {
    expect(postFiltersToSearch([], '?status=deleted')).toBe('')
  })

  it('ignores UI-local pills and preserves unrelated params', () => {
    const pills: ActiveFilter<PostFilterFieldKey>[] = [{ field: 'author', value: 'u-1', label: '雨帆' }]
    expect(postFiltersToSearch(pills, '?from=dashboard')).toBeNull()
    expect(postFiltersToSearch([{ field: 'status', value: 'draft', label: '草稿' }, ...pills], '?from=dashboard')).toBe(
      '?from=dashboard&status=draft',
    )
  })
})
