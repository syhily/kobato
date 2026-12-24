import { getRegisteredNodeMap } from '@kobato/document/utils/lexical-internals'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useEffect } from 'react'

import { $replaceDashes } from './behaviour/em-en-dash'
import { registerUpdateScan } from './behaviour/update-scan'

export const EmEnDashPlugin = () => {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    const supportsHrShortcut = [...getRegisteredNodeMap(editor).values()].some(
      ({ klass }) => klass.getType() === 'horizontalrule',
    )

    return registerUpdateScan(editor, {
      dirty: 'leaves',
      tag: 'history-push',
      scan: (dirtyLeaves) => $replaceDashes(dirtyLeaves, supportsHrShortcut),
    })
  }, [editor])

  return null
}

export default EmEnDashPlugin
