import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useEffect } from 'react'

import { $replaceTypography } from './behaviour/typography'
import { registerUpdateScan } from './behaviour/update-scan'

export const TypographyPlugin = () => {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    return registerUpdateScan(editor, {
      dirty: 'leaves',
      tag: 'history-push',
      scan: (dirtyLeaves) => $replaceTypography(dirtyLeaves),
    })
  }, [editor])

  return null
}

export default TypographyPlugin
