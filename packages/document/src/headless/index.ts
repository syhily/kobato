export type { EditorState, SerializedEditorState } from 'lexical'

export {
  DEFAULT_HTML_NODES,
  htmlToLexicalState,
  lexicalStateToHtml,
  lexicalStateToPlainText,
} from '../html/headless-html'
export type {
  HtmlToLexicalStateOptions,
  LexicalStateToHtmlOptions,
  LexicalStateToPlainTextOptions,
} from '../html/headless-html'

export { createHeadingIdTracker } from '../utils/heading-id-tracker'

export type { ExportDOMDom } from '../nodes/base/export-dom'
export { generateDecoratorNode } from '../nodes/base/generate-decorator-node'
export type { DecoratorNodeProperty } from '../nodes/base/card-specs'

export type { CardImportSpec } from '../nodes/base/import-spec'
export { commentStateToMarkdown, markdownToCommentState } from './comment-markdown'
export { COMMENT_EDITOR_NODES } from '../markdown/comment-nodes'
export { lexicalStateToMarkdown, markdownToLexicalState } from '../markdown/round-trip'
export type { MarkdownRoundTripOptions } from '../markdown/round-trip'
export type { HostCard } from '../nodes/cards/host-cards'
