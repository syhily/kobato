// @vitest-environment happy-dom

import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { FontsSettings } from '@kobato/api/floor/settings/types'
import type { ReactNode } from 'react'
import type { Mock } from 'vitest'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { BlogSettingsProvider } from '@kobato/sdk/document/blog-settings-context'
import { ORPCError } from '@orpc/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const settingsState = vi.hoisted(() => {
  const state: { fonts: FontsSettings | undefined; revalidate: Mock } = { fonts: undefined, revalidate: vi.fn() }
  return state
})

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router')
  return {
    ...actual,
    useRevalidator: () => ({ revalidate: settingsState.revalidate }),
  }
})

afterAll(() => {
  vi.restoreAllMocks()
})

import { toast } from 'sonner'
const toastMock = vi.mocked(toast)
import { flushMacrotask } from '@kobato/test/flush-macrotask'
import { wrapWithI18n } from '@tests/utils/i18n-render'

import { type SlotState, slotsReducer, useFontSlotsController } from '@/ui/fonts/font-slots'

function makeFonts(slots: Partial<Pick<FontsSettings, 'global' | 'post' | 'code'>>): FontsSettings {
  return {
    og: { family: '' },
    calendar: { family: '' },
    global: slots.global ?? [],
    post: slots.post ?? [],
    code: slots.code ?? [],
  }
}

describe('slotsReducer', () => {
  const base: SlotState = { global: ['a', 'b'], post: ['c'], code: [] }

  it('seeded replaces the whole state', () => {
    const next: SlotState = { global: ['x'], post: [], code: ['y'] }
    expect(slotsReducer(base, { type: 'seeded', slots: next })).toBe(next)
  })

  it('setSlot replaces one slot and preserves the others', () => {
    expect(slotsReducer(base, { type: 'setSlot', slot: 'global', ids: ['b', 'a'] })).toEqual({
      global: ['b', 'a'],
      post: ['c'],
      code: [],
    })
  })

  it('reorder moves an id within its slot', () => {
    expect(slotsReducer(base, { type: 'reorder', slot: 'global', from: 0, to: 1 })).toEqual({
      global: ['b', 'a'],
      post: ['c'],
      code: [],
    })
  })

  it('move appends to the target slot when the index is undefined', () => {
    expect(slotsReducer(base, { type: 'move', fontId: 'x', target: 'post', index: undefined }).post).toEqual(['c', 'x'])
  })

  it('move inserts at the given index', () => {
    expect(slotsReducer(base, { type: 'move', fontId: 'x', target: 'post', index: 0 }).post).toEqual(['x', 'c'])
  })

  it('move clamps an out-of-range index to the end', () => {
    expect(slotsReducer(base, { type: 'move', fontId: 'x', target: 'post', index: 99 }).post).toEqual(['c', 'x'])
  })

  it('move dedupes an id already present in the target slot', () => {
    expect(slotsReducer(base, { type: 'move', fontId: 'a', target: 'global', index: 2 }).global).toEqual(['b', 'a'])
  })

  it('move removes the id from the source slot on a cross-slot move', () => {
    const next = slotsReducer(base, { type: 'move', fontId: 'a', target: 'post', index: undefined, from: 'global' })
    expect(next.global).toEqual(['b'])
    expect(next.post).toEqual(['c', 'a'])
  })

  it('move with from === target repositions within the one slot', () => {
    const next = slotsReducer(base, { type: 'move', fontId: 'a', target: 'global', index: 2, from: 'global' })
    expect(next.global).toEqual(['b', 'a'])
    expect(next.post).toEqual(['c'])
  })

  it('remove filters the id from the given slot only', () => {
    expect(slotsReducer(base, { type: 'remove', slot: 'global', fontId: 'a' })).toEqual({
      global: ['b'],
      post: ['c'],
      code: [],
    })
  })

  it('does not mutate the input state', () => {
    const frozen: SlotState = { global: ['a', 'b'], post: ['c'], code: [] }
    const snapshot = structuredClone(frozen)
    slotsReducer(frozen, { type: 'move', fontId: 'a', target: 'post', index: 0, from: 'global' })
    slotsReducer(frozen, { type: 'remove', slot: 'global', fontId: 'a' })
    expect(frozen).toEqual(snapshot)
  })
})

