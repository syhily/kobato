import type { EmojiSearchResult } from '@kobato/inkling/plugins/behaviour/emoji-completion'
import type { EmojiLocale } from '@kobato/inkling/plugins/behaviour/emoji-search-index'

import InklingUiPrefsContext from '@kobato/inkling/context/InklingUiPrefsContext'
import { DEFAULT_LABELS } from '@kobato/inkling/labels/inkling-labels'
import { EmojiPickerPlugin } from '@kobato/inkling/plugins/EmojiPickerPlugin'
import { renderInComposer, type ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import { act } from '@testing-library/react'
import { KEY_DOWN_COMMAND } from 'lexical'
import { useMemo, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

const searchIndexMocks = vi.hoisted(() => ({
  searchEmojiDataset: vi.fn<(query: string, locale?: EmojiLocale) => Promise<readonly EmojiSearchResult[]>>(() =>
    Promise.resolve([]),
  ),
}))

vi.mock('@kobato/inkling/plugins/behaviour/emoji-search-index', () => ({
  searchEmojiDataset: searchIndexMocks.searchEmojiDataset,
}))

const typeaheadCapture = vi.hoisted(() => ({
  props: null as {
    onQueryChange: (query: string | null) => void
    options: Array<{ key: string }>
  } | null,
}))

vi.mock('@lexical/react/LexicalTypeaheadMenuPlugin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@lexical/react/LexicalTypeaheadMenuPlugin')>()
  return {
    ...actual,
    LexicalTypeaheadMenuPlugin: (props: {
      onQueryChange: (query: string | null) => void
      options: Array<{ key: string }>
    }) => {
      typeaheadCapture.props = props
      return null
    },
  }
})

interface MountedPlugin {
  rerender: (tree?: ReactNode) => void
  unmount: () => void
}

function mountPluginOn(kit: ComposerKit): MountedPlugin {
  const hook = kit.renderHook(() => EmojiPickerPlugin())
  return { rerender: () => hook.rerender(), unmount: hook.unmount }
}

function renderPluginOn(kit: ComposerKit, tree?: ReactNode): MountedPlugin {
  kit.render(tree ?? <EmojiPickerPlugin />)
  return {
    rerender: (next?: ReactNode) => kit.render(next ?? <EmojiPickerPlugin />),
    unmount: () => kit.render(null),
  }
}

function ComposerPrefs({ emojiLocale, children }: { emojiLocale: EmojiLocale; children: ReactNode }) {
  const prefs = useMemo(() => ({ darkMode: false, labels: DEFAULT_LABELS, emojiLocale }), [emojiLocale])
  return <InklingUiPrefsContext.Provider value={prefs}>{children}</InklingUiPrefsContext.Provider>
}

function grinningFixture(): EmojiSearchResult {
  return { unified: '1f600', emoji: '😀', names: ['grin', 'smile', 'grinning face'], addedIn: '1' }
}

