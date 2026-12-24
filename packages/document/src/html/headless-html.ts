import type { ExportDOMDom, ExportDOMOptions } from '@kobato/document/nodes/base/export-dom'
import type { DefaultTransformsOptions } from '@kobato/document/transforms/default-transforms'
import type { CreateEditorArgs, LexicalNodeConfig, SerializedEditorState } from 'lexical'

import { resolveHeadlessDom } from '@kobato/document/html/headless-dom'
import { prepareHeadlessRenderEditor } from '@kobato/document/html/headless-editor'
import { htmlToLexical } from '@kobato/document/html/html-to-lexical/html-to-lexical'
import $convertToHtmlString from '@kobato/document/html/renderer/convert-to-html-string'
import { registerLoadedPasteDialect } from '@kobato/document/markdown/lazy-paste-dialect'
import { pasteDialect } from '@kobato/document/markdown/paste-dialect'
import { $getRoot } from 'lexical'

registerLoadedPasteDialect({ pasteDialect })

export { DEFAULT_HTML_NODES } from '@kobato/document/html/default-html-nodes'

export interface LexicalStateToHtmlOptions extends ExportDOMOptions {
  nodes?: LexicalNodeConfig[]
  onError?: (error: Error) => void
}

export async function lexicalStateToHtml(
  state: SerializedEditorState | string,
  options?: LexicalStateToHtmlOptions,
): Promise<string> {
  const { nodes, onError, ...renderOptions } = options ?? {}
  const dom = await resolveHeadlessDom(renderOptions.dom)

  const editor = prepareHeadlessRenderEditor(state, { nodes, onError })

  let html = ''
  editor.update(() => {
    html = $convertToHtmlString(editor, { ...renderOptions, dom })
  })

  return html
}

export interface HtmlToLexicalStateOptions {
  editorConfig?: CreateEditorArgs

  dom?: ExportDOMDom

  alignment?: DefaultTransformsOptions['alignment']
}

export async function htmlToLexicalState(
  html: string,
  options?: HtmlToLexicalStateOptions,
): Promise<SerializedEditorState> {
  const dom = await resolveHeadlessDom(options?.dom)
  return htmlToLexical(html, { dom, editorConfig: options?.editorConfig, alignment: options?.alignment })
}
export interface LexicalStateToPlainTextOptions {
  nodes?: LexicalNodeConfig[]

  onError?: (error: Error) => void
}

export function lexicalStateToPlainText(
  state: SerializedEditorState | string,
  options?: LexicalStateToPlainTextOptions,
): string {
  const editor = prepareHeadlessRenderEditor(state, {
    nodes: options?.nodes,
    onError: options?.onError,
  })

  let text = ''
  editor.update(() => {
    text = $getRoot().getTextContent()
  })
  return text.trimEnd()
}
