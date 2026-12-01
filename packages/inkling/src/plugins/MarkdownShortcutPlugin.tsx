import { MINIMAL_TRANSFORMERS } from '@kobato/document/markdown/transformers-core'
import { type Transformer } from '@lexical/markdown'
import { MarkdownShortcutPlugin as LexicalMarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin'

export default function MarkdownShortcutPlugin({
  transformers = MINIMAL_TRANSFORMERS,
}: { transformers?: readonly Transformer[] } = {}) {
  return LexicalMarkdownShortcutPlugin({ transformers: [...transformers] })
}
