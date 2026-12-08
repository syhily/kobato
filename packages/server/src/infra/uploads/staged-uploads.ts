import type { SetupUploadCreateInput } from '@kobato/api/contracts/account/setup'
import type { AdminUploadCreateInput } from '@kobato/api/contracts/admin/uploads'
import type { FileHandle } from 'node:fs/promises'

import {
  TUS_BASE_PATHS,
  UPLOAD_COMPLETE_TTL_MS,
  UPLOAD_IDLE_EVICTION_MS,
  UPLOAD_INCOMPLETE_TTL_MS,
  UPLOAD_MAX_PENDING_PER_OWNER,
  UPLOAD_STAGING_MAX_BYTES,
  UPLOAD_STAGING_MAX_COUNT,
  UPLOAD_TURN_WAIT_MS,
} from '@kobato/api/contracts/primitives'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { uploadsDir } from '@kobato/server/infra/data-paths'
import { getLogger } from '@kobato/server/infra/logger'
import { registerProductStateReset } from '@kobato/server/infra/test-state'
import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

const log = getLogger('uploads.staged')

const UPLOAD_ID_PATTERN = /^[A-Za-z0-9-]{36}$/
const FILE_MODE = 0o600
const APPEND_IDLE_TIMEOUT_MS = 60_000
const SIDECAR_SUFFIX = '.json'

export type UploadScope = keyof typeof TUS_BASE_PATHS
export type StagedUploadPayload = AdminUploadCreateInput | SetupUploadCreateInput
export type StagedUploadAdmissionReason = 'owner_cap' | 'staging_full'
export type StagedUploadAppendFailure = 'idle_timeout' | 'over_length'

export interface StagedUploadRecord {
  v: 1
  id: string
  scope: UploadScope
  ownerKey: string
  payload: StagedUploadPayload
  createdAt: string
  expiresAt: string
  completedAt: string | null
  size: number
}

export interface StagedUploadTurn {
  signal?: AbortSignal
  waitMs?: number
}

export class StagedUploadInvalidIdError extends Error {
  constructor(readonly id: string) {
    super(`the staged upload id does not have the upload id shape: ${id}`)
    this.name = 'StagedUploadInvalidIdError'
  }
}

export class StagedUploadAdmissionError extends Error {
  constructor(readonly reason: StagedUploadAdmissionReason) {
    super(
      reason === 'owner_cap'
        ? 'the owner already holds the maximum number of staged uploads'
        : 'the staging area is full',
    )
    this.name = 'StagedUploadAdmissionError'
  }
}

export class StagedUploadBusyError extends Error {
  constructor() {
    super('the staged upload is busy with another operation')
    this.name = 'StagedUploadBusyError'
  }
}

export class StagedUploadAppendError extends Error {
  constructor(readonly reason: StagedUploadAppendFailure) {
    super(
      reason === 'idle_timeout'
        ? 'no chunk arrived within the append idle timeout'
        : 'the body would pass the declared upload length',
    )
    this.name = 'StagedUploadAppendError'
  }
}

export interface StagedUploadSidecar {
  v: 1
  id: string
  scope: UploadScope
  ownerKey: string
  payload: StagedUploadPayload
  createdAt: string
  expiresAt: string
  completedAt?: string
}

function assertUploadId(id: string): void {
  if (!UPLOAD_ID_PATTERN.test(id)) {
    throw new StagedUploadInvalidIdError(id)
  }
}

function sidecarPath(id: string): string {
  return path.join(uploadsDir(), `${id}${SIDECAR_SUFFIX}`)
}

