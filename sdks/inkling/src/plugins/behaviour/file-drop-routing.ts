import type { FileUploader } from '@kobato/inkling-internal/context/InklingHostIntegrationContext'
import type { CardUploadType } from '@kobato/inkling-internal/nodes/cards/card-declaration'
import type { LexicalEditor } from 'lexical'

import { cardFactsUploadType, resolveAllCardFacts } from '@kobato/inkling-internal/nodes/cards/card-facts'
import { getRegisteredNodeMap } from '@kobato/inkling-internal/utils/lexical-internals'

export interface ClaimedFile {
  type: string | undefined
  file: File
}

export interface CardUploadEntry {
  uploadType?: CardUploadType
}

export function getAcceptableMimeTypes(
  cardNodes: ReadonlyArray<[string, CardUploadEntry]>,
  uploadFileTypes: FileUploader['fileTypes'],
): Record<string, string[]> {
  const acceptableMimeTypes: Record<string, string[]> = {}
  for (const [nodeType, card] of cardNodes) {
    if (card.uploadType) {
      acceptableMimeTypes[nodeType] = uploadFileTypes?.[card.uploadType]?.mimeTypes ?? []
    }
  }
  return acceptableMimeTypes
}
export function getEditorAcceptableMimeTypes(
  editor: LexicalEditor,
  uploadFileTypes: FileUploader['fileTypes'],
): Record<string, string[]> {
  const registeredNodeTypes = new Set(getRegisteredNodeMap(editor).keys())
  const uploadEntries: [string, CardUploadEntry][] = resolveAllCardFacts()
    .filter((facts) => registeredNodeTypes.has(facts.nodeType))
    .map((facts) => [facts.nodeType, { uploadType: cardFactsUploadType(facts) }])
  return getAcceptableMimeTypes(uploadEntries, uploadFileTypes)
}

export function claimDroppedFiles(files: File[], acceptableMimeTypes: Record<string, string[]>): ClaimedFile[] {
  const claimed: ClaimedFile[] = []
  for (const file of files) {
    const type = Object.keys(acceptableMimeTypes).find((nodeType) => acceptableMimeTypes[nodeType].includes(file.type))
    if (type) {
      claimed.push({ type, file })
    }
  }
  return claimed
}
