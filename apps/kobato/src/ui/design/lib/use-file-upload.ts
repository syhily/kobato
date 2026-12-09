import type { UploadScope, UploadState, UploadTicket } from '@kobato/sdk/browser/resumable-upload'
import type { StoredUploadRecord } from '@kobato/sdk/browser/resumable-upload-model'
import type { ToastTranslator } from '@kobato/sdk/document/toast-api-error'

import { isUploadBusyPhase } from '@kobato/sdk/browser/resumable-upload-model'
import { useResumableUpload } from '@kobato/sdk/browser/use-resumable-upload'
import { toastApiError } from '@kobato/sdk/document/toast-api-error'
import { useCallback, useRef } from 'react'
import { toast } from 'sonner'

export interface FileUploadToast {
  title: string
  description?: string
}

export interface FileUploadMessages {
  invalidType?: FileUploadToast
  tooLarge?: (file: File) => FileUploadToast
  success?: string
}

export interface FileUploadActions {
  pause?: () => void
  resume?: () => void
  cancel?: () => void
  retry?: () => void
  discard?: (record: StoredUploadRecord) => void
}

export interface FileUploadStatus {
  state: UploadState | null
  pending: readonly StoredUploadRecord[]
  actions: FileUploadActions
}

export interface UseFileUploadOptions<TOutput = unknown> {
  kind: string
  scope?: UploadScope
  resumeKey: string
  create: (file: File, fields: Record<string, string>, signal: AbortSignal) => Promise<UploadTicket>
  complete: (uploadId: string, fields: Record<string, string>) => Promise<TOutput>
  t: ToastTranslator
  fields?: Record<string, string>
  accept?: readonly string[]
  maxBytes?: number
  messages?: FileUploadMessages
  onStartOver?: () => void
  onSuccess?: (body: TOutput) => void | Promise<void>
  onError?: (message: string) => void
}

export interface UseFileUploadResult {
  upload: (input: File | FormData) => Promise<boolean>
  pending: boolean
  state: UploadState | null
  pause: () => Promise<void>
  resume: () => Promise<void>
  cancel: () => Promise<void>
  retry: () => Promise<void>
  pendingUploads: readonly StoredUploadRecord[]
  discard: (record: StoredUploadRecord) => Promise<void>
  status: FileUploadStatus
}

interface RunLedger<TOutput> {
  promise: Promise<TOutput>
  failed: boolean
  successHandled: boolean
}

function formValues(input: FormData, t: ToastTranslator): { file: File; fields: Record<string, string> } {
  const file = input.get('file')
  if (!(file instanceof File)) {
    throw new TypeError(t('common.error.uploadMissing'))
  }
  const fields: Record<string, string> = {}
  for (const [key, value] of input.entries()) {
    if (key !== 'file' && key !== 'csrf_token' && typeof value === 'string') {
      fields[key] = value
    }
  }
  return { file, fields }
}

export function useFileUpload<TOutput>(options: UseFileUploadOptions<TOutput>): UseFileUploadResult {
  const {
    t,
    kind,
    scope = 'admin',
    resumeKey,
    fields,
    accept,
    maxBytes,
    messages,
    onStartOver,
    onSuccess,
    onError,
  } = options

  const snapshotRef = useRef<{ file: File; fields: Record<string, string> } | null>(null)
  const runRef = useRef<RunLedger<TOutput> | null>(null)

  const deliverSuccess = useCallback(
    async (body: TOutput): Promise<boolean> => {
      if (messages?.success !== undefined) {
        toast.success(messages.success)
      }
      try {
        await onSuccess?.(body)
        return true
      } catch (error) {
        toastApiError(
          error instanceof Error ? error.message : t('admin.toast.uploadFailed'),
          'admin.toast.uploadFailed',
          t,
        )
        return false
      }
    },
    [messages, onSuccess, t],
  )

  const resumable = useResumableUpload<TOutput>({
    scope,
    kind,
    resumeKey,
    get intent() {
      const snapshot = snapshotRef.current
      if (snapshot === null) {
        return null
      }
      const intentFields = { ...snapshot.fields }
      delete intentFields.password
      return { kind, ...intentFields }
    },
    create: (signal) => {
      const snapshot = snapshotRef.current
      if (snapshot === null) {
        return Promise.reject(new Error('no upload snapshot'))
      }
      return options.create(snapshot.file, snapshot.fields, signal)
    },
    complete: (uploadId) => {
      const snapshot = snapshotRef.current
      if (snapshot === null) {
        return Promise.reject(new Error('no upload snapshot'))
      }
      return options.complete(uploadId, snapshot.fields)
    },
    fallbackErrorMessage: t('admin.toast.uploadFailed'),
    onCompleted: (body) => {
      const run = runRef.current
      if (run === null || !run.failed || run.successHandled) {
        return
      }
      run.successHandled = true
      void deliverSuccess(body)
    },
  })

  const upload = useCallback(
    async (input: File | FormData): Promise<boolean> => {
      const reportGuardFailure = (payload: FileUploadToast): false => {
        if (onError) {
          onError(payload.description ?? payload.title)
        } else {
          toast.error(payload.title, { description: payload.description })
        }
        return false
      }

      let file: File
      let extra: Record<string, string>
      if (input instanceof File) {
        const lowerName = input.name.toLowerCase()
        if (accept !== undefined && !accept.some((ext) => lowerName.endsWith(ext))) {
          return reportGuardFailure(messages?.invalidType ?? { title: t('admin.toast.invalidFileType') })
        }
        if (maxBytes !== undefined && input.size > maxBytes) {
          const payload =
            messages?.tooLarge === undefined
              ? ({ title: t('admin.toast.fileTooLarge') } satisfies FileUploadToast)
              : messages.tooLarge(input)
          return reportGuardFailure(payload)
        }
        file = input
        extra = {}
      } else {
        try {
          const parsed = formValues(input, t)
          file = parsed.file
          extra = parsed.fields
        } catch (error) {
          const message = error instanceof Error ? error.message : t('admin.toast.uploadFailed')
          if (onError) {
            onError(message)
          } else {
            toastApiError(message, 'admin.toast.uploadFailed', t)
          }
          return false
        }
      }

      snapshotRef.current = { file, fields: { ...fields, ...extra } }
      const promise = resumable.start(file)
      const run: RunLedger<TOutput> = { promise, failed: false, successHandled: false }
      runRef.current = run
      void promise.catch(() => {
        run.failed = true
      })
      try {
        const body = await promise
        if (run.successHandled) {
          return true
        }
        run.successHandled = true
        return await deliverSuccess(body)
      } catch {
        return false
      }
    },
    [accept, deliverSuccess, fields, maxBytes, messages, onError, resumable, t],
  )

  const state = resumable.state
  const pendingUploads = resumable.pending
  const status: FileUploadStatus = {
    state,
    pending: pendingUploads,
    actions: {
      pause: () => {
        void resumable.pause()
      },
      resume: () => {
        void resumable.resume()
      },
      cancel: () => {
        void resumable.cancel()
      },
      retry: () => {
        if (state?.phase === 'error' && (state.error === null || !state.error.resumable)) {
          onStartOver?.()
          return
        }
        void resumable.retry()
      },
      discard: (record) => {
        void resumable.discard(record)
      },
    },
  }

  return {
    upload,
    pending: state !== null && isUploadBusyPhase(state.phase),
    state,
    pause: resumable.pause,
    resume: resumable.resume,
    cancel: resumable.cancel,
    retry: resumable.retry,
    pendingUploads,
    discard: resumable.discard,
    status,
  }
}
