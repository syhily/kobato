import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import BASIC_NODES from '@kobato/document/nodes/BasicNodes'
import MINIMAL_NODES from '@kobato/document/nodes/MinimalNodes'
import InklingCaptionEditor from '@kobato/inkling/components/InklingCaptionEditor'
import InklingComposerBase from '@kobato/inkling/components/InklingComposerBase'
import InklingNestedEditor from '@kobato/inkling/components/InklingNestedEditor'
import { TEST_COMPOSER_NODES } from '@kobato/inkling/tests/utils/composer-nodes'
import { render, screen } from '@testing-library/react'
import { createEditor, type CreateEditorArgs, type LexicalEditor } from 'lexical'
import React from 'react'
import { afterAll, describe, expect, it, vi } from 'vitest'

const ink_plugins_EmojiPickerPlugin = await import('@kobato/inkling/plugins/EmojiPickerPlugin')
vi.spyOn(ink_plugins_EmojiPickerPlugin, 'EmojiPickerPlugin').mockImplementation(
  unsafeCast<typeof ink_plugins_EmojiPickerPlugin.EmojiPickerPlugin>(() => <div data-testid="emoji-picker-plugin" />),
)
vi.spyOn(ink_plugins_EmojiPickerPlugin, 'default').mockImplementation(
  unsafeCast<typeof ink_plugins_EmojiPickerPlugin.default>(() => <div data-testid="emoji-picker-plugin" />),
)

afterAll(() => {
  vi.restoreAllMocks()
})

function createNestedEditor(nodes: CreateEditorArgs['nodes'] = BASIC_NODES): LexicalEditor {
  return createEditor({ namespace: 'nested', nodes, onError: () => undefined })
}

describe('emoji surface gating (isEmojiEnabled)', () => {
  it('InklingNestedEditor mounts the emoji typeahead by default', async () => {
    render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <InklingNestedEditor initialEditor={createNestedEditor()} />
      </InklingComposerBase>,
    )

    expect(await screen.findByTestId('emoji-picker-plugin')).not.toBeNull()
  })

  it('InklingNestedEditor omits the emoji typeahead when isEmojiEnabled is false', () => {
    render(
      <InklingComposerBase isEmojiEnabled={false} nodes={TEST_COMPOSER_NODES}>
        <InklingNestedEditor initialEditor={createNestedEditor()} />
      </InklingComposerBase>,
    )

    expect(screen.queryByTestId('emoji-picker-plugin')).toBeNull()
  })

  it('InklingCaptionEditor mounts the emoji typeahead by default', async () => {
    render(
      <InklingComposerBase nodes={TEST_COMPOSER_NODES}>
        <InklingCaptionEditor captionEditor={createNestedEditor(MINIMAL_NODES)} />
      </InklingComposerBase>,
    )

    expect(await screen.findByTestId('emoji-picker-plugin')).not.toBeNull()
  })

  it('InklingCaptionEditor omits the emoji typeahead when isEmojiEnabled is false', () => {
    render(
      <InklingComposerBase isEmojiEnabled={false} nodes={TEST_COMPOSER_NODES}>
        <InklingCaptionEditor captionEditor={createNestedEditor(MINIMAL_NODES)} />
      </InklingComposerBase>,
    )

    expect(screen.queryByTestId('emoji-picker-plugin')).toBeNull()
  })
})
