import { useState } from 'react'

import { useTrackChange } from '@/ui/design/lib/use-dialog-target'

export interface EditDialogTarget<TSaved> {
  open: boolean
  isEditing: boolean
  errorMessage: string | null
  complete: (saved: TSaved) => void
  fail: (message: string) => void
}

export function useEditDialogTarget<TEntity, TSaved = void>(
  target: TEntity | null | undefined,
  options: {
    keyOf?: (entity: TEntity) => string | number
    seed?: (next: TEntity | null | undefined) => void
    onSaved?: (saved: TSaved) => void
  } = {},
): EditDialogTarget<TSaved> {
  const { keyOf, seed, onSaved } = options
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  useTrackChange(target, {
    keyOf,
    onChange: (next) => {
      seed?.(next)
      setErrorMessage(null)
    },
  })

  const complete = (saved: TSaved) => {
    setErrorMessage(null)
    onSaved?.(saved)
  }
  const fail = (message: string) => {
    setErrorMessage(message)
  }

  return {
    open: target !== undefined,
    isEditing: target !== null && target !== undefined,
    errorMessage,
    complete,
    fail,
  }
}
