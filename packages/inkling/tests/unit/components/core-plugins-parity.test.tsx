import InklingComposableEditor from '@kobato/inkling/components/InklingComposableEditor'
import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import InklingEditor from '@kobato/inkling/components/InklingEditor'
import { CORE_PLUGINS } from '@kobato/inkling/plugins/CorePlugins'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const captured = vi.hoisted(() => ({ plugins: undefined as unknown }))

vi.mock('@kobato/inkling/plugins/core-plugin-list', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@kobato/inkling/plugins/core-plugin-list')>()
  return {
    ...actual,
    CorePluginList: ({ plugins }: { plugins: unknown }) => {
      captured.plugins = plugins
      return null
    },
  }
})

const PRE_CHANGE_CORE_PLUGIN_KEYS = [
  'rich-text',
  'link',
  'autolink',
  'on-change',
  'history',
  'behaviour',
  'markdown-shortcut',
  'floating-toolbar',
  'drag-drop-paste',
  'card-picker-host',
  'external-control',
  'drag-drop-reorder',
  'restrict-content',
  'editor-event-blur',
  'editor-event-focus',
  'markdown-paste',
  'tk',
  'focus-mode',
]

describe('core plugin list parity', () => {
  it('pins CORE_PLUGINS to the pre-split key list, in order', () => {
    expect(CORE_PLUGINS.map((entry) => entry.key)).toEqual(PRE_CHANGE_CORE_PLUGIN_KEYS)
  })

  it('a consumer passing CORE_PLUGINS gets exactly that list rendered at the top level', () => {
    render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <InklingComposableEditor corePlugins={CORE_PLUGINS} />
      </InklingComposerBase>,
    )
    expect(captured.plugins).toBe(CORE_PLUGINS)
  })

  it('InklingEditor defaults to the full CORE_PLUGINS list', () => {
    render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <InklingEditor />
      </InklingComposerBase>,
    )
    expect(captured.plugins).toBe(CORE_PLUGINS)
  })
})
