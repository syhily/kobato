import type { UploadTicketOutput } from '@kobato/api/contracts/primitives'
import type {
  UploadError,
  UploadPhase as PublisherPhase,
  UploadState as PublisherState,
} from '@kobato/sdk/browser/resumable-upload-publisher'
import type { RecordRemovalUploadStore, ResumableUploadStore } from '@kobato/sdk/browser/resumable-upload-store'

import { TUS_VERSION, UPLOAD_CHUNK_SIZE_HEADER } from '@kobato/api/contracts/primitives'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { getCsrfToken } from '@kobato/sdk/browser/client'
import { messageOfError, statusOfError } from '@kobato/sdk/browser/resumable-upload-errors'
import {
  computeFingerprint,
  isEffectiveChunkSize,
  locationOrigin,
  parseHeaderNumber,
  validateTicket,
  type StoredUploadRecord,
  type TusHttpResponseLike,
  type UploadScope as ModelScope,
} from '@kobato/sdk/browser/resumable-upload-model'
import { createUploadStatePublisher } from '@kobato/sdk/browser/resumable-upload-publisher'
import { createBrowserUploadStore } from '@kobato/sdk/browser/resumable-upload-store'

export type UploadTicket = UploadTicketOutput
export type UploadPhase = PublisherPhase
export type UploadScope = ModelScope
export type UploadState = PublisherState

export interface ResumeIdentity {
  key: string
  intent: unknown
  ownerKey?: string
}

export interface ResumableUploadOptions<TOutput> {
  scope: UploadScope
  kind: string
  resume: ResumeIdentity
  store?: ResumableUploadStore
  create: (signal: AbortSignal) => Promise<UploadTicket>
  complete: (id: string) => Promise<TOutput>
  fallbackErrorMessage?: string
  onState?: (state: UploadState) => void
  onCompleted?: (output: TOutput) => void
}

export interface ResumableUpload<TOutput> {
  start(file: File): Promise<TOutput>
  pause(): Promise<void>
  resume(): Promise<void>
  cancel(): Promise<void>
  dispose(): void
  getState(): UploadState
  subscribe(listener: () => void): () => void
}

export const UPLOAD_STALL_MS = 90_000
export const UPLOAD_CONTROL_REQUEST_TIMEOUT_MS = 30_000

const DEFAULT_FALLBACK_ERROR_MESSAGE = 'Upload failed'

interface TusHttpRequestLike {
  getMethod(): string
  getURL(): string
  setHeader(header: string, value: string): void
  getHeader(header: string): string | undefined
  abort(): Promise<void>
}

type TusUpload = import('tus-js-client').Upload
type TusHttpStack = import('tus-js-client').HttpStack

interface ControllerSnapshot<TOutput> {
  scope: UploadScope
  kind: string
  resume: ResumeIdentity
  create: (signal: AbortSignal) => Promise<UploadTicket>
  complete: (id: string) => Promise<TOutput>
  fallbackErrorMessage: string
  store: ResumableUploadStore
  onCompleted: ((output: TOutput) => void) | null
}

interface UploadRun<TOutput> {
  file: File | null
  snapshot: ControllerSnapshot<TOutput>
  store: ResumableUploadStore
  fingerprint: string
  abortController: AbortController
  generation: number
  upload: TusUpload | null
  ticket: UploadTicket | null
  record: StoredUploadRecord | null
  promise: Promise<TOutput>
  resolve: (value: TOutput) => void
  reject: (error: Error) => void
  status: 'active' | 'paused' | 'ended'
  completionOnly: boolean
  acknowledgedOffset: number
  ackOffsetAtLastRestart: number
  restartsWithoutAck: number
}

type ProbeOutcome =
  | { kind: 'gone' }
  | { kind: 'complete' }
  | { kind: 'byte-resume'; offset: number }
  | { kind: 'auth' }
  | { kind: 'network' }

let defaultStore: RecordRemovalUploadStore | null = null
let tusModulePromise: Promise<typeof import('tus-js-client')> | null = null

function defaultUploadStore(): RecordRemovalUploadStore {
  defaultStore ??= createBrowserUploadStore()
  return defaultStore
}