function tmpPath(base: string): string {
  return path.join(uploadsDir(), `.${base}.${randomUUID()}.tmp`)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isUploadScope(value: unknown): value is UploadScope {
  return value === 'admin' || value === 'account-setup'
}

function parseIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function parseSidecar(raw: string, id: string): StagedUploadSidecar | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(parsed)) {
    return null
  }
  const { scope, ownerKey, payload, createdAt, expiresAt, completedAt } = parsed
  if (
    parsed.v !== 1 ||
    parsed.id !== id ||
    !isUploadScope(scope) ||
    typeof ownerKey !== 'string' ||
    !isRecord(payload) ||
    !isRecord(payload.file) ||
    typeof payload.file.byteLength !== 'number' ||
    !parseIsoDate(createdAt) ||
    !parseIsoDate(expiresAt) ||
    !(completedAt === undefined || parseIsoDate(completedAt))
  ) {
    return null
  }
  return {
    v: 1,
    id,
    scope,
    ownerKey,
    payload: unsafeCast<StagedUploadPayload>(payload),
    createdAt,
    expiresAt,
    completedAt,
  }
}

async function readSidecar(id: string): Promise<StagedUploadSidecar | null> {
  let raw: string
  try {
    raw = await readFile(sidecarPath(id), 'utf8')
  } catch {
    return null
  }
  return parseSidecar(raw, id)
}

async function writeSidecar(sidecar: StagedUploadSidecar): Promise<void> {
  const tmp = tmpPath(`${sidecar.id}${SIDECAR_SUFFIX}`)
  await writeFile(tmp, JSON.stringify(sidecar), { mode: FILE_MODE })
  await rename(tmp, sidecarPath(sidecar.id))
}

async function createDataFile(id: string): Promise<void> {
  const tmp = tmpPath(id)
  const handle = await open(tmp, 'w', FILE_MODE)
  await handle.close()
  await rename(tmp, stagedUploadPath(id))
}

async function dataSize(id: string): Promise<number> {
  const info = await stat(stagedUploadPath(id)).catch(() => null)
  if (!info?.isFile()) {
    return 0
  }
  return info.size
}

function recordOf(sidecar: StagedUploadSidecar, size: number): StagedUploadRecord {
  return {
    v: 1,
    id: sidecar.id,
    scope: sidecar.scope,
    ownerKey: sidecar.ownerKey,
    payload: sidecar.payload,
    createdAt: sidecar.createdAt,
    expiresAt: sidecar.expiresAt,
    completedAt: sidecar.completedAt ?? null,
    size,
  }
}

export function stagedUploadPath(id: string): string {
  assertUploadId(id)
  return path.join(uploadsDir(), id)
}

export async function readStagedUpload(id: string): Promise<StagedUploadRecord | null> {
  assertUploadId(id)
  const sidecar = await readSidecar(id)
  if (sidecar === null) {
    return null
  }
  return recordOf(sidecar, await dataSize(id))
}

export async function removeStagedUpload(record: StagedUploadRecord): Promise<void> {
  assertUploadId(record.id)
  await rm(sidecarPath(record.id), { force: true })
  await rm(stagedUploadPath(record.id), { force: true })
}

interface RegistryUsage {
  ownerCounts: Map<UploadScope, Map<string, number>>
  globalCount: number
  reservedBytes: number
  records: StagedUploadSidecar[]
}

function countRecord(usage: RegistryUsage, sidecar: StagedUploadSidecar): void {
  const owners = usage.ownerCounts.get(sidecar.scope) ?? new Map<string, number>()
  usage.ownerCounts.set(sidecar.scope, owners)
  owners.set(sidecar.ownerKey, (owners.get(sidecar.ownerKey) ?? 0) + 1)
  usage.globalCount += 1
  usage.reservedBytes += sidecar.payload.file.byteLength
}

function releaseRecord(usage: RegistryUsage, sidecar: StagedUploadSidecar): void {
  const owners = usage.ownerCounts.get(sidecar.scope)
  const count = owners?.get(sidecar.ownerKey) ?? 0
  if (owners !== undefined && count > 1) {
    owners.set(sidecar.ownerKey, count - 1)
  } else {
    owners?.delete(sidecar.ownerKey)
  }
  usage.globalCount -= 1
  usage.reservedBytes -= sidecar.payload.file.byteLength
  usage.records = usage.records.filter((record) => record.id !== sidecar.id)
}

