import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useCallback, useEffect } from 'react'

import { useInklingHostEssentials } from '../context/InklingHostIntegrationContext'
import { registerDragOverSuppression, registerFileDropCommands } from './behaviour/file-drop'
function DragDropPastePlugin() {
  const [editor] = useLexicalComposerContext()
  const { fileUploader } = useInklingHostEssentials()

  const hasUploader = useCallback(() => !!fileUploader, [fileUploader])
  const fileTypes = useCallback(() => fileUploader?.fileTypes, [fileUploader])

  useEffect(() => registerFileDropCommands(editor, { hasUploader, fileTypes }), [editor, hasUploader, fileTypes])
  useEffect(() => registerDragOverSuppression(editor), [editor])

  return null
}

export default DragDropPastePlugin
