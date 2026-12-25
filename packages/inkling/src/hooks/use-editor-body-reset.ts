import type { LexicalEditor, SerializedEditorState } from 'lexical'

import { narrowWith } from '@kobato/api/floor/utils/type-guards'
import { useCallback, useEffect, useRef, useState } from 'react'

function identitySeed<TBody>(body: TBody): TBody {
  return body
}

export function useEditorBodyReset<TBody extends SerializedEditorState>(
  editor: LexicalEditor | null,
  initialBody: TBody,
  bodyKey: string,
  onBodyChange: (body: TBody) => void,
  prepareSeed?: (body: TBody) => TBody,
): { mountedInitialState: TBody; handleChange: (state: SerializedEditorState) => void } {
  const seed = prepareSeed ?? identitySeed

  const onBodyChangeRef = useRef(onBodyChange)
  useEffect(() => {
    onBodyChangeRef.current = onBodyChange
  })

  const [mountedInitialState] = useState(() => seed(initialBody))
  const lastResetKeyRef = useRef(bodyKey)
  useEffect(() => {
    if (editor === null || lastResetKeyRef.current === bodyKey) {
      return
    }
    lastResetKeyRef.current = bodyKey
    editor.setEditorState(editor.parseEditorState(seed(initialBody)))
  }, [editor, initialBody, bodyKey, seed])

  const handleChange = useCallback((state: SerializedEditorState) => {
    if (!narrowWith<TBody>(state, (candidate) => 'root' in candidate && typeof candidate.root === 'object')) {
      throw new TypeError('editor body state missing lexical root')
    }
    onBodyChangeRef.current(state)
  }, [])

  return { mountedInitialState, handleChange }
}
