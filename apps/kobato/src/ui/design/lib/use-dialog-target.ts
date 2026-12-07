import { useState } from 'react'

export function useTrackChange<TEntity, TTarget extends TEntity | null | undefined>(
  target: TTarget,
  options: {
    keyOf?: (entity: TEntity) => string | number
    onChange?: (next: TTarget) => void
  } = {},
): void {
  const { keyOf, onChange } = options
  const trackOf = (next: TTarget): unknown =>
    next === null || next === undefined ? next : keyOf !== undefined ? keyOf(next) : next

  const [lastTrack, setLastTrack] = useState(trackOf(target))
  if (trackOf(target) !== lastTrack) {
    setLastTrack(trackOf(target))
    onChange?.(target)
  }
}

export function useDialogTarget<TEntity>(
  target: TEntity | null,
  options: {
    keyOf?: (entity: TEntity) => string | number
    seed?: (next: TEntity | null) => void
  } = {},
): { open: boolean } {
  const { keyOf, seed } = options
  useTrackChange(target, { keyOf, onChange: seed })
  return { open: target !== null }
}
