import type { CorePluginEntry } from '@kobato/inkling/plugins/core-plugin-list'

import { CARDLESS_CORE_PLUGINS } from '@kobato/inkling/plugins/cardless-core-plugins'
import { GatedEmojiPickerPlugin } from '@kobato/inkling/plugins/EmojiPickerPlugin'
import InklingNestedEditorPlugin from '@kobato/inkling/plugins/InklingNestedEditorPlugin'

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
