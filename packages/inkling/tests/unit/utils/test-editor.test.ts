import { createTestEditor } from '@kobato/inkling/tests/utils/test-editor'
import { describe, expect, it } from 'vitest'

describe('createTestEditor root teardown', () => {
  it('creates a dom editor whose root element is attached to the document and is cleaned up when detached', () => {
    const editor = createTestEditor({ root: true, headless: false })
    const rootElement = editor.getRootElement()
    if (!rootElement) {
      throw new Error('expected createTestEditor to set a root element')
    }
    expect(rootElement.isConnected).toBe(true)

    editor.setRootElement(null)
    rootElement.remove()

    expect(editor.getRootElement()).toBeNull()
    expect(rootElement.isConnected).toBe(false)
  })
})
