import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { ImageNode } from '@kobato/document/nodes/ImageNode'
import { registerPasteHandler } from '@kobato/inkling/plugins/behaviour/register-paste-handler'
import { createEditor, PASTE_COMMAND, type LexicalEditor } from 'lexical'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

function createTestEditor() {
  return createEditor({
    namespace: 'test',
    nodes: [ImageNode],
    onError: () => undefined,
  })
}

describe('registerPasteHandler', () => {
  let editor: LexicalEditor

  beforeEach(() => {
    editor = createTestEditor()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('registers a paste command listener and returns a cleanup function', () => {
    const cleanup = registerPasteHandler(editor, {})

    expect(typeof cleanup).toBe('function')
    cleanup()
  })

  it('swallows paste events originating from a card input until cleanup', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    const cleanup = registerPasteHandler(editor, {})

    const event = testFixture<ClipboardEvent>({ target: input })
    expect(editor.dispatchCommand(PASTE_COMMAND, event)).toBe(true)

    cleanup()

    expect(editor.dispatchCommand(PASTE_COMMAND, testFixture<ClipboardEvent>({ target: input }))).toBe(false)
  })

  it('lets paste events from ordinary targets fall through to Lexical', () => {
    const cleanup = registerPasteHandler(editor, {})

    const event = testFixture<ClipboardEvent>({ target: document.body })
    expect(editor.dispatchCommand(PASTE_COMMAND, event)).toBe(false)

    cleanup()
  })
})