describe('useFontSlotsController', () => {
  function makeWrapper() {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
    return function Wrapper({ children }: { children: ReactNode }) {
      const bundle =
        settingsState.fonts === undefined ? undefined : { ...TEST_BLOG_SETTINGS_BUNDLE, fonts: settingsState.fonts }
      return (
        <QueryClientProvider client={client}>
          <BlogSettingsProvider value={bundle}>{wrapWithI18n(children)}</BlogSettingsProvider>
        </QueryClientProvider>
      )
    }
  }

  beforeEach(() => {
    vi.clearAllMocks()
    settingsState.fonts = undefined
  })

  it('seeds the slots from the document settings fonts section', () => {
    settingsState.fonts = makeFonts({ global: ['a'], post: ['b'] })
    installStubKobato({})
    const { result } = renderHook(() => useFontSlotsController(), { wrapper: makeWrapper() })
    expect(result.current.slots).toEqual({ global: ['a'], post: ['b'], code: [] })
  })

  it('leaves the slots empty while the fonts section is absent', () => {
    installStubKobato({})
    const { result } = renderHook(() => useFontSlotsController(), { wrapper: makeWrapper() })
    expect(result.current.slots).toEqual({ global: [], post: [], code: [] })
  })

  it('reseeds when the settings section changes while idle', () => {
    settingsState.fonts = makeFonts({ global: ['a'] })
    installStubKobato({})
    const { result, rerender } = renderHook(() => useFontSlotsController(), { wrapper: makeWrapper() })
    settingsState.fonts = makeFonts({ global: ['a', 'b'] })
    rerender()
    expect(result.current.slots.global).toEqual(['a', 'b'])
  })

  it('skips the reseed while a setSlot mutation is in flight, then seeds again once it settles', async () => {
    let resolveSetSlot!: (value: unknown) => void
    const stub = installStubKobato({
      'admin.fonts.setSlot': () =>
        new Promise((resolve) => {
          resolveSetSlot = resolve
        }),
    })
    settingsState.fonts = makeFonts({ global: ['a'] })
    const { result, rerender } = renderHook(() => useFontSlotsController(), { wrapper: makeWrapper() })

    await act(async () => {
      result.current.moveToSlot('x', 'global', undefined)
    })
    await waitFor(() => expect(stub.callsFor('admin.fonts.setSlot')).toHaveLength(1))
    expect(result.current.slots.global).toEqual(['a', 'x'])

    settingsState.fonts = makeFonts({ global: ['a'] })
    rerender()
    expect(result.current.slots.global).toEqual(['a', 'x'])

    await act(async () => {
      resolveSetSlot({})
    })
    settingsState.fonts = makeFonts({ global: ['a', 'x', 'y'] })
    rerender()
    expect(result.current.slots.global).toEqual(['a', 'x', 'y'])
  })

  it('releases the guard and reseeds after a failed mutation', async () => {
    let rejectSetSlot!: (err: unknown) => void
    const descriptor: ErrorMessageDescriptor = { messageKey: 'error.api.internal', fallbackMessage: 'boom' }
    const stub = installStubKobato({
      'admin.fonts.setSlot': () =>
        new Promise((_, reject) => {
          rejectSetSlot = reject
        }),
    })
    settingsState.fonts = makeFonts({ global: ['a'] })
    const { result, rerender } = renderHook(() => useFontSlotsController(), { wrapper: makeWrapper() })

    await act(async () => {
      result.current.moveToSlot('x', 'global', undefined)
    })
    await waitFor(() => expect(stub.callsFor('admin.fonts.setSlot')).toHaveLength(1))
    expect(result.current.slots.global).toEqual(['a', 'x'])

    await act(async () => {
      rejectSetSlot(new ORPCError('INTERNAL_SERVER_ERROR', { message: 'boom', data: { descriptor } }))
    })
    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith('槽位更新失败', expect.anything()))

    settingsState.fonts = makeFonts({ global: ['a'] })
    rerender()
    expect(result.current.slots.global).toEqual(['a'])
  })

  it('serializes rapid persists so the server receives them in dispatch order (audit P1-19)', async () => {
    const resolvers: Array<() => void> = []
    const stub = installStubKobato({
      'admin.fonts.setSlot': () =>
        new Promise((resolve) => {
          resolvers.push(() => resolve({}))
        }),
    })
    settingsState.fonts = makeFonts({ global: ['a', 'b', 'c'] })
    const { result } = renderHook(() => useFontSlotsController(), { wrapper: makeWrapper() })

    await act(async () => {
      result.current.reorder('global', 0, 2)
    })
    expect(result.current.slots.global).toEqual(['b', 'c', 'a'])
    await waitFor(() =>
      expect(stub.callsFor('admin.fonts.setSlot')).toEqual([{ slot: 'global', fontIds: ['b', 'c', 'a'] }]),
    )

    await act(async () => {
      result.current.reorder('global', 0, 1)
    })
    expect(result.current.slots.global).toEqual(['c', 'b', 'a'])
    await act(async () => {
      await flushMacrotask()
    })
    expect(stub.callsFor('admin.fonts.setSlot')).toEqual([{ slot: 'global', fontIds: ['b', 'c', 'a'] }])

    await act(async () => {
      resolvers[0]!()
    })
    await waitFor(() =>
      expect(stub.callsFor('admin.fonts.setSlot')).toEqual([
        { slot: 'global', fontIds: ['b', 'c', 'a'] },
        { slot: 'global', fontIds: ['c', 'b', 'a'] },
      ]),
    )
  })

  it('a failed persist does not strand the queue — the next drag still goes out', async () => {
    const rejecters: Array<(err: unknown) => void> = []
    const descriptor: ErrorMessageDescriptor = { messageKey: 'error.api.internal', fallbackMessage: 'boom' }
    const stub = installStubKobato({
      'admin.fonts.setSlot': () =>
        new Promise((_, reject) => {
          rejecters.push((err: unknown) => reject(err))
        }),
    })
    settingsState.fonts = makeFonts({ global: ['a', 'b'] })
    const { result } = renderHook(() => useFontSlotsController(), { wrapper: makeWrapper() })

    await act(async () => {
      result.current.reorder('global', 0, 1)
    })
    await waitFor(() => expect(stub.callsFor('admin.fonts.setSlot')).toEqual([{ slot: 'global', fontIds: ['b', 'a'] }]))
    await act(async () => {
      rejecters[0]!(new ORPCError('INTERNAL_SERVER_ERROR', { message: 'boom', data: { descriptor } }))
    })
    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith('槽位更新失败', expect.anything()))

    await act(async () => {
      result.current.remove('global', 'a')
    })
    await waitFor(() =>
      expect(stub.callsFor('admin.fonts.setSlot')).toEqual([
        { slot: 'global', fontIds: ['b', 'a'] },
        { slot: 'global', fontIds: ['b'] },
      ]),
    )
  })

  it('persists both slots on a cross-slot move', async () => {
    const stub = installStubKobato({ 'admin.fonts.setSlot': () => ({}) })
    settingsState.fonts = makeFonts({ global: ['a'], post: ['b'] })
    const { result } = renderHook(() => useFontSlotsController(), { wrapper: makeWrapper() })
    await act(async () => {
      result.current.moveToSlot('a', 'post', undefined, 'global')
    })
    expect(result.current.slots).toEqual({ global: [], post: ['b', 'a'], code: [] })
    await waitFor(() =>
      expect(stub.callsFor('admin.fonts.setSlot')).toEqual([
        { slot: 'global', fontIds: [] },
        { slot: 'post', fontIds: ['b', 'a'] },
      ]),
    )
  })

  it('rejects a duplicate move with a toast and does not persist', () => {
    const stub = installStubKobato({ 'admin.fonts.setSlot': () => ({}) })
    settingsState.fonts = makeFonts({ global: ['a'] })
    const { result } = renderHook(() => useFontSlotsController(), { wrapper: makeWrapper() })
    act(() => {
      result.current.moveToSlot('a', 'global', undefined)
    })
    expect(toastMock.error).toHaveBeenCalledWith('该字体已在目标槽位中')
    expect(stub.callsFor('admin.fonts.setSlot')).toHaveLength(0)
    expect(result.current.slots.global).toEqual(['a'])
  })

  it('rejects moves beyond the slot cap', () => {
    const stub = installStubKobato({ 'admin.fonts.setSlot': () => ({}) })
    settingsState.fonts = makeFonts({ global: ['1', '2', '3', '4', '5', '6', '7', '8'] })
    const { result } = renderHook(() => useFontSlotsController(), { wrapper: makeWrapper() })
    act(() => {
      result.current.moveToSlot('9', 'global', undefined)
    })
    expect(toastMock.error).toHaveBeenCalledWith('每个槽位最多 8 个字体')
    expect(stub.callsFor('admin.fonts.setSlot')).toHaveLength(0)
  })

  it('reorder commits and persists the new order', async () => {
    const stub = installStubKobato({ 'admin.fonts.setSlot': () => ({}) })
    settingsState.fonts = makeFonts({ global: ['a', 'b'] })
    const { result } = renderHook(() => useFontSlotsController(), { wrapper: makeWrapper() })
    await act(async () => {
      result.current.reorder('global', 0, 1)
    })
    expect(result.current.slots.global).toEqual(['b', 'a'])
    await waitFor(() => expect(stub.callsFor('admin.fonts.setSlot')).toEqual([{ slot: 'global', fontIds: ['b', 'a'] }]))
  })

  it('remove filters the id and persists', async () => {
    const stub = installStubKobato({ 'admin.fonts.setSlot': () => ({}) })
    settingsState.fonts = makeFonts({ global: ['a', 'b'] })
    const { result } = renderHook(() => useFontSlotsController(), { wrapper: makeWrapper() })
    await act(async () => {
      result.current.remove('global', 'a')
    })
    expect(result.current.slots.global).toEqual(['b'])
    await waitFor(() => expect(stub.callsFor('admin.fonts.setSlot')).toEqual([{ slot: 'global', fontIds: ['b'] }]))
  })
})
