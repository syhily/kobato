import type { FileUploader } from '@kobato/inkling/context/InklingHostIntegrationContext'
import type { UseFileDragAndDropResult } from '@kobato/inkling/hooks/useFileDragAndDrop'
import type { UseGalleryReorderResult } from '@kobato/inkling/hooks/useGalleryReorder'
import type { RefObject } from 'react'

export type DragHandlerLike = UseFileDragAndDropResult

export type ReorderHandlerLike = UseGalleryReorderResult

export type FileUploaderLike = Omit<ReturnType<FileUploader['useFileUpload']>, 'errors'> & {
  progress?: number
  errors?: Array<{ message?: string }>
}
export type FileInputRef = RefObject<HTMLInputElement | null>
