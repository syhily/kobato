import { loadPasteDialect, type PasteDialectChunk } from '@kobato/document/markdown/lazy-paste-dialect'

export function loadPasteDialectChunk(): Promise<PasteDialectChunk> {
  return loadPasteDialect(() => import('@kobato/document/markdown/paste-dialect'))
}
