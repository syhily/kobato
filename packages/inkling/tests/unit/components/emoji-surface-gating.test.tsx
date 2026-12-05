import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import BASIC_NODES from '@kobato/document/nodes/BasicNodes'
import MINIMAL_NODES from '@kobato/document/nodes/MinimalNodes'
import InklingCaptionEditor from '@kobato/inkling/components/InklingCaptionEditor'
import InklingComposer from '@kobato/inkling/components/InklingComposer'
import InklingNestedEditor from '@kobato/inkling/components/InklingNestedEditor'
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
      <InklingComposer>
        <InklingNestedEditor initialEditor={createNestedEditor()} />
      </InklingComposer>,
    )

    expect(await screen.findByTestId('emoji-picker-plugin')).not.toBeNull()
  })

  it('InklingNestedEditor omits the emoji typeahead when isEmojiEnabled is false', () => {
    render(
      <InklingComposer isEmojiEnabled={false}>
        <InklingNestedEditor initialEditor={createNestedEditor()} />
      </InklingComposer>,
    )

    expect(screen.queryByTestId('emoji-picker-plugin')).toBeNull()
  })

  it('InklingCaptionEditor mounts the emoji typeahead by default', async () => {
    render(
      <InklingComposer>
        <InklingCaptionEditor captionEditor={createNestedEditor(MINIMAL_NODES)} />
      </InklingComposer>,
    )

    expect(await screen.findByTestId('emoji-picker-plugin')).not.toBeNull()
  })

  it('InklingCaptionEditor omits the emoji typeahead when isEmojiEnabled is false', () => {
    render(
      <InklingComposer isEmojiEnabled={false}>
        <InklingCaptionEditor captionEditor={createNestedEditor(MINIMAL_NODES)} />
      </InklingComposer>,
    )

    expect(screen.queryByTestId('emoji-picker-plugin')).toBeNull()
  })
})
