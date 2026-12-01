import type { LexicalEditorState, LexicalNodeJson } from '@kobato/api/floor/lexical/schema'
import type { Database } from '@kobato/db/sqlite/database'

import { visitLexicalNodes } from '@kobato/api/floor/lexical/walk'
import { idFromString } from '@kobato/api/floor/utils/id'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { findImagesByIds, updateImageNote } from '@kobato/db/sqlite/operations/content/image'

interface ImageNodeView extends LexicalNodeJson {
  src: string
  alt: string
  width: number | null
  height: number | null
  thumbhash?: string
  storagePath?: string
  imageId?: string
}

export async function syncLibraryImageBlocks(db: Database, state: LexicalEditorState): Promise<void> {
  const targets: ImageNodeView[] = []
  visitLexicalNodes(state, (node) => {
    if (node.type === 'image') {
      targets.push(unsafeCast<ImageNodeView>(node))
    }
  })
  if (targets.length === 0) {
    return
  }

  const idTargets: { id: number; target: ImageNodeView }[] = []
  for (const target of targets) {
    if (target.imageId === undefined || target.imageId === '') {
      continue
    }
    try {
      idTargets.push({ id: idFromString(target.imageId), target })
    } catch {}
  }
  if (idTargets.length === 0) {
    return
  }

  const rows = await findImagesByIds(
    db,
    idTargets.map((t) => t.id),
  )
  const byId = new Map(rows.map((r) => [r.id, r]))

  for (const { id, target } of idTargets) {
    const row = byId.get(id)
    if (row === undefined) {
      continue
    }
    target.storagePath = row.storagePath
    target.width = row.width ?? target.width
    target.height = row.height ?? target.height
    if (row.thumbhash !== null && row.thumbhash !== undefined && row.thumbhash !== '') {
      target.thumbhash = row.thumbhash
    }
    target.src = `/storage/${row.storagePath}`
    const nextNote = target.alt.trim()
    if (nextNote !== (row.note ?? '')) {
      await updateImageNote(db, row.id, nextNote === '' ? null : nextNote).catch(() => undefined)
    }
  }
}
