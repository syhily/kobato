import { ExtendedTextNode, extendedTextNodeReplacement } from '@kobato/document/nodes/base/nodes/ExtendedTextNode'
import { TKNode } from '@kobato/document/nodes/base/nodes/TKNode'
import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import InklingEditor from '@kobato/inkling/components/InklingEditor'
import InklingErrorBoundary from '@kobato/inkling/components/InklingErrorBoundary'
import InklingNestedComposer from '@kobato/inkling/components/InklingNestedComposer'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { updateEditor } from '@kobato/inkling/tests/utils/test-editor'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { $createParagraphNode, $createTextNode, $getRoot, createEditor } from 'lexical'
import React from 'react'
import { describe, expect, it } from 'vitest'

const NESTED_NODES = [ExtendedTextNode, extendedTextNodeReplacement, TKNode]

describe('InklingNestedComposer', () => {
  it('renders a nested editable surface inside a parent composer', async () => {
    const nestedEditor = createEditor({
      namespace: 'nested',
      nodes: NESTED_NODES,
      onError: () => undefined,
    })

    await updateEditor(
      nestedEditor,
      () => {
        const root = $getRoot()
        root.append($createParagraphNode().append($createTextNode('nested content')))
      },
      { discrete: true },
    )

    render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <InklingNestedComposer initialEditor={nestedEditor}>
          <RichTextPlugin
            contentEditable={<ContentEditable data-testid="nested-editable" />}
            ErrorBoundary={InklingErrorBoundary}
            placeholder={null}
          />
        </InklingNestedComposer>
      </InklingComposerBase>,
    )

    const editable = screen.getByTestId('nested-editable')
    expect(editable).toBeInTheDocument()
    expect(nestedEditor.hasNode(ExtendedTextNode)).toBe(true)
    expect(nestedEditor.hasNode(TKNode)).toBe(true)
    await waitFor(() => {
      expect(editable).toHaveTextContent('nested content')
    })
  })

  it('keeps composer contexts available to card decorators and their nested editors', async () => {
    const initialEditorState = JSON.stringify({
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

    render(
      <InklingComposerBase initialEditorState={initialEditorState} nodes={TEST_COMPOSER_NODES}>
        <InklingEditor />
      </InklingComposerBase>,
    )

    fireEvent.click(await screen.findByTestId('image-card-populated'))

    expect(await screen.findByTestId('alt-toggle-button')).toBeInTheDocument()
  })
})
