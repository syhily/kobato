import '@kobato/inkling/register-card-decorate-adapter'
import type { LexicalEditor } from 'lexical'

import { parseAssetUrlPath, STORAGE_ROUTE_PREFIX } from '@kobato/api/floor/assets/asset-url'
import { OPEN_IMAGE_LIBRARY_COMMAND } from '@kobato/document/nodes/cards/card-commands'
import { INSERT_IMAGE_COMMAND } from '@kobato/document/nodes/ImageNode'
import { KobatoImageNode } from '@kobato/inkling/host-cards'
import { INSERT_CARD_COMMAND } from '@kobato/inkling/plugins/behaviour/commands'
import { COMMAND_PRIORITY_HIGH } from 'lexical'

export function toSiteOwnedImageSrc(publicUrl: string): string {
  try {
    const parsed = parseAssetUrlPath(new URL(publicUrl, window.location.origin).pathname)
    if (parsed?.route === STORAGE_ROUTE_PREFIX) {
      return `${STORAGE_ROUTE_PREFIX}${parsed.key}`
    }
  } catch {}
  return publicUrl
}

export function registerKobatoImageInsertCommands(editor: LexicalEditor): () => void {
  const unregisterInsert = editor.registerCommand(
    INSERT_IMAGE_COMMAND,
    (dataset) => {
      if (typeof dataset !== 'object' || dataset === null) {
        return false
      }
      editor.dispatchCommand(INSERT_CARD_COMMAND, { cardNode: new KobatoImageNode(dataset) })
      return true
    },
    COMMAND_PRIORITY_HIGH,
  )
  const unregisterLibrary = editor.registerCommand(
    OPEN_IMAGE_LIBRARY_COMMAND,
    () => {
      editor.dispatchCommand(INSERT_CARD_COMMAND, { cardNode: new KobatoImageNode({}), openPicker: true })
      return true
    },
    COMMAND_PRIORITY_HIGH,
  )
  return () => {
    unregisterInsert()
    unregisterLibrary()
  }
}
