import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { describe, expect, it } from 'vitest'

import { type ActiveFilter } from '@/ui/design/components/filter-bar/filter-pills-reducer'
import { deriveStatusQueryFields, PAGE_STATUS_QUERY_MAP } from '@/ui/design/components/filter-bar/status-fields'
import { buildPageFilterCodec, type PageFilterFieldKey } from '@/ui/pages/filter-fields'

const deriveStatusFields = (status: string) => deriveStatusQueryFields(status, PAGE_STATUS_QUERY_MAP)

const codec = buildPageFilterCodec([{ id: 'u-1', name: '雨帆' }], tZhCN)
const fields = codec.fields

function fieldSpec(key: PageFilterFieldKey) {
  const field = fields.find((f) => f.key === key)
  if (field?.kind !== 'options') {
    throw new Error(`expected an options field for ${key}`)
  }
  return field
}

describe('ui/admin/pages/buildPageFilterCodec — the typed list query', () => {
  it('merges the active pills into the PagesFilterQuery', () => {
    const pills: ActiveFilter<PageFilterFieldKey>[] = [
      { field: 'status', value: 'draft', label: '草稿' },
      { field: 'author', value: 'u-1', label: '雨帆' },
    ]
    expect(codec.toQuery(pills)).toEqual({
      deletedStatus: 'normal',
      published: false,
      authorId: 'u-1',
    })
  })

  it('yields the wire-accepted boolean for a published pill', () => {
    const query = codec.toQuery([{ field: 'status', value: 'published', label: '已发布' }])
    expect(query.published).toBe(true)
    expect(query.deletedStatus).toBe('normal')
  })

  it('returns an empty query when no pills are active', () => {
    expect(codec.toQuery([])).toEqual({})
  })
})

describe('ui/admin/pages/deriveStatusFields', () => {
  it('maps all to the normal (unfiltered) flags', () => {
    expect(deriveStatusFields('all')).toEqual({ deletedStatus: 'normal' })
  })

  it('maps published to published', () => {
    expect(deriveStatusFields('published')).toEqual({ deletedStatus: 'normal', published: true })
  })

  it('maps draft to unpublished', () => {
    expect(deriveStatusFields('draft')).toEqual({ deletedStatus: 'normal', published: false })
  })

  it('maps deleted to the deleted flag only', () => {
    expect(deriveStatusFields('deleted')).toEqual({ deletedStatus: 'deleted' })
  })

  it('maps an unknown status to the unfiltered query', () => {
    expect(deriveStatusFields('bogus')).toEqual({ deletedStatus: 'normal' })
  })
})

describe('ui/admin/pages/buildPageFilterFields — toQuery projections', () => {
  it('projects every status value onto the list query input', () => {
    const status = fieldSpec('status')
    expect(status.options.map((o) => [o.value, o.label])).toEqual([
      ['published', '已发布'],
      ['draft', '草稿'],
      ['deleted', '已删除'],
    ])
    expect(status.toQuery('published')).toEqual({ deletedStatus: 'normal', published: true })
    expect(status.toQuery('draft')).toEqual({ deletedStatus: 'normal', published: false })
    expect(status.toQuery('deleted')).toEqual({ deletedStatus: 'deleted' })
  })

  it('projects the author pill onto authorId', () => {
    const author = fieldSpec('author')
    expect(author.options).toEqual([{ value: 'u-1', label: '雨帆' }])
    expect(author.toQuery('u-1')).toEqual({ authorId: 'u-1' })
  })
})
