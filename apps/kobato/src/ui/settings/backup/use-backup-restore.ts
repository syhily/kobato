import type { AdminBackupUploadRestoreOutput, RestoreProgressDto } from '@kobato/api/contracts/admin/backup'
import type { UploadState } from '@kobato/sdk/browser/resumable-upload'
import type { StoredUploadRecord } from '@kobato/sdk/browser/resumable-upload-model'
import type { ToastTranslator } from '@kobato/sdk/document/toast-api-error'

import { uploadFileFacts } from '@kobato/api/contracts/primitives'
import { orpc } from '@kobato/sdk/browser/client'
import {
  createResumableUpload,
  discardResumableUpload,
  listPendingResumableUploads,
} from '@kobato/sdk/browser/resumable-upload'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { toastApiError } from '@kobato/sdk/document/toast-api-error'
import { useHydrated } from '@kobato/sdk/document/use-hydrated'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'

import type { UploadStatusActions } from '@/ui/design/components/upload-status'
import type { RestoreStep } from '@/ui/settings/backup/RestoreProgressPanel'

import { isOrpcError } from '@/lib/orpc-error'
import { waitForReady } from '@/ui/shared/wait-for-ready'

const PROGRESS_POLL_MS = 500

const RESUME_KEY = 'backup:restore'

function isUploadAccepted(output: AdminBackupUploadRestoreOutput): boolean {
  return 'accepted' in output && output.accepted === true
}

function readEncryptedToken(output: AdminBackupUploadRestoreOutput): string | null {
  if ('encrypted' in output && output.encrypted === true) {
    return 'token' in output && typeof output.token === 'string' ? output.token : null
  }
  return null
}

const MACHINE_ACTIVE_STAGES: ReadonlySet<string> = new Set(['draining', 'restoring', 'completed'])

async function pollRestoreProgress(
  signal: AbortSignal,
  onDto: (dto: RestoreProgressDto) => void,
  onGiveUp?: () => void,
): Promise<void> {
  let failures = 0
  while (!signal.aborted) {
    try {
      const dto = await orpc.admin.backup.restoreProgress(undefined, { signal })
      failures = 0
      onDto(dto)
    } catch {
      if (!signal.aborted) {
        failures += 1
      }
    }
    if (failures >= 5) {
      onGiveUp?.()
      return
    }
    await new Promise<void>((resolve) => setTimeout(resolve, PROGRESS_POLL_MS))
  }
}

async function probeRestoreMachineActive(signal: AbortSignal): Promise<boolean> {
  try {
    const dto = await orpc.admin.backup.restoreProgress(undefined, { signal })
    return MACHINE_ACTIVE_STAGES.has(dto.stage)
  } catch {
    return false
  }
}

export async function waitForRestartAndReport(signal: AbortSignal, t: ToastTranslator): Promise<boolean> {
  const ready = await waitForReady(signal)
  if (ready.outcome === 'aborted') {
    return false
  }
  if (ready.outcome === 'timeout') {
    toast.error(t('admin.settings.backup.restore.timeout'))
    return false
  }
  let reported = false
  for (let read = 0; read < 5 && !reported && !signal.aborted; read++) {
    try {
      const status = await orpc.admin.backup.restoreStatus(undefined, { signal })
      if (status.phase === 'completed') {
        toast.success(
          t(
            status.configApplied === true
              ? 'admin.settings.backup.restore.configApplied'
              : 'admin.settings.backup.restore.done',
          ),
        )
        reported = true
      } else if (status.phase === 'failed') {
        toastApiError(status.error, 'admin.toast.restoreFailed', t)
        reported = true
      }
    } catch {}
    if (!reported) {
      await new Promise<void>((resolve) => setTimeout(resolve, 800))
    }
  }
  if (signal.aborted) {
    return false
  }
  if (!reported) {
    toast(t('admin.settings.backup.restore.serviceRecovered'))
  }
  window.location.reload()
  return true
}

export interface UploadRestoreState {
  active: boolean
  step: RestoreStep
  percent: number | null
  hasDecrypt: boolean
  pendingToken: string | null
  pendingFileName: string | null
  passwordPending: boolean
}

const IDLE_STATE: UploadRestoreState = {
  active: false,
  step: 'uploading',
  percent: null,
  hasDecrypt: false,
  pendingToken: null,
  pendingFileName: null,
  passwordPending: false,
}

