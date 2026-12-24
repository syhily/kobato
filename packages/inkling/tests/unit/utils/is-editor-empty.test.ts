import { createHeadlessEditor } from '@lexical/headless'
import { $createParagraphNode, $createTextNode, $getRoot, type LexicalEditor } from 'lexical'
import { beforeEach, describe, expect, it } from 'vitest'

import { isEditorEmpty } from '../../../src/utils/is-editor-empty'
import { updateEditor } from '../../utils/test-editor'

describe('isEditorEmpty', () => {
  let editor: LexicalEditor

  beforeEach(() => {
    editor = createHeadlessEditor({ onError: () => undefined })
  })

  it('returns true for an empty editor', () => {
    expect(isEditorEmpty(editor)).toBe(true)
  })

  it('returns false when the editor has content', async () => {
    await updateEditor(editor, () => {
      const paragraph = $createParagraphNode()
      paragraph.append($createTextNode('Hello'))
      $getRoot().append(paragraph)
    })

    expect(isEditorEmpty(editor)).toBe(false)
  })
})
