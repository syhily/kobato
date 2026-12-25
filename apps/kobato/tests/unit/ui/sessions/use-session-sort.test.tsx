import { renderHookInDataRouter } from '@tests/utils/data-router'
import { act } from 'react'
import { describe, expect, it } from 'vitest'

// @vitest-environment jsdom
import type { SessionSortState } from '@/ui/sessions/sort'

import { SESSION_SORT_OPTIONS } from '@/ui/sessions/sort'
import { useSessionSort } from '@/ui/sessions/use-session-sort'

function setup(initialSearch = '', defaultSort?: string) {
  return renderHookInDataRouter(
    () => useSessionSort({ sortOptions: SESSION_SORT_OPTIONS, ...(defaultSort === undefined ? {} : { defaultSort }) }),
    { initialPath: `/admin/security/sessions${initialSearch === '' ? '' : `?${initialSearch}`}` },
  )
}

describe('ui/admin/sessions/useSessionSort', () => {
  it('defaults to the first option', () => {
    const { result } = setup()
    expect(result.current.sort).toEqual({ field: 'lastActive', direction: 'desc' })
  })

  it('uses the provided default sort field', () => {
    const { result } = setup('', 'userName')
    expect(result.current.sort).toEqual({ field: 'userName', direction: 'asc' })
  })

  it('parses a sort param with default direction', () => {
    const { result } = setup('sort=loginTime')
    expect(result.current.sort).toEqual({ field: 'loginTime', direction: 'desc' })
  })

  it('parses a reversed sort param', () => {
    const { result } = setup('sort=-lastActive')
    expect(result.current.sort).toEqual({ field: 'lastActive', direction: 'asc' })
  })

  it('falls back to default for an unknown sort param', () => {
    const { result } = setup('sort=unknown')
    expect(result.current.sort).toEqual({ field: 'lastActive', direction: 'desc' })
  })

  it('setSort removes the param when matching the default', async () => {
    const { result, router } = setup('sort=loginTime')
    const next: SessionSortState = { field: 'lastActive', direction: 'desc' }
    await act(async () => {
      result.current.setSort(next)
    })
    expect(new URLSearchParams(router.state.location.search).get('sort')).toBeNull()
  })

  it('setSort writes the serialized reverse direction into the URL', async () => {
    const { result, router } = setup()
    await act(async () => {
      result.current.setSort({ field: 'lastActive', direction: 'asc' })
    })
    expect(new URLSearchParams(router.state.location.search).get('sort')).toBe('-lastActive')
  })

  it('setSort writes a non-default field without a prefix', async () => {
    const { result, router } = setup()
    await act(async () => {
      result.current.setSort({ field: 'userName', direction: 'asc' })
    })
    expect(new URLSearchParams(router.state.location.search).get('sort')).toBe('userName')
  })

  it('keeps unrelated search params intact on navigation', async () => {
    const { result, router } = setup('page=3')
    await act(async () => {
      result.current.setSort({ field: 'userName', direction: 'desc' })
    })
    const params = new URLSearchParams(router.state.location.search)
    expect(params.get('sort')).toBe('-userName')
    expect(params.get('page')).toBe('3')
  })
})