function loadTusModule(): Promise<typeof import('tus-js-client')> {
  tusModulePromise ??= import('tus-js-client')
  return tusModulePromise
}

function csrfHeaders(): Record<string, string> {
  const token = getCsrfToken()
  return token === null ? {} : { 'X-CSRF-Token': token }
}

async function controlFetch(
  method: 'HEAD' | 'DELETE',
  url: string,
): Promise<{ status: number; url: string; offset: number | null; length: number | null } | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), UPLOAD_CONTROL_REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      method,
      headers: { 'Tus-Resumable': TUS_VERSION, ...csrfHeaders() },
      credentials: 'same-origin',
      redirect: 'manual',
      signal: controller.signal,
    })
    if (response.status === 0 || (response.status >= 300 && response.status < 400)) {
      return null
    }
    const finalUrl = new URL(response.url, locationOrigin())
    if (finalUrl.origin !== locationOrigin()) {
      return null
    }
    return {
      status: response.status,
      url: finalUrl.toString(),
      offset: parseHeaderNumber(response.headers.get('Upload-Offset')),
      length: parseHeaderNumber(response.headers.get('Upload-Length')),
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function probeUpload(ticket: UploadTicket | null): Promise<ProbeOutcome> {
  if (ticket === null) {
    return { kind: 'network' }
  }
  const response = await controlFetch('HEAD', ticket.uploadUrl)
  if (response === null) {
    return { kind: 'network' }
  }
  if (response.status === 401) {
    return { kind: 'auth' }
  }
  if (response.status === 404 || response.status === 410) {
    return { kind: 'gone' }
  }
  if (response.status >= 200 && response.status < 300 && response.offset !== null && response.length !== null) {
    if (response.offset === response.length) {
      return { kind: 'complete' }
    }
    return { kind: 'byte-resume', offset: response.offset }
  }
  return { kind: 'network' }
}

async function bestEffortDeleteTicket(ticket: UploadTicket): Promise<void> {
  await controlFetch('DELETE', ticket.uploadUrl)
}

async function withAbortBound(promise: Promise<unknown>): Promise<void> {
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null
  try {
    await Promise.race([
      promise.then(
        () => undefined,
        () => undefined,
      ),
      new Promise<void>((resolve) => {
        fallbackTimer = setTimeout(resolve, UPLOAD_CONTROL_REQUEST_TIMEOUT_MS)
      }),
    ])
  } finally {
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer)
    }
  }
}

