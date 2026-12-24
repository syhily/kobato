import type { LexicalEditor } from 'lexical'

import { createTestEditor } from '@kobato/inkling/tests/utils/test-editor'
import { describe, expect, it } from 'vitest'

describe('createTestEditor root teardown', () => {
  let editor: LexicalEditor
  let rootElement: HTMLElement

  it('creates a dom editor whose root element is attached to the document', () => {
    editor = createTestEditor({ root: true, headless: false })
    const created = editor.getRootElement()
    if (!created) {
      throw new Error('expected createTestEditor to set a root element')
    }
    rootElement = created
    expect(rootElement.isConnected).toBe(true)
  })

  it('disconnects the editor and removes the root element after the test', () => {
    expect(editor.getRootElement()).toBeNull()
    expect(rootElement.isConnected).toBe(false)
  })
})
