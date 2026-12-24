import type { FileUploader } from '@kobato/document/types/host-integration-config'
import type { RefObject } from 'react'

import type { UseFileDragAndDropResult } from '../../../hooks/useFileDragAndDrop'
import type { UseGalleryReorderResult } from '../../../hooks/useGalleryReorder'

export type DragHandlerLike = UseFileDragAndDropResult

export type ReorderHandlerLike = UseGalleryReorderResult

export type FileUploaderLike = Omit<ReturnType<FileUploader['useFileUpload']>, 'errors'> & {
  errors?: Array<{ message?: string }>
}
export type FileInputRef = RefObject<HTMLInputElement | null>