export function createResumableUpload<TOutput>(options: ResumableUploadOptions<TOutput>): ResumableUpload<TOutput> {
  const onState = options.onState ?? null
  let generation = 0
  let disposed = false
  let run: UploadRun<TOutput> | null = null
  const publisher = createUploadStatePublisher({
    onState,
    isDisposed: () => disposed,
  })
  const draft = publisher.draft
  const speed = publisher.speed
  const emit = publisher.emit
  const requestGenerations = new WeakMap<object, number | null>()
  const requestTags = new WeakMap<object, number>()
  const responseGenerations = new WeakMap<object, number | null | undefined>()
  let inflight: { request: TusHttpRequestLike; method: string; completed: boolean } | null = null
  let stallTimer: ReturnType<typeof setTimeout> | null = null
  let controlTimer: ReturnType<typeof setTimeout> | null = null
  let onlineHandler: (() => void) | null = null

  function syncOnlineListener(): void {
    if (disposed) {
      detachOnlineListener()
      return
    }
    const current = run
    if (current === null) {
      detachOnlineListener()
      return
    }
    if (current.file === null) {
      detachOnlineListener()
      return
    }
    if (draft.phase !== 'error' || draft.error?.resumable !== true) {
      detachOnlineListener()
      return
    }
    if (onlineHandler !== null || typeof window === 'undefined') {
      return
    }
    onlineHandler = () => {
      void resume()
    }
    window.addEventListener('online', onlineHandler)
  }

  function detachOnlineListener(): void {
    if (onlineHandler === null) {
      return
    }
    window?.removeEventListener('online', onlineHandler)
    onlineHandler = null
  }

  function clearWatchdogs(): void {
    if (stallTimer !== null) {
      clearTimeout(stallTimer)
      stallTimer = null
    }
    if (controlTimer !== null) {
      clearTimeout(controlTimer)
      controlTimer = null
    }
  }

  function armStallTimer(): void {
    if (stallTimer !== null) {
      clearTimeout(stallTimer)
    }
    stallTimer = setTimeout(() => {
      stallTimer = null
      onStall()
    }, UPLOAD_STALL_MS)
  }

  function armControlTimer(request: TusHttpRequestLike): void {
    if (controlTimer !== null) {
      clearTimeout(controlTimer)
    }
    controlTimer = setTimeout(() => {
      controlTimer = null
      onControlTimeout(request)
    }, UPLOAD_CONTROL_REQUEST_TIMEOUT_MS)
  }

  function isStaleRun(current: UploadRun<TOutput>, runGeneration: number): boolean {
    return disposed || run !== current || generation !== runGeneration || current.status !== 'active'
  }

  function generationForError(error: unknown): number | null | undefined {
    if (!isRecord(error)) {
      return undefined
    }
    const request = error.originalRequest
    if (!isRecord(request)) {
      return undefined
    }
    return requestGenerations.get(request)
  }

  function endRun(current: UploadRun<TOutput>, error: UploadError): void {
    current.status = 'ended'
    clearWatchdogs()
    draft.phase = 'error'
    draft.retryAt = null
    draft.error = error
    if (!error.resumable) {
      current.file = null
      current.upload = null
    }
    emit(true)
    current.reject(new Error(error.message))
    syncOnlineListener()
  }

  function watchdogRestart(): void {
    const current = run
    if (disposed || current?.status !== 'active' || current.upload === null) {
      return
    }
    clearWatchdogs()
    current.restartsWithoutAck =
      current.acknowledgedOffset > current.ackOffsetAtLastRestart ? 1 : current.restartsWithoutAck + 1
    current.ackOffsetAtLastRestart = current.acknowledgedOffset
    if (current.restartsWithoutAck >= 3) {
      void current.upload.abort()
      endRun(current, {
        message: current.snapshot.fallbackErrorMessage,
        status: null,
        resumable: true,
        authRequired: false,
      })
      return
    }
    generation += 1
    current.generation = generation
    void current.upload.abort()
    current.upload.start()
  }

  function onStall(): void {
    if (disposed || run?.status !== 'active') {
      return
    }
    watchdogRestart()
  }

  function onControlTimeout(request: TusHttpRequestLike): void {
    if (disposed) {
      void request.abort()
      return
    }
    const current = run
    if (requestGenerations.get(request) !== generation || current?.status !== 'active') {
      void request.abort()
      return
    }
    watchdogRestart()
  }

  function onBeforeRequest(current: UploadRun<TOutput>, req: TusHttpRequestLike): void {
    if (disposed) {
      requestGenerations.set(req, null)
      throw new Error('kobato upload: the controller is disposed')
    }
    const token = getCsrfToken()
    if (token !== null) {
      req.setHeader('X-CSRF-Token', token)
    }
    const method = req.getMethod()
    if (method === 'DELETE') {
      requestGenerations.set(req, null)
      return
    }
    if (current !== run || current.status !== 'active') {
      requestGenerations.set(req, null)
      throw new Error('kobato upload: request outside an active run')
    }
    requestGenerations.set(req, generation)
    inflight = { request: req, method, completed: false }
    if (method === 'PATCH') {
      if (draft.phase === 'preparing' || draft.phase === 'retrying') {
        draft.phase = 'uploading'
        draft.retryAt = null
        emit(true)
      }
      armStallTimer()
    } else if (method === 'HEAD') {
      armControlTimer(req)
    }
  }

  function onAfterResponse(current: UploadRun<TOutput>, req: TusHttpRequestLike, res: TusHttpResponseLike): void {
    const stamp = requestGenerations.get(req)
    responseGenerations.set(res, stamp)
    if (inflight?.request === req) {
      inflight.completed = true
    }
    if (requestTags.get(req) !== generation) {
      return
    }
    if (stamp === undefined || stamp === null) {
      if (req.getMethod() === 'DELETE') {
        clearWatchdogs()
      }
      return
    }
    if (stamp !== generation || current !== run || current.status !== 'active') {
      return
    }
    clearWatchdogs()
    const status = res.getStatus()
    if (status < 200 || status >= 300) {
      return
    }
    const method = req.getMethod()
    const offset = parseHeaderNumber(res.getHeader('Upload-Offset'))
    const expiresAt = res.getHeader('Upload-Expires')
    let recordDirty = false
    if (current.record !== null && expiresAt !== undefined && expiresAt !== null && expiresAt !== '') {
      current.record.ticket.expiresAt = expiresAt
      recordDirty = true
    }
    if (method === 'HEAD') {
      const chunkSize = parseHeaderNumber(res.getHeader(UPLOAD_CHUNK_SIZE_HEADER))
      if (chunkSize !== null && isEffectiveChunkSize(chunkSize) && current.upload !== null) {
        current.upload.options.chunkSize = chunkSize
        if (current.record !== null) {
          current.record.ticket.chunkSize = chunkSize
        }
        recordDirty = true
      }
      if (offset !== null) {
        current.acknowledgedOffset = Math.max(current.acknowledgedOffset, offset)
      }
      if (recordDirty && current.record !== null) {
        current.store.write(current.fingerprint, current.record)
      }
      return
    }
    if (method === 'PATCH' && offset !== null) {
      current.acknowledgedOffset = Math.max(current.acknowledgedOffset, offset)
      draft.sentBytes = offset
      if (offset === draft.totalBytes) {
        draft.bytesComplete = true
      }
      if (current.record !== null) {
        current.record.sentBytes = offset
        current.store.write(current.fingerprint, current.record)
      }
      emit(true)
    }
  }

  function onUploadProgress(current: UploadRun<TOutput>, bytesSent: number): void {
    if (disposed || current !== run || current.status !== 'active') {
      return
    }
    if (inflight?.method !== 'PATCH' || inflight.completed) {
      return
    }
    speed.push(bytesSent)
    draft.sentBytes = bytesSent
    if (draft.phase === 'preparing' || draft.phase === 'retrying') {
      draft.phase = 'uploading'
      draft.retryAt = null
    }
    armStallTimer()
    emit(false)
  }

  function onUploadError(current: UploadRun<TOutput>, error: unknown): void {
    if (disposed || current !== run || current.status !== 'active') {
      return
    }
    const stamp = generationForError(error)
    if (stamp === null || (stamp !== undefined && stamp !== generation)) {
      return
    }
    const status = statusOfError(error)
    const message = messageOfError(error, current.snapshot.fallbackErrorMessage)
    if (status === 401) {
      endRun(current, { message, status, resumable: true, authRequired: true })
      return
    }
    if (status === 404 || status === 410) {
      current.store.remove(current.fingerprint)
      endRun(current, { message, status, resumable: false, authRequired: false })
      return
    }
    endRun(current, { message, status, resumable: true, authRequired: false })
  }

  function onUploadSuccess(current: UploadRun<TOutput>, payload: { lastResponse: TusHttpResponseLike }): void {
    if (disposed || current !== run || current.status !== 'active') {
      return
    }
    if (responseGenerations.get(payload.lastResponse) !== generation) {
      return
    }
    clearWatchdogs()
    draft.bytesComplete = true
    draft.phase = 'processing'
    draft.retryAt = null
    emit(true)
    void completeUpload(current, generation)
  }

  async function reconcileCompletion(
    current: UploadRun<TOutput>,
    error: unknown,
    runGeneration: number,
  ): Promise<void> {
    const message = messageOfError(error, current.snapshot.fallbackErrorMessage)
    const status = statusOfError(error)
    const outcome = await probeUpload(current.ticket)
    if (isStaleRun(current, runGeneration)) {
      return
    }
    if (outcome.kind === 'gone') {
      current.store.remove(current.fingerprint)
      endRun(current, { message, status, resumable: false, authRequired: false })
      return
    }
    if (outcome.kind === 'complete') {
      current.completionOnly = true
    } else {
      current.completionOnly = false
      if (outcome.kind === 'byte-resume' && current.record !== null) {
        current.record.sentBytes = Math.max(current.record.sentBytes, outcome.offset)
        current.store.write(current.fingerprint, current.record)
      }
    }
    endRun(current, { message, status, resumable: true, authRequired: outcome.kind === 'auth' })
  }

  async function completeUpload(current: UploadRun<TOutput>, runGeneration: number): Promise<void> {
    const ticket = current.ticket
    if (ticket === null) {
      endRun(current, {
        message: current.snapshot.fallbackErrorMessage,
        status: null,
        resumable: false,
        authRequired: false,
      })
      return
    }
    try {
      const output = await current.snapshot.complete(ticket.id)
      if (isStaleRun(current, runGeneration)) {
        return
      }
      current.store.remove(current.fingerprint)
      current.status = 'ended'
      current.file = null
      current.upload = null
      draft.phase = 'success'
      draft.error = null
      draft.bytesComplete = true
      emit(true)
      current.resolve(output)
      syncOnlineListener()
      current.snapshot.onCompleted?.(output)
    } catch (error) {
      if (isStaleRun(current, runGeneration)) {
        return
      }
      await reconcileCompletion(current, error, runGeneration)
    }
  }

  function tusOptionsFor(current: UploadRun<TOutput>, fingerprint: string) {
    return {
      uploadUrl: current.ticket?.uploadUrl ?? null,
      chunkSize: current.ticket?.chunkSize,
      fingerprint: async () => fingerprint,
      storeFingerprintForResuming: false,
      removeFingerprintOnSuccess: false,
      headers: csrfHeaders(),
      onBeforeRequest: (req: TusHttpRequestLike) => {
        onBeforeRequest(current, req)
      },
      onAfterResponse: (req: TusHttpRequestLike, res: TusHttpResponseLike) => {
        onAfterResponse(current, req, res)
      },
      onProgress: (bytesSent: number) => {
        onUploadProgress(current, bytesSent)
      },
      onSuccess: (payload: { lastResponse: TusHttpResponseLike }) => {
        onUploadSuccess(current, payload)
      },
      onError: (error: unknown) => {
        onUploadError(current, error)
      },
    }
  }

  function taggedHttpStack(stack: TusHttpStack | undefined, current: UploadRun<TOutput>): TusHttpStack | undefined {
    if (stack === undefined) {
      return undefined
    }
    return {
      createRequest(method: string, url: string) {
        const request = stack.createRequest(method, url)
        requestTags.set(request, current.generation)
        return request
      },
      getName() {
        return stack.getName()
      },
    }
  }

  async function beginRun(current: UploadRun<TOutput>, file: File, runGeneration: number): Promise<void> {
    try {
      current.fingerprint = computeFingerprint({
        origin: locationOrigin(),
        scope: current.snapshot.scope,
        kind: current.snapshot.kind,
        key: current.snapshot.resume.key,
        intent: current.snapshot.resume.intent,
        ownerKey: current.snapshot.resume.ownerKey ?? null,
        file: {
          name: file.name,
          type: file.type,
          size: file.size,
          lastModified: file.lastModified,
        },
      })
      const record = current.store.read(current.fingerprint)
      if (record === null) {
        const ticket = await current.snapshot.create(current.abortController.signal)
        if (isStaleRun(current, runGeneration)) {
          if (!disposed) {
            await bestEffortDeleteTicket(ticket)
          }
          return
        }
        validateTicket(ticket, current.snapshot.scope, locationOrigin())
        const fresh: StoredUploadRecord = {
          v: 1,
          scope: current.snapshot.scope,
          key: current.snapshot.resume.key,
          ticket,
          fileFacts: {
            name: file.name,
            type: file.type,
            size: file.size,
            lastModified: file.lastModified,
          },
          intent: current.snapshot.resume.intent ?? null,
          sentBytes: 0,
          createdAt: new Date().toISOString(),
        }
        current.store.write(current.fingerprint, fresh)
        current.record = fresh
        current.ticket = ticket
      } else {
        current.record = record
        current.ticket = record.ticket
      }
      draft.reloadResumable = current.store.durable
      draft.uploadId = current.ticket.id
      emit(true)
      if (isStaleRun(current, runGeneration)) {
        return
      }
      const tus = await loadTusModule()
      if (isStaleRun(current, runGeneration)) {
        return
      }
      const upload = new tus.Upload(file, tusOptionsFor(current, current.fingerprint))
      upload.options.httpStack = taggedHttpStack(upload.options.httpStack, current)
      const tusShouldRetry = upload.options.onShouldRetry
      upload.options.onShouldRetry = (error, retryAttempt, retryOptions) => {
        const eligible =
          tusShouldRetry === null || tusShouldRetry === undefined
            ? true
            : tusShouldRetry(error, retryAttempt, retryOptions)
        if (eligible && !disposed && current === run && current.status === 'active') {
          const stamp = generationForError(error)
          if (stamp === undefined || stamp === generation) {
            const delay = retryOptions.retryDelays?.[retryAttempt] ?? 0
            draft.attempt = retryAttempt + 1
            draft.retryAt = Date.now() + delay
            draft.phase = 'retrying'
            emit(true)
          }
        }
        return eligible
      }
      current.upload = upload
      upload.start()
    } catch (error) {
      if (isStaleRun(current, runGeneration)) {
        return
      }
      const status = statusOfError(error)
      const message = messageOfError(error, current.snapshot.fallbackErrorMessage)
      if (status === 401) {
        endRun(current, { message, status, resumable: true, authRequired: true })
      } else {
        endRun(current, { message, status, resumable: false, authRequired: false })
      }
    }
  }

  function beginByteResume(current: UploadRun<TOutput>): void {
    generation += 1
    clearWatchdogs()
    current.generation = generation
    current.status = 'active'
    current.completionOnly = false
    current.ackOffsetAtLastRestart = current.acknowledgedOffset
    current.restartsWithoutAck = 0
    draft.error = null
    draft.phase = 'preparing'
    emit(true)
    syncOnlineListener()
    if (current.upload !== null) {
      current.upload.start()
    }
  }

  function beginCreateRetry(current: UploadRun<TOutput>): void {
    const file = current.file
    if (file === null) {
      return
    }
    generation += 1
    clearWatchdogs()
    current.generation = generation
    current.status = 'active'
    current.fingerprint = ''
    current.ticket = null
    current.record = null
    current.completionOnly = false
    current.acknowledgedOffset = 0
    current.ackOffsetAtLastRestart = 0
    current.restartsWithoutAck = 0
    draft.sentBytes = 0
    draft.attempt = 0
    draft.retryAt = null
    draft.bytesComplete = false
    draft.reloadResumable = false
    draft.uploadId = null
    draft.error = null
    draft.phase = 'preparing'
    speed.reset()
    inflight = null
    emit(true)
    syncOnlineListener()
    void beginRun(current, file, generation)
  }

  function beginCompletionRetry(current: UploadRun<TOutput>): void {
    generation += 1
    clearWatchdogs()
    current.generation = generation
    current.status = 'active'
    draft.error = null
    draft.phase = 'processing'
    emit(true)
    syncOnlineListener()
    void completeUpload(current, generation)
  }

  function start(file: File): Promise<TOutput> {
    if (disposed) {
      return Promise.reject(new Error('the upload controller is disposed'))
    }
    const current = run
    if (current !== null) {
      if (current.status === 'active') {
        if (current.file === file) {
          return current.promise
        }
        return Promise.reject(new Error('another upload is already running; pause, cancel or finish it first'))
      }
      if (current.status === 'paused') {
        if (current.file === file) {
          return current.promise
        }
        current.reject(new Error('upload replaced by a new upload'))
      }
    }
    generation += 1
    const runGeneration = generation
    const snapshot: ControllerSnapshot<TOutput> = {
      scope: options.scope,
      kind: options.kind,
      resume: options.resume,
      create: options.create,
      complete: options.complete,
      fallbackErrorMessage: options.fallbackErrorMessage ?? DEFAULT_FALLBACK_ERROR_MESSAGE,
      store: options.store ?? defaultUploadStore(),
      onCompleted: options.onCompleted ?? null,
    }
    const store = snapshot.store
    draft.phase = 'preparing'
    draft.fileName = file.name
    draft.totalBytes = file.size
    draft.sentBytes = 0
    draft.attempt = 0
    draft.retryAt = null
    draft.error = null
    draft.bytesComplete = false
    draft.reloadResumable = false
    draft.uploadId = null
    speed.reset()
    inflight = null
    const abortController = new AbortController()
    let resolveRun: (value: TOutput) => void = () => undefined
    let rejectRun: (error: Error) => void = () => undefined
    const promise = new Promise<TOutput>((resolve, reject) => {
      resolveRun = resolve
      rejectRun = reject
    })
    const next: UploadRun<TOutput> = {
      file,
      snapshot,
      store,
      fingerprint: '',
      abortController,
      generation: runGeneration,
      upload: null,
      ticket: null,
      record: null,
      promise,
      resolve: resolveRun,
      reject: rejectRun,
      status: 'active',
      completionOnly: false,
      acknowledgedOffset: 0,
      ackOffsetAtLastRestart: 0,
      restartsWithoutAck: 0,
    }
    run = next
    emit(true)
    syncOnlineListener()
    void beginRun(next, file, runGeneration)
    return promise
  }

  async function pause(): Promise<void> {
    if (disposed) {
      return
    }
    const current = run
    if (current?.status !== 'active' || current.upload === null) {
      return
    }
    clearWatchdogs()
    current.status = 'paused'
    draft.phase = 'paused'
    draft.retryAt = null
    emit(true)
    await withAbortBound(current.upload.abort())
    syncOnlineListener()
  }

  function resume(): Promise<void> {
    if (disposed) {
      return Promise.resolve()
    }
    const current = run
    if (current === null) {
      return Promise.resolve()
    }
    if (current.status === 'active') {
      return Promise.resolve()
    }
    if (draft.phase === 'paused' && current.upload !== null) {
      beginByteResume(current)
      return Promise.resolve()
    }
    if (draft.phase === 'error' && draft.error?.resumable === true) {
      if (current.completionOnly) {
        beginCompletionRetry(current)
        return Promise.resolve()
      }
      if (current.upload !== null) {
        beginByteResume(current)
        return Promise.resolve()
      }
      if (current.file !== null) {
        beginCreateRetry(current)
        return Promise.resolve()
      }
    }
    return Promise.resolve()
  }

  async function cancel(): Promise<void> {
    if (disposed) {
      return
    }
    const current = run
    if (current === null) {
      return
    }
    const resumableError = draft.phase === 'error' && draft.error?.resumable === true
    if (current.status === 'ended' && !resumableError) {
      return
    }
    generation += 1
    current.generation = generation
    current.abortController.abort()
    clearWatchdogs()
    publisher.clearPendingEmit()
    const upload = current.upload
    const ticket = current.ticket
    current.status = 'ended'
    if (current.fingerprint !== '') {
      current.store.remove(current.fingerprint)
    }
    draft.phase = 'cancelled'
    draft.retryAt = null
    draft.error = null
    current.file = null
    current.upload = null
    emit(true)
    current.reject(new Error('upload cancelled'))
    syncOnlineListener()
    if (upload !== null) {
      await withAbortBound(upload.abort(true))
      return
    }
    if (ticket !== null) {
      await bestEffortDeleteTicket(ticket)
    }
  }

  function dispose(): void {
    if (disposed) {
      return
    }
    disposed = true
    detachOnlineListener()
    if (stallTimer !== null) {
      clearTimeout(stallTimer)
      stallTimer = null
    }
    if (controlTimer !== null) {
      clearTimeout(controlTimer)
      controlTimer = null
    }
    publisher.clearPendingEmit()
    const current = run
    if (current !== null) {
      current.abortController.abort()
      if (current.upload !== null) {
        void current.upload.abort()
        current.upload = null
      }
      current.file = null
      if (current.status !== 'ended') {
        current.status = 'ended'
        current.reject(new Error('the upload controller is disposed'))
      }
    }
    publisher.clearListeners()
  }

  return {
    start,
    pause,
    resume,
    cancel,
    dispose,
    getState: () => publisher.state(),
    subscribe(listener: () => void): () => void {
      if (disposed) {
        return () => undefined
      }
      return publisher.subscribe(listener)
    },
  }
}

export function listPendingResumableUploads(options: { scope: UploadScope; key: string }): StoredUploadRecord[] {
  return defaultUploadStore().listByKey(options.scope, options.key)
}

export async function discardResumableUpload(record: StoredUploadRecord): Promise<void> {
  await bestEffortDeleteTicket(record.ticket)
  defaultUploadStore().removeRecord(record)
}
