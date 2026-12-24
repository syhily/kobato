import type { CreateEditorArgs, LexicalEditor, LexicalNodeConfig, SerializedEditorState } from 'lexical'

import { createHeadlessEditor } from '@lexical/headless'

import { DEFAULT_CONFIG } from '../nodes/base/inkling-default-nodes'
import { registerRemoveAtLinkNodesTransform } from '../transforms/remove-at-link-nodes'
import { DEFAULT_HTML_NODES } from './default-html-nodes'

export const defaultOnError = (_error: Error): void => undefined

export type HeadlessEditorSpec =
  | { merge: 'additive'; nodes?: LexicalNodeConfig[]; onError?: (error: Error) => void }
  | { merge: 'wholesale'; editorConfig?: CreateEditorArgs }

export function createHeadlessHtmlEditor(spec: HeadlessEditorSpec): LexicalEditor {
  if (spec.merge === 'additive') {
    return createHeadlessEditor({
      nodes: [...DEFAULT_HTML_NODES, ...(spec.nodes ?? [])],
      onError: spec.onError ?? defaultOnError,
    })
  }

  const defaultEditorConfig = {
    nodes: [...DEFAULT_HTML_NODES],
    html: DEFAULT_CONFIG.html,
    onError: defaultOnError,
  }
  return createHeadlessEditor(Object.assign({}, defaultEditorConfig, spec.editorConfig))
}

export function prepareHeadlessRenderEditor(
  state: SerializedEditorState | string,
  { nodes, onError }: { nodes?: LexicalNodeConfig[]; onError?: (error: Error) => void } = {},
): LexicalEditor {
  const editor = createHeadlessHtmlEditor({ merge: 'additive', nodes, onError })
  editor.setEditorState(editor.parseEditorState(state))
  registerRemoveAtLinkNodesTransform(editor)
  return editor
}
