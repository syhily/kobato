export type UploadPhase =
  | 'idle'
  | 'preparing'
  | 'uploading'
  | 'retrying'
  | 'paused'
  | 'processing'
  | 'success'
  | 'error'
  | 'cancelled'

export interface UploadState {
  phase: UploadPhase
  fileName: string
  totalBytes: number
  sentBytes: number
  percent: number
  attempt: number
  retryAt: number | null
  bytesPerSecond: number | null
  reloadResumable: boolean
  uploadId: string | null
  error: { message: string; status: number | null; resumable: boolean; authRequired: boolean } | null
}

export type UploadError = NonNullable<UploadState['error']>

interface UploadStateDraft {
  phase: UploadPhase
  fileName: string
  totalBytes: number
  sentBytes: number
  attempt: number
  retryAt: number | null
  reloadResumable: boolean
  uploadId: string | null
  error: UploadError | null
  bytesComplete: boolean
}

const PUBLISH_INTERVAL_MS = 100
const SPEED_WINDOW_MS = 5_000

interface SpeedSample {
  t: number
  bytes: number
}

interface SpeedSampler {
  push(bytes: number): void
  reset(): void
  speed(): number | null
}

function trimSpeedSamples(samples: SpeedSample[], now: number): void {
  while (samples.length > 0 && now - samples[0].t > SPEED_WINDOW_MS) {
    samples.shift()
  }
}

function createSpeedSampler(): SpeedSampler {
  const samples: SpeedSample[] = []
  return {
    push(bytes) {
      const now = Date.now()
      samples.push({ t: now, bytes })
      trimSpeedSamples(samples, now)
    },
    reset() {
      samples.length = 0
    },
    speed() {
      const now = Date.now()
      trimSpeedSamples(samples, now)
      const first = samples[0]
      const last = samples[samples.length - 1]
      if (first === undefined || last === undefined || last.t <= first.t) {
        return null
      }
      return ((last.bytes - first.bytes) / (last.t - first.t)) * 1000
    },
  }
}

interface UploadStatePublisher {
  draft: UploadStateDraft
  speed: SpeedSampler
  emit: (immediate: boolean) => void
  clearPendingEmit: () => void
  subscribe: (listener: () => void) => () => void
  clearListeners: () => void
  state: () => UploadState
}

export function createUploadStatePublisher(options: {
  onState: ((state: UploadState) => void) | null
  isDisposed: () => boolean
}): UploadStatePublisher {
  const { onState, isDisposed } = options
  const listeners = new Set<() => void>()
  const speed = createSpeedSampler()
  const draft: UploadStateDraft = {
    phase: 'idle',
    fileName: '',
    totalBytes: 0,
    sentBytes: 0,
    attempt: 0,
    retryAt: null,
    reloadResumable: false,
    uploadId: null,
    error: null,
    bytesComplete: false,
  }
  let emitTimer: ReturnType<typeof setTimeout> | null = null
  let lastEmitAt = 0
  let state: UploadState = {
    phase: 'idle',
    fileName: '',
    totalBytes: 0,
    sentBytes: 0,
    percent: 0,
    attempt: 0,
    retryAt: null,
    bytesPerSecond: null,
    reloadResumable: false,
    uploadId: null,
    error: null,
  }

  function buildState(): UploadState {
    const raw = draft.totalBytes > 0 ? Math.floor((draft.sentBytes / draft.totalBytes) * 100) : 0
    const bounded = Math.min(100, Math.max(0, raw))
    return {
      phase: draft.phase,
      fileName: draft.fileName,
      totalBytes: draft.totalBytes,
      sentBytes: draft.sentBytes,
      percent: draft.bytesComplete ? bounded : Math.min(99, bounded),
      attempt: draft.attempt,
      retryAt: draft.retryAt,
      bytesPerSecond: speed.speed(),
      reloadResumable: draft.reloadResumable,
      uploadId: draft.uploadId,
      error: draft.error,
    }
  }

  function publishNow(): void {
    if (isDisposed()) {
      return
    }
    lastEmitAt = Date.now()
    state = buildState()
    for (const listener of listeners) {
      listener()
    }
    onState?.(state)
  }

  function emit(immediate: boolean): void {
    if (isDisposed()) {
      return
    }
    if (!immediate) {
      if (emitTimer !== null) {
        return
      }
      const elapsed = Date.now() - lastEmitAt
      if (elapsed >= PUBLISH_INTERVAL_MS) {
        publishNow()
        return
      }
      emitTimer = setTimeout(() => {
        emitTimer = null
        publishNow()
      }, PUBLISH_INTERVAL_MS - elapsed)
      return
    }
    if (emitTimer !== null) {
      clearTimeout(emitTimer)
      emitTimer = null
    }
    publishNow()
  }

  return {
    draft,
    speed,
    emit,
    clearPendingEmit() {
      if (emitTimer !== null) {
        clearTimeout(emitTimer)
        emitTimer = null
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    clearListeners() {
      listeners.clear()
    },
    state: () => state,
  }
}
