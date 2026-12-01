import type { NestedEditorSpec } from '@kobato/document/nodes/base/card-specs'
import type { EditorState, LexicalEditor } from 'lexical'
import type { ReactNode } from 'react'

import { TWO_COLUMN_NODE_TYPE } from '@kobato/api/floor/lexical/node-whitelist'
import {
  renderTwoColumnCard,
  TWO_COLUMN_CARD_CLASSES,
  TWO_COLUMN_CARD_PROPERTIES,
  TWO_COLUMN_NESTED_EDITORS,
} from '@kobato/document/headless/cards/two-column'
import { BASIC_TRANSFORMERS } from '@kobato/document/markdown/transformers-core'
import { generateDecoratorNode } from '@kobato/document/nodes/base/generate-decorator-node'
import { defineCard } from '@kobato/document/nodes/cards/host-cards'
import InklingComposableEditor from '@kobato/inkling/components/InklingComposableEditor'
import InklingNestedComposer from '@kobato/inkling/components/InklingNestedComposer'
import { inklingHostCardMatches } from '@kobato/inkling/host-cards/menu-matches'
import EDITOR_BASE_NODES from '@kobato/inkling/nodes/DefaultNodes'
import { CARDLESS_CORE_PLUGINS } from '@kobato/inkling/plugins/cardless-core-plugins'
import { useInklingI18n } from '@kobato/sdk/context/InklingHostContext'
import { Columns2Icon } from 'lucide-react'

const twoColumnNestedEditors = [
  { ...TWO_COLUMN_NESTED_EDITORS[0]!, nodes: EDITOR_BASE_NODES, nullable: true },
  { ...TWO_COLUMN_NESTED_EDITORS[1]!, nodes: EDITOR_BASE_NODES, nullable: true },
] as const satisfies readonly NestedEditorSpec[]

export class BaseTwoColumnNode extends generateDecoratorNode({
  nodeType: TWO_COLUMN_NODE_TYPE,
  properties: TWO_COLUMN_CARD_PROPERTIES,
  defaultRenderFn: renderTwoColumnCard,
}) {
  declare __leftEditor: LexicalEditor | null
  declare __leftEditorInitialState: EditorState | undefined
  declare __rightEditor: LexicalEditor | null
  declare __rightEditorInitialState: EditorState | undefined
}

export type TwoColumnCardNode = InstanceType<typeof BaseTwoColumnNode>

export function TwoColumnPaneView({ side, children }: { side: 'left' | 'right'; children?: ReactNode }) {
  return (
    <div className={TWO_COLUMN_CARD_CLASSES.pane} data-pt-two-column-pane="" data-side={side}>
      {children}
    </div>
  )
}

function TwoColumnPane({
  editor,
  initialState,
  side,
  placeholder,
}: {
  editor: LexicalEditor
  initialState?: EditorState
  side: 'left' | 'right'
  placeholder: string
}) {
  return (
    <TwoColumnPaneView side={side}>
      <InklingNestedComposer
        initialEditor={editor}
        initialEditorState={initialState}
        // oxlint-disable-next-line typescript/no-deprecated
        initialNodes={EDITOR_BASE_NODES}
      >
        <InklingComposableEditor
          corePlugins={CARDLESS_CORE_PLUGINS}
          inheritStyles={true}
          isDragEnabled={false}
          markdownTransformers={BASIC_TRANSFORMERS}
          placeholderText={placeholder}
        />
      </InklingNestedComposer>
    </TwoColumnPaneView>
  )
}

export function TwoColumnCardView({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <section className={TWO_COLUMN_CARD_CLASSES.root} data-pt-two-column="">
      {left}
      {right}
    </section>
  )
}

function TwoColumnCardComponent({ node }: { node: TwoColumnCardNode }) {
  const { t } = useInklingI18n()
  if (!node.__leftEditor || !node.__rightEditor) {
    return null
  }
  return (
    <TwoColumnCardView
      left={
        <TwoColumnPane
          editor={node.__leftEditor}
          initialState={node.__leftEditorInitialState}
          placeholder={t('admin.editor.cards.twoColumn.left')}
          side="left"
        />
      }
      right={
        <TwoColumnPane
          editor={node.__rightEditor}
          initialState={node.__rightEditorInitialState}
          placeholder={t('admin.editor.cards.twoColumn.right')}
          side="right"
        />
      }
    />
  )
}

export const twoColumnCard = defineCard({
  nodeType: TWO_COLUMN_NODE_TYPE,
  baseNode: BaseTwoColumnNode,
  nestedEditors: twoColumnNestedEditors,
  decorateTarget: { width: 'regular' },
  insert: { openInEditMode: true },
  menu: [
    {
      label: 'Two columns',
      labelKey: 'host.two-column',
      desc: 'Two side-by-side columns, each edited independently',
      icon: Columns2Icon,
      command: 'insert',
      insertParams: {},
      matches: [...inklingHostCardMatches.twoColumn],
      priority: 18,
    },
  ],
  toolbarLabel: TWO_COLUMN_NODE_TYPE,
  render(node) {
    return <TwoColumnCardComponent node={node} />
  },
})
