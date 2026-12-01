export type { EditorState, SerializedEditorState } from 'lexical'

export {
  DEFAULT_HTML_NODES,
  htmlToLexicalState,
  lexicalStateToHtml,
  lexicalStateToPlainText,
} from '@kobato/document/html/headless-html'
export type {
  HtmlToLexicalStateOptions,
  LexicalStateToHtmlOptions,
  LexicalStateToPlainTextOptions,
} from '@kobato/document/html/headless-html'

export { createHeadingIdTracker } from '@kobato/document/utils/heading-id-tracker'
export { slugify } from '@kobato/document/utils/slugify'

export type { ExportDOMDom } from '@kobato/document/nodes/base/export-dom'
export { generateDecoratorNode } from '@kobato/document/nodes/base/generate-decorator-node'
export type { DecoratorNodeProperty } from '@kobato/document/nodes/base/card-specs'

export type { CardImportSpec } from '@kobato/document/nodes/base/import-spec'
export { commentStateToMarkdown, markdownToCommentState } from '@kobato/document/headless/comment-markdown'
export { COMMENT_EDITOR_NODES } from '@kobato/document/markdown/comment-nodes'
export { lexicalStateToMarkdown, markdownToLexicalState } from '@kobato/document/markdown/round-trip'
export type { MarkdownRoundTripOptions } from '@kobato/document/markdown/round-trip'
export type { HostCard } from '@kobato/document/nodes/cards/host-cards'
