import type { ComposerKit } from '@kobato/inkling/tests/utils/composer-kit'
import type { CreateEditorArgs, LexicalEditor } from 'lexical'
import type { ReactNode } from 'react'

import BASIC_NODES from '@kobato/document/nodes/BasicNodes'
import MINIMAL_NODES from '@kobato/document/nodes/MinimalNodes'
import InklingCaptionEditor from '@kobato/inkling/components/InklingCaptionEditor'
import InklingNestedEditor from '@kobato/inkling/components/InklingNestedEditor'
import { solutionCard, twoColumnCard } from '@kobato/inkling/host-cards'
import { searchEmojis } from '@kobato/inkling/plugins/behaviour/emoji-completion'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { tick, updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { wrapWithInklingHost } from '@kobato/sdk/tests/utils/host'
import { act, screen } from '@testing-library/react'
import { $createParagraphNode, $createTextNode, $getRoot, createEditor } from 'lexical'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const EMPTY_DOM_RECT = new DOMRect(0, 0, 0, 0)

interface EmojiSurface {
  name: string
  nodes?: CreateEditorArgs['nodes']
  wrapper?: (tree: ReactNode) => ReactNode
  editor: (kit: ComposerKit) => Promise<LexicalEditor>
}

const EMOJI_MODES = [
  { enabled: undefined, expectsMenu: true, label: 'opens the emoji picker by default' },
  { enabled: true, expectsMenu: true, label: 'opens the emoji picker when isEmojiEnabled is true' },
  { enabled: false, expectsMenu: false, label: 'keeps the emoji picker closed when isEmojiEnabled is false' },
]

async function typeTrigger(editor: LexicalEditor): Promise<void> {
  await updateEditor(editor, () => {
    const root = $getRoot()
    const paragraph = $createParagraphNode()
    const text = $createTextNode(':smile')
    paragraph.append(text)
    root.append(paragraph)
    text.select(text.getTextContentSize(), text.getTextContentSize())
  })
  await tick()
}

function createNestedEditor(namespace: string, nodes: CreateEditorArgs['nodes']): LexicalEditor {
  return createEditor({ namespace, nodes, onError: () => undefined })
}

async function solutionCardEditor(kit: ComposerKit): Promise<LexicalEditor> {
  let contentEditor: LexicalEditor | null = null
  await kit.addCard(() => {
    const node = new solutionCard.node()
    contentEditor = node.__contentEditor
    return node
  })
  if (!contentEditor) {
    throw new Error('the solution card nested editor was not created')
  }
  return contentEditor
}

async function twoColumnLeftEditor(kit: ComposerKit): Promise<LexicalEditor> {
  let leftEditor: LexicalEditor | null = null
  await kit.addCard(() => {
    const node = new twoColumnCard.node()
    leftEditor = node.__leftEditor
    return node
  })
  if (!leftEditor) {
    throw new Error('the two-column card left editor was not created')
  }
  return leftEditor
}

const SURFACES: readonly EmojiSurface[] = [
  {
    name: 'the top-level InklingEditor',
    editor: (kit) => Promise.resolve(kit.editor),
  },
  {
    name: 'InklingNestedEditor',
    editor: async (kit) => {
      const nestedEditor = createNestedEditor('nested', BASIC_NODES)
      kit.render(<InklingNestedEditor initialEditor={nestedEditor} />)
      return nestedEditor
    },
  },
  {
    name: 'InklingCaptionEditor',
    editor: async (kit) => {
      const captionEditor = createNestedEditor('caption', MINIMAL_NODES)
      kit.render(<InklingCaptionEditor captionEditor={captionEditor} />)
      return captionEditor
    },
  },
  {
    name: 'the solution host card',
    nodes: [...TEST_COMPOSER_NODES, solutionCard.node],
    wrapper: (tree) => wrapWithInklingHost(tree),
    editor: solutionCardEditor,
  },
  {
    name: 'the two-column host card',
    nodes: [...TEST_COMPOSER_NODES, twoColumnCard.node],
    wrapper: (tree) => wrapWithInklingHost(tree),
    editor: twoColumnLeftEditor,
  },
]

describe('emoji surface gating (isEmojiEnabled)', () => {
  beforeEach(() => {
    Range.prototype.getBoundingClientRect = () => EMPTY_DOM_RECT
  })

  afterEach(() => {
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
  })

  describe.each(SURFACES)('$name', (surface) => {
    it.each(EMOJI_MODES)('$label', async ({ enabled, expectsMenu }) => {
      await searchEmojis('smile')
      const kit = await renderInComposer({
        composer: { isEmojiEnabled: enabled },
        nodes: surface.nodes,
        wrapper: surface.wrapper,
      })
      const editor = await surface.editor(kit)
      await typeTrigger(editor)
      await act(async () => {
        await tick()
      })

      if (expectsMenu) {
        expect(await screen.findByTestId('emoji-menu', {}, { timeout: 5000 })).toBeInTheDocument()
        return
      }

      expect(screen.queryByTestId('emoji-menu')).toBeNull()
    })
  })
})
