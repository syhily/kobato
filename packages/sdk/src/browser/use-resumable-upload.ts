import type { UploadState, UploadTicket, UploadScope } from '@kobato/sdk/browser/resumable-upload'
import type { StoredUploadRecord } from '@kobato/sdk/browser/resumable-upload-model'
import type { ResumableUploadStore } from '@kobato/sdk/browser/resumable-upload-store'

import {
  createResumableUpload,
  discardResumableUpload,
  listPendingResumableUploads,
} from '@kobato/sdk/browser/resumable-upload'
import { useHydrated } from '@kobato/sdk/document/use-hydrated'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'

export interface UseResumableUploadOptions<TOutput> {
  scope: UploadScope
  kind: string
  resumeKey: string
  intent: unknown
  ownerKey?: string
  store?: ResumableUploadStore
  create: (signal: AbortSignal) => Promise<UploadTicket>
  complete: (id: string) => Promise<TOutput>
  fallbackErrorMessage?: string
  onState?: (state: UploadState) => void
  onCompleted?: (output: TOutput) => void
}

export interface UseResumableUploadResult<TOutput> {
  start: (file: File) => Promise<TOutput>
  pause: () => Promise<void>
  resume: () => Promise<void>
  cancel: () => Promise<void>
  retry: () => Promise<void>
  state: UploadState | null
  pending: readonly StoredUploadRecord[]
  discard: (record: StoredUploadRecord) => Promise<void>
}

const emptyPending: readonly StoredUploadRecord[] = []

function getServerSnapshot(): UploadState | null {
  return null
}

export function useResumableUpload<TOutput>(
  options: UseResumableUploadOptions<TOutput>,
): UseResumableUploadResult<TOutput> {
  const optionsRef = useRef(options)
  useEffect(() => {
    optionsRef.current = options
  })

  const createController = useCallback(
    () =>
      createResumableUpload<TOutput>({
        get scope() {
          return optionsRef.current.scope
        },
        get kind() {
          return optionsRef.current.kind
        },
        get resume() {
          const current = optionsRef.current
          return { key: current.resumeKey, intent: current.intent, ownerKey: current.ownerKey }
        },
        get store() {
          return optionsRef.current.store
        },
        get create() {
          return optionsRef.current.create
        },
        get complete() {
          return optionsRef.current.complete
        },
        get fallbackErrorMessage() {
          return optionsRef.current.fallbackErrorMessage
        },
        get onState() {
          return optionsRef.current.onState
        },
        get onCompleted() {
          return optionsRef.current.onCompleted
        },
      }),
    [],
  )
  const [controller, setController] = useState(createController)
  const controllerRef = useRef(controller)
  useEffect(() => {
    controllerRef.current = controller
  })
  useEffect(() => {
    return () => {
      controllerRef.current.dispose()
      setController(createController())
    }
  }, [createController])

  const startedRef = useRef(false)
  const getSnapshot = useCallback(() => (startedRef.current ? controller.getState() : null), [controller])
  const subscribe = useCallback((listener: () => void) => controller.subscribe(listener), [controller])
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  const hydrated = useHydrated()
  const [pendingVersion, setPendingVersion] = useState(0)
  const uploadId = state?.uploadId ?? null
  const pending = useMemo(
    () =>
      hydrated
        ? listPendingResumableUploads({ scope: options.scope, key: options.resumeKey }).filter(
            (record) => record.ticket.id !== uploadId,
          )
        : emptyPending,
    // oxlint-disable-next-line react/memo-dependencies, react-hooks/exhaustive-deps -- pendingVersion invalidates the cached read after discard and start, uploadId excludes the active run's record
    [hydrated, options.scope, options.resumeKey, pendingVersion, uploadId],
  )
  const refreshPending = useCallback(() => {
    setPendingVersion((version) => version + 1)
  }, [])

  const start = useCallback(
    (file: File) => {
      startedRef.current = true
      const promise = controller.start(file)
      void promise.then(refreshPending, refreshPending)
      return promise
    },
    [controller, refreshPending],
  )
  const pause = useCallback(() => controller.pause(), [controller])
  const resume = useCallback(() => controller.resume(), [controller])
  const cancel = useCallback(() => controller.cancel(), [controller])
  const retry = useCallback(() => controller.resume(), [controller])
  const discard = useCallback(
    async (record: StoredUploadRecord) => {
      await discardResumableUpload(record)
      refreshPending()
    },
    [refreshPending],
  )

  return { start, pause, resume, cancel, retry, state, pending, discard }
}
