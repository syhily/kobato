import { vi } from 'vitest'

import type { FileUploaderLike } from '../../src/components/ui/cards/card-ui-types'
import type { UseFileDragAndDropResult } from '../../src/hooks/useFileDragAndDrop'

export function createUploader(overrides: Partial<FileUploaderLike> = {}): FileUploaderLike {
  return { isLoading: false, upload: async () => undefined, ...overrides }
}

export function createDragHandler(overrides: Partial<UseFileDragAndDropResult> = {}): UseFileDragAndDropResult {
  return { isDraggedOver: false, setRef: vi.fn(), ...overrides }
}
