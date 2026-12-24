import type { CorePluginEntry } from './core-plugin-list'

import { CARDLESS_CORE_PLUGINS } from './cardless-core-plugins'
import { GatedEmojiPickerPlugin } from './EmojiPickerPlugin'
import InklingNestedEditorPlugin from './InklingNestedEditorPlugin'

export const NESTED_CORE_PLUGINS: readonly CorePluginEntry[] = [
  ...CARDLESS_CORE_PLUGINS,
  {
    key: 'nested-editor-protocol',
    when: (scope) => scope.nestedEditorProtocol !== undefined,
    render: ({ nestedEditorProtocol }) =>
      nestedEditorProtocol ? <InklingNestedEditorPlugin {...nestedEditorProtocol} /> : null,
  },
  { key: 'emoji-picker', render: () => <GatedEmojiPickerPlugin /> },
]
