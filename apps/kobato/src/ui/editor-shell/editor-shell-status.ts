import type { EditorShellStatus } from '@/ui/editor-shell/editor-shell-types'

export function reduceStatus(previous: EditorShellStatus, next: EditorShellStatus): EditorShellStatus {
  if (next.kind === 'saved' && (previous.kind === 'warning' || previous.kind === 'conflict')) {
    return previous
  }
  return next
}

export function errorMessageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}