describe('EmojiPickerPlugin', () => {
  it('loads the lazy search chunk once, not per mount', async () => {
    const first = renderPluginOn(await renderInComposer({ barePlugins: [] }))
    await act(async () => {
      typeaheadCapture.props?.onQueryChange('smi')
    })
    await vi.dynamicImportSettled()
    first.unmount()

    const second = renderPluginOn(await renderInComposer({ barePlugins: [] }))
    await act(async () => {
      typeaheadCapture.props?.onQueryChange('smi')
    })
    await vi.dynamicImportSettled()
    second.unmount()

    expect(searchIndexMocks.searchEmojiDataset).toHaveBeenCalledTimes(2)
    expect(searchIndexMocks.searchEmojiDataset).toHaveBeenLastCalledWith('smi', undefined)
  })

  it('registers the KEY_DOWN_COMMAND listener once and does not re-register on re-render', async () => {
    const kit = await renderInComposer({ barePlugins: [] })
    const registerSpy = vi.spyOn(kit.editor, 'registerCommand')
    const mounted = mountPluginOn(kit)
    mounted.rerender()
    mounted.rerender()
    const keyDownRegistrations = registerSpy.mock.calls.filter(([command]) => command === KEY_DOWN_COMMAND)
    expect(keyDownRegistrations).toHaveLength(1)
    mounted.unmount()
    registerSpy.mockRestore()
  })

  it('searches with the locale provided by the UI-prefs context', async () => {
    const kit = await renderInComposer({ emojiLocale: 'zh', barePlugins: [] })
    const mounted = renderPluginOn(kit)
    await act(async () => {
      typeaheadCapture.props?.onQueryChange('smi')
    })
    await vi.dynamicImportSettled()
    await act(async () => {
      await Promise.resolve()
    })

    expect(searchIndexMocks.searchEmojiDataset).toHaveBeenCalledWith('smi', 'zh')
    mounted.unmount()
  })

  it('re-registers the exact-match completion only when the context locale changes', async () => {
    const kit = await renderInComposer({ barePlugins: [] })
    const registerSpy = vi.spyOn(kit.editor, 'registerCommand')
    const tree = (emojiLocale: EmojiLocale) => (
      <ComposerPrefs emojiLocale={emojiLocale}>
        <EmojiPickerPlugin />
      </ComposerPrefs>
    )
    const mounted = renderPluginOn(kit, tree('zh'))
    mounted.rerender(tree('zh'))
    const countRegistrations = () => registerSpy.mock.calls.filter(([command]) => command === KEY_DOWN_COMMAND).length
    expect(countRegistrations()).toBe(1)

    mounted.rerender(tree('zh-hant'))
    expect(countRegistrations()).toBe(2)
    mounted.unmount()
    registerSpy.mockRestore()
  })

  it('applies only the latest query results when searches resolve out of order', async () => {
    const pending = new Map<string, (emojis: EmojiSearchResult[]) => void>()
    const searchMock = vi.mocked(searchIndexMocks.searchEmojiDataset)
    searchMock.mockImplementation(
      (query: string) =>
        new Promise<EmojiSearchResult[]>((resolve) => {
          pending.set(query, resolve)
        }),
    )

    try {
      const kit = await renderInComposer({ barePlugins: [] })
      const mounted = renderPluginOn(kit)
      await act(async () => typeaheadCapture.props?.onQueryChange('smi'))
      await act(async () => typeaheadCapture.props?.onQueryChange('smile'))
      await vi.dynamicImportSettled()
      await act(async () => {
        await Promise.resolve()
      })
      expect(pending.has('smi')).toBe(true)
      expect(pending.has('smile')).toBe(true)

      await act(async () => {
        pending.get('smile')?.([grinningFixture()])
      })
      expect(typeaheadCapture.props?.options.map((option) => option.key)).toEqual(['1f600'])

      await act(async () => {
        pending.get('smi')?.([{ unified: '1f604', emoji: '😄', names: ['smiling'], addedIn: '0.6' }])
      })
      expect(typeaheadCapture.props?.options.map((option) => option.key)).toEqual(['1f600'])
      mounted.unmount()
    } finally {
      searchMock.mockImplementation(() => Promise.resolve([]))
    }
  })

  it('clears the results when a search rejects instead of rejecting unhandled', async () => {
    const searchMock = vi.mocked(searchIndexMocks.searchEmojiDataset)
    const onUnhandled = vi.fn()
    process.on('unhandledRejection', onUnhandled)

    try {
      searchMock.mockResolvedValueOnce([grinningFixture()])
      const kit = await renderInComposer({ barePlugins: [] })
      const mounted = renderPluginOn(kit)
      await act(async () => {
        typeaheadCapture.props?.onQueryChange('smi')
      })
      await vi.dynamicImportSettled()
      await act(async () => {
        await Promise.resolve()
      })
      expect(typeaheadCapture.props?.options.map((option) => option.key)).toEqual(['1f600'])

      searchMock.mockRejectedValueOnce(new Error('search index unavailable'))
      await act(async () => {
        typeaheadCapture.props?.onQueryChange('smile')
      })
      await act(async () => {
        await Promise.resolve()
      })
      expect(typeaheadCapture.props?.options).toEqual([])
      expect(onUnhandled).not.toHaveBeenCalled()
      mounted.unmount()
    } finally {
      process.off('unhandledRejection', onUnhandled)
      searchMock.mockImplementation(() => Promise.resolve([]))
    }
  })
})
