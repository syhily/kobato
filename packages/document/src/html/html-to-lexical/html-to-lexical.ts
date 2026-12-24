import type { CreateEditorArgs, SerializedEditorState } from 'lexical'

import type { ExportDOMDom } from '../../nodes/base/export-dom'
import type { DefaultTransformsOptions } from '../../transforms/default-transforms'

import { registerDefaultTransforms } from '../../transforms/default-transforms'
import { MINIMAL_DOCUMENT } from '../../utils/initial-document'
import { createHeadlessHtmlEditor } from '../headless-editor'
import { $insertHtmlDocument } from './insert-html'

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