async function scanUsage(): Promise<RegistryUsage> {
  const usage: RegistryUsage = { ownerCounts: new Map(), globalCount: 0, reservedBytes: 0, records: [] }
  const entries = await readdir(uploadsDir()).catch(() => [] as string[])
  const committed = new Set<string>()
  const dataCandidates: string[] = []
  for (const entry of entries) {
    if (entry.endsWith(SIDECAR_SUFFIX)) {
      const id = entry.slice(0, -SIDECAR_SUFFIX.length)
      if (!UPLOAD_ID_PATTERN.test(id)) {
        continue
      }
      const sidecar = await readSidecar(id)
      if (sidecar === null) {
        continue
      }
      countRecord(usage, sidecar)
      usage.records.push(sidecar)
      committed.add(id)
      continue
    }
    if (UPLOAD_ID_PATTERN.test(entry)) {
      dataCandidates.push(entry)
    }
  }
  for (const entry of dataCandidates) {
    if (committed.has(entry)) {
      continue
    }
    const info = await stat(path.join(uploadsDir(), entry)).catch(() => null)
    if (info?.isFile()) {
      usage.reservedBytes += info.size
    }
  }
  return usage
}

function lastActivityOf(sidecar: StagedUploadSidecar): number {
  if (sidecar.completedAt !== undefined) {
    return Date.parse(sidecar.completedAt)
  }
  return Date.parse(sidecar.expiresAt) - UPLOAD_INCOMPLETE_TTL_MS
}

function lastActivityOfRecord(record: StagedUploadRecord): number {
  if (record.completedAt !== null) {
    return Date.parse(record.completedAt)
  }
  return Date.parse(record.expiresAt) - UPLOAD_INCOMPLETE_TTL_MS
}

async function evictMostIdle(
  candidates: StagedUploadSidecar[],
  ownerFilter: { scope: UploadScope; ownerKey: string } | null,
): Promise<StagedUploadSidecar | null> {
  const ordered = [...candidates].sort((first, second) => lastActivityOf(first) - lastActivityOf(second))
  const cutoff = Date.now() - UPLOAD_IDLE_EVICTION_MS
  for (const candidate of ordered) {
    if (lastActivityOf(candidate) > cutoff) {
      return null
    }
    let evicted: StagedUploadSidecar | null = null
    try {
      await withStagedUpload(
        candidate.id,
        async (record) => {
          const freshCutoff = Date.now() - UPLOAD_IDLE_EVICTION_MS
          if (
            record === null ||
            lastActivityOfRecord(record) > freshCutoff ||
            (ownerFilter !== null && (record.scope !== ownerFilter.scope || record.ownerKey !== ownerFilter.ownerKey))
          ) {
            return
          }
          await removeStagedUpload(record)
          evicted = candidate
        },
        { waitMs: 0 },
      )
    } catch (error) {
      if (error instanceof StagedUploadBusyError) {
        continue
      }
      throw error
    }
    if (evicted !== null) {
      log.info('Staged upload evicted for quota', { id: candidate.id, scope: candidate.scope })
      return evicted
    }
  }
  return null
}

async function admit(
  input: { scope: UploadScope; ownerKey: string },
  declaredLength: number,
  usage: RegistryUsage,
): Promise<void> {
  if (declaredLength > UPLOAD_STAGING_MAX_BYTES) {
    throw new StagedUploadAdmissionError('staging_full')
  }
  while (true) {
    const ownerCount = usage.ownerCounts.get(input.scope)?.get(input.ownerKey) ?? 0
    const ownerCapReached = ownerCount + 1 > UPLOAD_MAX_PENDING_PER_OWNER
    const globalCountReached = usage.globalCount + 1 > UPLOAD_STAGING_MAX_COUNT
    const byteLimitReached = usage.reservedBytes + declaredLength > UPLOAD_STAGING_MAX_BYTES
    if (!ownerCapReached && !globalCountReached && !byteLimitReached) {
      return
    }
    const candidates = ownerCapReached
      ? usage.records.filter((record) => record.scope === input.scope && record.ownerKey === input.ownerKey)
      : usage.records
    const evicted = await evictMostIdle(
      candidates,
      ownerCapReached ? { scope: input.scope, ownerKey: input.ownerKey } : null,
    )
    if (evicted === null) {
      throw new StagedUploadAdmissionError(ownerCapReached ? 'owner_cap' : 'staging_full')
    }
    releaseRecord(usage, evicted)
  }
}

