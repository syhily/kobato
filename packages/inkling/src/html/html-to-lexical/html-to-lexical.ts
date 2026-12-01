import type { ExportDOMDom } from '@kobato/inkling/nodes/base/export-dom'
import type { DefaultTransformsOptions } from '@kobato/inkling/transforms/default-transforms'
import type { CreateEditorArgs, SerializedEditorState } from 'lexical'

import { createHeadlessHtmlEditor } from '@kobato/inkling/html/headless-editor'
import { $insertHtmlDocument } from '@kobato/inkling/html/html-to-lexical/insert-html'
import { registerDefaultTransforms } from '@kobato/inkling/transforms/default-transforms'
import { MINIMAL_DOCUMENT } from '@kobato/inkling/utils/initial-document'

export interface htmlToLexicalOptions {
  dom: ExportDOMDom
  editorConfig?: CreateEditorArgs
  alignment?: DefaultTransformsOptions['alignment']
}

/* c8 ignore next -- V8 creates a phantom branch for the export */
export function htmlToLexical(html: string, options: htmlToLexicalOptions): SerializedEditorState {
  if (!html?.trim()) {
    return MINIMAL_DOCUMENT
  }

  const editor = createHeadlessHtmlEditor({ merge: 'wholesale', editorConfig: options.editorConfig })

  const doc = options.dom.window.document.implementation.createHTMLDocument('')
  doc.body.innerHTML = html.trim()

  registerDefaultTransforms(editor, { alignment: options.alignment })
  editor.update(
    () => {
      $insertHtmlDocument(editor, doc)
    },
    { discrete: true },
  )

  const editorState = editor.getEditorState()

  return editorState.toJSON()
}
