import type { AdminImageDto } from '@kobato/api/contracts/admin/images'
import type { FileUploader } from '@kobato/document/types/host-integration-config'
import type { ResumableUpload, UploadState } from '@kobato/sdk/browser/resumable-upload'

import { uploadFileFacts } from '@kobato/api/contracts/primitives'
import { STORAGE_ROUTE_PREFIX } from '@kobato/api/floor/assets/asset-url'
import { orpc } from '@kobato/sdk/browser/client'
import { createResumableUpload } from '@kobato/sdk/browser/resumable-upload'
import { isUploadBusyPhase } from '@kobato/sdk/browser/resumable-upload-model'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useId, useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif']

type ImageUploadOutput = { image: AdminImageDto }

function aggregateProgress(states: UploadState[]): number | undefined {
  if (states.length === 0) {
    return undefined
  }
  const totalBytes = states.reduce((sum, state) => sum + state.totalBytes, 0)
  if (totalBytes === 0) {
    const mean = states.reduce((sum, state) => sum + state.percent, 0) / states.length
    return Math.floor(mean)
  }
  const weighted = states.reduce((sum, state) => sum + state.percent * state.totalBytes, 0)
  return Math.floor(weighted / totalBytes)
}

export const pageEditorFileUploader: FileUploader = {
  useFileUpload: () => {
    const { t } = useI18n()
    const fallbackKey = `image:${useId().replace(/[^a-zA-Z0-9-]/g, '')}`
    const resumeKeyRef = useRef(fallbackKey)
    const fieldsRef = useRef<Record<string, string>>({})
    const [controllers, setControllers] = useState<ResumableUpload<ImageUploadOutput>[]>([])
    const controllersRef = useRef(controllers)
    useEffect(() => {
      controllersRef.current = controllers
    })

    const [, bumpUploadVersion] = useState(0)
    useEffect(() => {
      bumpUploadVersion((version) => version + 1)
      const unsubscribeControllers = controllers.map((controller) =>
        controller.subscribe(() => bumpUploadVersion((version) => version + 1)),
      )
      return () => {
        for (const unsubscribe of unsubscribeControllers) {
          unsubscribe()
        }
      }
    }, [controllers])

    useEffect(() => {
      const slot = controllersRef
      return () => {
        for (const controller of slot.current) {
          controller.dispose()
        }
        setControllers([])
      }
    }, [])

    const upload = useCallback(
      async (
        files: FileList | File[],
        options?: { formData?: Record<string, string>; resumeKey?: string },
      ): Promise<Array<{ url?: string; fileName?: string }> | undefined> => {
        resumeKeyRef.current = options?.resumeKey ?? fallbackKey
        fieldsRef.current = options?.formData ?? {}
        for (const controller of controllersRef.current) {
          controller.dispose()
        }
        setControllers([])
        const uploaded: Array<{ url: string; fileName: string }> = []
        for (const file of Array.from(files)) {
          const controller = createResumableUpload<ImageUploadOutput>({
            scope: 'admin',
            kind: 'image',
            get resume() {
              return { key: resumeKeyRef.current, intent: { kind: 'image', ...fieldsRef.current } }
            },
            get create() {
              return (signal: AbortSignal) =>
                orpc.admin.uploads.create(
                  { kind: 'image', metadata: { kind: 'generic' }, file: uploadFileFacts(file) },
                  { signal },
                )
            },
            get complete() {
              return (uploadId: string) => orpc.admin.images.upload({ uploadId })
            },
            get fallbackErrorMessage() {
              return t('admin.editor.upload.failed')
            },
          })
          setControllers((previous) => [...previous, controller])
          try {
            const { image } = await controller.start(file)
            uploaded.push({ url: `${STORAGE_ROUTE_PREFIX}${image.storagePath}`, fileName: file.name })
          } catch (error) {
            if (controller.getState().phase !== 'cancelled') {
              const failure = error instanceof Error ? error : new Error(t('admin.editor.upload.failed'))
              toast.error(failure.message)
            }
            return undefined
          }
        }
        return uploaded
      },
      [fallbackKey, t],
    )

    const states = controllers.map((controller) => controller.getState())
    return {
      isLoading: states.some((state) => isUploadBusyPhase(state.phase)),
      progress: aggregateProgress(states),
      upload,
      errors: states
        .filter((state) => state.phase === 'error')
        .map((state) => new Error(state.error?.message ?? t('admin.editor.upload.failed'))),
    }
  },
  fileTypes: {
    image: { mimeTypes: IMAGE_MIME_TYPES },
  },
}
