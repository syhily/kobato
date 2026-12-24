import type { ReactNode } from 'react'

import { decorateCardNode } from '@kobato/document/nodes/card-decorate-slot'
import { ImageNode } from '@kobato/document/nodes/ImageNode'
import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import InklingEditor from '@kobato/inkling/components/InklingEditor'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { render, screen } from '@testing-library/react'
import { $getRoot, type LexicalEditor, type LexicalNode } from 'lexical'
import { describe, expect, it } from 'vitest'

const IMAGE_CARD_SEED = JSON.stringify({
  root: {
    children: [
      {
        type: 'image',
        version: 1,
        src: '/image.png',
        width: 100,
        height: 100,
        title: '',
        alt: 'Example image',
        caption: '',
        cardWidth: 'regular',
        href: '',
      },
    ],
    direction: null,
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
})

function EditorProbe({ onEditor }: { onEditor: (editor: LexicalEditor) => void }) {
  const [editor] = useLexicalComposerContext()
  onEditor(editor)
  return null
}

describe('InklingComposerBase card decoration', () => {
  it('decorates the initial card node with no adapter wiring in the entry', async () => {
    let mountedEditor: LexicalEditor | undefined
    render(
      <InklingComposerBase initialEditorState={IMAGE_CARD_SEED} nodes={TEST_COMPOSER_NODES}>
        <InklingEditor />
        <EditorProbe
          onEditor={(editor) => {
            mountedEditor = editor
          }}
        />
      </InklingComposerBase>,
    )

    expect(await screen.findByTestId('image-card-populated')).toBeInTheDocument()

    const cardNode: LexicalNode | null | undefined = mountedEditor
      ?.getEditorState()
      .read(() => $getRoot().getFirstChild())
    if (!mountedEditor || !(cardNode instanceof ImageNode)) {
      throw new Error('the mounted composer editor did not decorate the seeded image card')
    }
    const decorated: ReactNode = mountedEditor.getEditorState().read(() => decorateCardNode(cardNode))
    expect(decorated).not.toBeNull()
  })
})