let registryTail: Promise<unknown> = Promise.resolve()

function withRegistryLock<T>(run: () => Promise<T>): Promise<T> {
  const result = registryTail.then(run, run)
  registryTail = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

export async function createStagedUpload(input: {
  scope: UploadScope
  ownerKey: string
  payload: StagedUploadPayload
}): Promise<StagedUploadRecord> {
  return withRegistryLock(async () => {
    const declaredLength = input.payload.file.byteLength
    const now = new Date()
    const id = randomUUID()
    const usage = await scanUsage()
    await admit(input, declaredLength, usage)
    await mkdir(uploadsDir(), { recursive: true, mode: 0o700 })
    await createDataFile(id)
    const completeFromCreation = declaredLength === 0
    const sidecar: StagedUploadSidecar = {
      v: 1,
      id,
      scope: input.scope,
      ownerKey: input.ownerKey,
      payload: input.payload,
      createdAt: now.toISOString(),
      expiresAt: new Date(
        now.getTime() + (completeFromCreation ? UPLOAD_COMPLETE_TTL_MS : UPLOAD_INCOMPLETE_TTL_MS),
      ).toISOString(),
      completedAt: completeFromCreation ? now.toISOString() : undefined,
    }
    await writeSidecar(sidecar)
    return recordOf(sidecar, 0)
  })
}

const turns = new Map<string, Promise<void>>()

export function __resetStagedUploadsForTests(): void {
  turns.clear()
  registryTail = Promise.resolve()
}

registerProductStateReset(__resetStagedUploadsForTests)

export function __stagedUploadTurnCountForTests(): number {
  return turns.size
}

export function __stagedUploadEvictMostIdleForTests(
  candidates: StagedUploadSidecar[],
  ownerFilter: { scope: UploadScope; ownerKey: string } | null,
): Promise<StagedUploadSidecar | null> {
  return evictMostIdle(candidates, ownerFilter)
}

async function forgetSettledTurn(id: string, chain: Promise<void>): Promise<void> {
  await chain
  if (turns.get(id) === chain) {
    turns.delete(id)
  }
}

async function waitForTurn(pending: Promise<void>, waitMs: number, signal: AbortSignal | undefined): Promise<void> {
  type TurnOutcome = { kind: 'acquired' } | { kind: 'busy' } | { kind: 'aborted'; reason: unknown }
  const cleanup: Array<() => void> = []
  const racers: Array<Promise<TurnOutcome>> = [pending.then(() => ({ kind: 'acquired' }) as const)]
  if (signal !== undefined) {
    if (signal.aborted) {
      throw signal.reason
    }
    racers.push(
      new Promise<TurnOutcome>((resolve) => {
        const onAbort = () => {
          resolve({ kind: 'aborted', reason: signal.reason })
        }
        signal.addEventListener('abort', onAbort, { once: true })
        cleanup.push(() => signal.removeEventListener('abort', onAbort))
      }),
    )
  }
  if (waitMs === 0) {
    racers.push(Promise.resolve().then(() => ({ kind: 'busy' }) as const))
  } else {
    racers.push(
      new Promise<TurnOutcome>((resolve) => {
        const timer = setTimeout(() => {
          resolve({ kind: 'busy' })
        }, waitMs)
        cleanup.push(() => clearTimeout(timer))
      }),
    )
  }
  try {
    const outcome = await Promise.race(racers)
    if (outcome.kind === 'busy') {
      throw new StagedUploadBusyError()
    }
    if (outcome.kind === 'aborted') {
      throw outcome.reason
    }
  } finally {
    for (const off of cleanup) {
      off()
    }
  }
}

export async function withStagedUpload<T>(
  id: string,
  run: (record: StagedUploadRecord | null) => Promise<T>,
  turn?: StagedUploadTurn,
): Promise<T> {
  assertUploadId(id)
  const signal = turn?.signal
  if (signal?.aborted) {
    throw signal.reason
  }
  const waitMs = turn?.waitMs ?? UPLOAD_TURN_WAIT_MS
  const previous = turns.get(id) ?? Promise.resolve()
  let release!: () => void
  const settled = new Promise<void>((resolve) => {
    release = resolve
  })
  const chain = previous.then(() => settled)
  turns.set(id, chain)
  void forgetSettledTurn(id, chain)
  try {
    await waitForTurn(previous, waitMs, signal)
  } catch (error) {
    release()
    throw error
  }
  try {
    return await run(await readStagedUpload(id))
  } finally {
    release()
  }
}

type PumpFailure =
  | { kind: 'idle' }
  | { kind: 'over_length' }
  | { kind: 'aborted'; reason: unknown }
  | { kind: 'failed'; error: unknown }

interface PumpOutcome {
  size: number
  failure: PumpFailure | null
}

function appendFailureOf(failure: PumpFailure): unknown {
  if (failure.kind === 'idle') {
    return new StagedUploadAppendError('idle_timeout')
  }
  if (failure.kind === 'over_length') {
    return new StagedUploadAppendError('over_length')
  }
  if (failure.kind === 'aborted') {
    return failure.reason
  }
  return failure.error
}

async function pumpAppend(
  body: ReadableStream<Uint8Array>,
  handle: FileHandle,
  start: number,
  declaredLength: number,
  signal: AbortSignal,
): Promise<PumpOutcome> {
  const reader = body.getReader()
  let written = 0
  let closed = false
  let failure: PumpFailure | null = null
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  const stopReading = (next: PumpFailure): void => {
    if (failure !== null) {
      return
    }
    failure = next
    void reader.cancel().catch(() => undefined)
  }
  const onAbort = () => {
    stopReading({ kind: 'aborted', reason: signal.reason })
  }
  if (signal.aborted) {
    failure = { kind: 'aborted', reason: signal.reason }
  } else {
    signal.addEventListener('abort', onAbort, { once: true })
  }
  const writeChunk = async (chunk: Uint8Array, position: number): Promise<boolean> => {
    try {
      await handle.write(chunk, 0, chunk.length, position)
      return true
    } catch (error) {
      failure ??= { kind: 'failed', error: error as unknown }
      return false
    }
  }
  try {
    while (failure === null) {
      idleTimer = setTimeout(() => {
        stopReading({ kind: 'idle' })
      }, APPEND_IDLE_TIMEOUT_MS)
      let result: ReadableStreamReadResult<Uint8Array>
      try {
        result = await reader.read()
      } catch (error) {
        failure ??= { kind: 'failed', error: error as unknown }
        break
      }
      clearTimeout(idleTimer)
      idleTimer = null
      if (result.done) {
        closed = true
        break
      }
      const chunk = result.value
      if (chunk === undefined) {
        continue
      }
      const remaining = declaredLength - start - written
      if (chunk.length > remaining) {
        if (remaining > 0) {
          const fitting = chunk.subarray(0, remaining)
          if (!(await writeChunk(fitting, start + written))) {
            break
          }
          written += fitting.length
        }
        failure ??= { kind: 'over_length' }
        break
      }
      if (!(await writeChunk(chunk, start + written))) {
        break
      }
      written += chunk.length
    }
  } finally {
    if (idleTimer !== null) {
      clearTimeout(idleTimer)
    }
    signal.removeEventListener('abort', onAbort)
    if (!closed) {
      void reader.cancel().catch(() => undefined)
    }
  }
  return { size: start + written, failure }
}

async function advanceSidecar(id: string, completed: boolean): Promise<void> {
  const sidecar = await readSidecar(id)
  if (sidecar === null) {
    return
  }
  const now = new Date()
  const next: StagedUploadSidecar = {
    ...sidecar,
    expiresAt: new Date(now.getTime() + (completed ? UPLOAD_COMPLETE_TTL_MS : UPLOAD_INCOMPLETE_TTL_MS)).toISOString(),
  }
  if (completed) {
    next.completedAt = now.toISOString()
  }
  await writeSidecar(next)
}

export async function appendStagedUpload(
  record: StagedUploadRecord,
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
): Promise<number> {
  assertUploadId(record.id)
  const declaredLength = record.payload.file.byteLength
  const handle = await open(stagedUploadPath(record.id), 'r+')
  let size = record.size
  let failure: unknown = null
  try {
    const outcome = await pumpAppend(body, handle, record.size, declaredLength, signal)
    size = outcome.size
    if (outcome.failure !== null) {
      failure = appendFailureOf(outcome.failure)
    }
  } catch (error) {
    failure ??= error
  } finally {
    try {
      if (size > record.size) {
        await advanceSidecar(record.id, size >= declaredLength)
      }
    } catch (advanceError) {
      failure ??= advanceError
    }
    try {
      await handle.close()
    } catch (closeError) {
      failure ??= closeError
    }
  }
  if (failure !== null) {
    throw failure
  }
  return size
}

async function removeIfStale(target: string, now: Date): Promise<number> {
  const info = await stat(target).catch(() => null)
  if (info === null || !info.isFile() || now.getTime() - info.mtimeMs <= UPLOAD_IDLE_EVICTION_MS) {
    return 0
  }
  await rm(target, { force: true })
  log.debug('Staged upload debris swept', { file: path.basename(target) })
  return 1
}

async function dataFileExists(id: string): Promise<boolean> {
  const info = await stat(stagedUploadPath(id)).catch(() => null)
  return info?.isFile() ?? false
}

async function sweepRecord(id: string, now: Date): Promise<number> {
  try {
    return await withStagedUpload(
      id,
      async (record) => {
        if (record === null || !(await dataFileExists(id))) {
          return removeIfStale(sidecarPath(id), now)
        }
        if (Date.parse(record.expiresAt) > now.getTime()) {
          return 0
        }
        await removeStagedUpload(record)
        log.debug('Expired staged upload swept', { id, scope: record.scope })
        return 1
      },
      { waitMs: 0 },
    )
  } catch (error) {
    if (error instanceof StagedUploadBusyError) {
      return 0
    }
    throw error
  }
}

async function sweepOrphanData(id: string, now: Date): Promise<number> {
  try {
    return await withStagedUpload(
      id,
      async (record) => {
        if (record !== null) {
          return 0
        }
        return removeIfStale(stagedUploadPath(id), now)
      },
      { waitMs: 0 },
    )
  } catch (error) {
    if (error instanceof StagedUploadBusyError) {
      return 0
    }
    throw error
  }
}

export async function sweepStagedUploads(now: Date = new Date()): Promise<number> {
  const dir = uploadsDir()
  const entries = await readdir(dir).catch(() => [] as string[])
  let removed = 0
  for (const entry of entries) {
    if (entry.endsWith(SIDECAR_SUFFIX) && UPLOAD_ID_PATTERN.test(entry.slice(0, -SIDECAR_SUFFIX.length))) {
      removed += await sweepRecord(entry.slice(0, -SIDECAR_SUFFIX.length), now)
      continue
    }
    if (UPLOAD_ID_PATTERN.test(entry)) {
      removed += await sweepOrphanData(entry, now)
      continue
    }
    removed += await removeIfStale(path.join(dir, entry), now)
  }
  return removed
}
