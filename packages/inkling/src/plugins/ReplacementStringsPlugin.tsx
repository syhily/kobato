import { ExtendedTextNode } from '@kobato/document/nodes/base/nodes/ExtendedTextNode'
import { $replacementStringTransform } from '@kobato/inkling/plugins/behaviour/replacement-strings'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { type LexicalEditor, TextNode } from 'lexical'
import { useEffect } from 'react'

function useReplacementStrings(editor: LexicalEditor) {
  useEffect(() => {
    const removeTextTransform = editor.registerNodeTransform(TextNode, $replacementStringTransform)

    let removeExtendedTextTransform: (() => void) | undefined
    if (editor.hasNode(ExtendedTextNode)) {
      removeExtendedTextTransform = editor.registerNodeTransform(ExtendedTextNode, $replacementStringTransform)
    }

    return () => {
      removeTextTransform()
      if (removeExtendedTextTransform) {
        removeExtendedTextTransform()
      }
    }
  }, [editor])
}

export default function ReplacementStringsPlugin() {
  const [editor] = useLexicalComposerContext()
  useReplacementStrings(editor)
  return null
}
