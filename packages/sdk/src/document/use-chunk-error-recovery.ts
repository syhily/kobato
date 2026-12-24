import { useEffect } from 'react'

import { isChunkLoadError } from './chunk-error'
import { triggerChunkReload } from './chunk-reload'

export function useChunkErrorRecovery(): void {
  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    const onError = (event: ErrorEvent) => {
      const payload: unknown = event.error ?? event.message
      if (!isChunkLoadError(payload)) {
        return
      }
      event.preventDefault()
      triggerChunkReload()
    }

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (!isChunkLoadError(event.reason)) {
        return
      }
      event.preventDefault()
      triggerChunkReload()
    }

    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onUnhandledRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onUnhandledRejection)
    }
  }, [])
}

export function useReloadOnChunkError(error: unknown): void {
  useEffect(() => {
    if (isChunkLoadError(error)) {
      triggerChunkReload()
    }
  }, [error])
}
