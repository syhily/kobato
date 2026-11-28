import { CARDLESS_CORE_PLUGINS } from '@kobato/inkling-internal/plugins/cardless-core-plugins'
import CardPickerHostPlugin from '@kobato/inkling-internal/plugins/CardPickerHostPlugin'
import {
  CorePluginList,
  type CorePluginEntry,
  type CorePluginScope,
} from '@kobato/inkling-internal/plugins/core-plugin-list'
import DragDropReorderPlugin from '@kobato/inkling-internal/plugins/DragDropReorderPlugin'

const insertAfter = (
  entries: readonly CorePluginEntry[],
  anchorKey: string,
  entry: CorePluginEntry,
): CorePluginEntry[] => {
  const index = entries.findIndex((candidate) => candidate.key === anchorKey)
  if (index < 0) {
    throw new Error(`Core plugin anchor "${anchorKey}" is missing`)
  }
  return [...entries.slice(0, index + 1), entry, ...entries.slice(index + 1)]
}

export const CORE_PLUGINS: readonly CorePluginEntry[] = insertAfter(
  insertAfter(CARDLESS_CORE_PLUGINS, 'external-control', {
    key: 'drag-drop-reorder',
    when: (scope) => scope.isDragReorderEnabled,
    render: () => <DragDropReorderPlugin />,
  }),
  'drag-drop-paste',
  {
    key: 'card-picker-host',

    when: (scope) => !scope.isNested && !scope.readOnly,
    render: () => <CardPickerHostPlugin />,
  },
)

export const CorePlugins = ({ scope }: { scope: CorePluginScope }) => {
  return <CorePluginList scope={scope} plugins={CORE_PLUGINS} />
}

export default CorePlugins