function uploadServerSnapshot(): UploadState | null {
  return null
}

export function useBackupUploadRestore() {
  const { t } = useI18n()
  const [state, setState] = useState<UploadRestoreState>(IDLE_STATE)
  const fileRef = useRef<File | null>(null)
  const lastUploadStateRef = useRef<UploadState | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const pollRef = useRef<AbortController | null>(null)
  const tokenRef = useRef<string | null>(null)
  const translatorRef = useRef(t)
  const handleResultRef = useRef<(output: AdminBackupUploadRestoreOutput) => void>(() => undefined)

  const createController = useCallback(
    () =>
      createResumableUpload<AdminBackupUploadRestoreOutput>({
        scope: 'admin',
        kind: 'backup',
        resume: { key: RESUME_KEY, intent: { kind: 'backup' } },
        get create() {
          return (signal: AbortSignal) => {
            const file = fileRef.current
            if (file === null) {
              return Promise.reject(new Error('no restore file selected'))
            }
            return orpc.admin.uploads.create({ kind: 'backup', file: uploadFileFacts(file) }, { signal })
          }
        },
        get complete() {
          return (uploadId: string) => orpc.admin.backup.uploadRestore({ uploadId })
        },
        get fallbackErrorMessage() {
          return translatorRef.current('admin.toast.uploadFailed')
        },
        get onState() {
          return (uploadState: UploadState) => {
            lastUploadStateRef.current = uploadState
          }
        },
        get onCompleted() {
          return (output: AdminBackupUploadRestoreOutput) => handleResultRef.current(output)
        },
      }),
    [],
  )
  const [controller, setController] = useState(createController)
  const subscribeUploadState = useCallback((listener: () => void) => controller.subscribe(listener), [controller])
  const readUploadState = useCallback(() => controller.getState(), [controller])
  const uploadState = useSyncExternalStore(subscribeUploadState, readUploadState, uploadServerSnapshot)

  const hydrated = useHydrated()
  const [pendingVersion, setPendingVersion] = useState(0)
  const uploadId = uploadState?.uploadId ?? null
  const pendingUploads = useMemo(
    () =>
      hydrated
        ? listPendingResumableUploads({ scope: 'admin', key: RESUME_KEY }).filter(
            (record) => record.ticket.id !== uploadId,
          )
        : [],
    // oxlint-disable-next-line react/memo-dependencies, react-hooks/exhaustive-deps -- pendingVersion invalidates the cached read after discard and start, uploadId excludes the active run's record
    [hydrated, pendingVersion, uploadId],
  )
  const refreshPending = useCallback(() => {
    setPendingVersion((version) => version + 1)
  }, [])

  const discard = useCallback(
    async (record: StoredUploadRecord) => {
      await discardResumableUpload(record)
      refreshPending()
    },
    [refreshPending],
  )

  useEffect(() => {
    translatorRef.current = t
  })
  useEffect(() => {
    const fileSlot = fileRef
    const abortSlot = abortRef
    const pollSlot = pollRef
    return () => {
      abortSlot.current?.abort()
      pollSlot.current?.abort()
      fileSlot.current = null
      void controller.cancel()
      controller.dispose()
      setController(createController())
    }
  }, [controller, createController])

  const stopPolling = useCallback(() => {
    pollRef.current?.abort()
    pollRef.current = null
  }, [])

  const startPolling = useCallback(() => {
    stopPolling()
    const pollController = new AbortController()
    pollRef.current = pollController
    void pollRestoreProgress(
      pollController.signal,
      (dto) => {
        setState((current) => {
          if (!current.active) {
            return current
          }
          if (current.step !== 'uploading' && current.step !== 'decrypting' && current.step !== 'extracting') {
            return current
          }
          if (dto.stage === 'decrypting') {
            return { ...current, step: 'decrypting', percent: dto.percent }
          }
          if (dto.stage === 'extracting') {
            return { ...current, step: 'extracting', percent: null }
          }
          return current
        })
      },
      () => {
        if (!pollController.signal.aborted) {
          toast(t('admin.settings.backup.restore.progressStale'), { id: 'backup-progress-stale' })
        }
      },
    )
  }, [stopPolling, t])

  const reset = useCallback(() => {
    tokenRef.current = null
    abortRef.current?.abort()
    abortRef.current = null
    stopPolling()
    setState(IDLE_STATE)
  }, [stopPolling])

  const enterTail = useCallback(() => {
    stopPolling()
    setState((prev) => ({ ...prev, pendingToken: null, pendingFileName: null, step: 'switching', percent: null }))
    abortRef.current?.abort()
    abortRef.current = new AbortController()
    const signal = abortRef.current.signal
    void (async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 2000))
      setState((prev) => (prev.active && prev.step === 'switching' ? { ...prev, step: 'restarting' } : prev))
      const done = await waitForRestartAndReport(signal, t)
      if (!done) {
        reset()
      }
    })()
  }, [reset, stopPolling, t])

  const handleUploadResult = useCallback(
    (output: AdminBackupUploadRestoreOutput) => {
      if (isUploadAccepted(output)) {
        enterTail()
        return
      }
      const token = readEncryptedToken(output)
      if (token !== null) {
        stopPolling()
        tokenRef.current = token
        setState((prev) => ({
          ...prev,
          step: 'decrypting',
          percent: null,
          hasDecrypt: true,
          pendingToken: token,
          pendingFileName: fileRef.current?.name ?? null,
        }))
        return
      }
      toastApiError(new Error(t('admin.settings.backup.restore.uploadFailed')), 'admin.toast.restoreUploadFailed', t)
      reset()
    },
    [enterTail, reset, stopPolling, t],
  )
  useEffect(() => {
    handleResultRef.current = handleUploadResult
  })

  const startUpload = useCallback(
    (file: File) => {
      fileRef.current = file
      setState({ ...IDLE_STATE, active: true, step: 'uploading', percent: null })
      startPolling()
      const promise = controller.start(file)
      void promise.then(refreshPending, refreshPending)
      void (async () => {
        try {
          await promise
        } catch {
          if (lastUploadStateRef.current?.phase === 'cancelled') {
            reset()
          }
        }
      })()
    },
    [controller, refreshPending, reset, startPolling],
  )

  const retryUpload = useCallback(() => {
    const current = lastUploadStateRef.current
    if (current?.phase === 'error' && current.error !== null && !current.error.resumable) {
      reset()
      return
    }
    void controller.resume()
  }, [controller, reset])

  const submitPassword = useCallback(
    (password: string) => {
      const token = tokenRef.current
      if (token === null) {
        return
      }
      setState((prev) => ({ ...prev, passwordPending: true }))
      abortRef.current?.abort()
      abortRef.current = new AbortController()
      const signal = abortRef.current.signal
      startPolling()
      void (async () => {
        let result: { accepted: boolean }
        try {
          result = await orpc.admin.backup.uploadRestoreDecrypt({ token, password }, { signal })
        } catch (error) {
          if (signal.aborted) {
            return
          }
          stopPolling()
          if (isOrpcError(error)) {
            toastApiError(error, 'admin.toast.restoreFailed', t)
            if (error.code === 'GONE') {
              reset()
              return
            }
            setState((current) => (current.active ? { ...current, passwordPending: false } : current))
            return
          }
          if (await probeRestoreMachineActive(signal)) {
            enterTail()
            return
          }
          toastApiError(error, 'admin.toast.restoreUploadFailed', t)
          reset()
          return
        }
        if (result.accepted) {
          enterTail()
          return
        }
        stopPolling()
        toastApiError(new Error(t('admin.settings.backup.restore.failed')), 'admin.toast.restoreFailed', t)
        setState((current) => (current.active ? { ...current, passwordPending: false } : current))
      })()
    },
    [enterTail, reset, startPolling, stopPolling, t],
  )

  const cancelPending = useCallback(() => {
    void controller.cancel()
    abortRef.current?.abort()
    reset()
  }, [controller, reset])

  const uploadActions: UploadStatusActions = {
    pause: () => void controller.pause(),
    resume: () => void controller.resume(),
    retry: retryUpload,
    cancel: cancelPending,
    discard: (record: StoredUploadRecord) => void discard(record),
  }

  return {
    state,
    startUpload,
    submitPassword,
    cancelPending,
    reset,
    uploadState: uploadState === null || uploadState.phase === 'idle' ? null : uploadState,
    uploadActions,
    pendingUploads,
    discard,
  }
}
