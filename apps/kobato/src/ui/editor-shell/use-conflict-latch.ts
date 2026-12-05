import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import { areLexicalEditorStatesEquivalent } from '@kobato/document/headless/equivalence'
import { useCallback, useState } from 'react'

import type { StoredDraft } from '@/ui/editor-shell/drafts/use-local-draft'
import type { EditorShellLocalConflict } from '@/ui/editor-shell/editor-shell-types'

export function useConflictLatch(args: {
  loadedLocalDraft: StoredDraft<LexicalEditorState> | null
  initialBody: LexicalEditorState
}): { conflict: EditorShellLocalConflict | null; resolveConflict: () => void } {
  const { loadedLocalDraft, initialBody } = args
  const [conflict, setConflict] = useState<EditorShellLocalConflict | null>(null)
  const [conflictResolved, setConflictResolved] = useState(false)
  const [lastConflictCheck, setLastConflictCheck] = useState({
    loadedLocalDraft,
    initialBody,
    conflictResolved,
  })
  if (
    lastConflictCheck.loadedLocalDraft !== loadedLocalDraft ||
    lastConflictCheck.initialBody !== initialBody ||
    lastConflictCheck.conflictResolved !== conflictResolved
  ) {
    setLastConflictCheck({ loadedLocalDraft, initialBody, conflictResolved })
    if (
      !conflictResolved &&
      loadedLocalDraft !== null &&
      !areLexicalEditorStatesEquivalent(loadedLocalDraft.body, initialBody)
    ) {
      setConflict({ localBody: loadedLocalDraft.body, localSavedAt: loadedLocalDraft.savedAt })
    }
  }

  const resolveConflict = useCallback(() => {
    setConflict(null)
    setConflictResolved(true)
  }, [])

  return { conflict, resolveConflict }
}
