import type { SetupUploadCreateInput } from '@kobato/api/contracts/account/setup'
import type { AdminUploadCreateInput } from '@kobato/api/contracts/admin/uploads'

import { __setUploadsDirForTests } from '@kobato/server/infra/data-paths'
import {
  type StagedUploadPayload,
  type StagedUploadRecord,
  type UploadScope,
  __resetStagedUploadsForTests,
  createStagedUpload,
  stagedUploadPath,
  withStagedUpload,
} from '@kobato/server/infra/uploads/staged-uploads'
import { access, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { vi } from 'vitest'

export const STAGED_UPLOADS_T0 = new Date('2026-01-01T00:00:00.000Z')
export const HOUR = 60 * 60_000
export const MIB = 1024 * 1024

export function adminUploadPayload(byteLength: number): AdminUploadCreateInput {
  return { kind: 'backup', file: { fileName: 'backup.tar.gz', contentType: 'application/octet-stream', byteLength } }
}

export function setupUploadPayload(byteLength: number): SetupUploadCreateInput {
  return {
    kind: 'setupBackup',
    file: { fileName: 'restore.tar.gz', contentType: 'application/octet-stream', byteLength },
  }
}

export async function armStagedUploadsForTests(options: { fakeTimers?: boolean } = {}): Promise<string> {
  if (options.fakeTimers !== false) {
    vi.useFakeTimers()
    vi.setSystemTime(STAGED_UPLOADS_T0)
  }
  const dir = await mkdtemp(join(tmpdir(), 'kobato-staged-uploads-'))
  __setUploadsDirForTests(dir)
  __resetStagedUploadsForTests()
  return dir
}

export async function disarmStagedUploadsForTests(dir: string): Promise<void> {
  __setUploadsDirForTests(null)
  __resetStagedUploadsForTests()
  vi.useRealTimers()
  await rm(dir, { recursive: true, force: true })
}

export function bytes(size: number): Uint8Array {
  return new Uint8Array(size)
}

export function streamOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  let index = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(chunks[index]!)
        index += 1
        return
      }
      controller.close()
    },
  })
}

export function gatedStream(first: Uint8Array): {
  stream: ReadableStream<Uint8Array>
  reachedSecondPull: Promise<void>
} {
  let pulls = 0
  let release!: () => void
  const reachedSecondPull = new Promise<void>((resolve) => {
    release = resolve
  })
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls += 1
      if (pulls === 1) {
        controller.enqueue(first)
        return
      }
      release()
      return new Promise<never>(() => undefined)
    },
  })
  return { stream, reachedSecondPull }
}

export function failingStream(first: Uint8Array, failure: Error): ReadableStream<Uint8Array> {
  let pulled = false
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (!pulled) {
        pulled = true
        controller.enqueue(first)
        return
      }
      controller.error(failure)
    },
  })
}

export function generatedStream(totalBytes: number, chunkBytes: number): ReadableStream<Uint8Array> {
  let sent = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= totalBytes) {
        controller.close()
        return
      }
      const size = Math.min(chunkBytes, totalBytes - sent)
      const chunk = new Uint8Array(size)
      chunk[0] = sent % 256
      sent += size
      controller.enqueue(chunk)
    },
  })
}

export async function stagedDataSize(id: string): Promise<number> {
  const info = await stat(stagedUploadPath(id))
  return info.size
}

export async function stageUploadForTests(input: {
  scope: UploadScope
  ownerKey: string
  payload: StagedUploadPayload
  bytes: Uint8Array
}): Promise<string> {
  const record = await createStagedUpload(input)
  await writeFile(stagedUploadPath(record.id), input.bytes)
  return record.id
}

export async function stagedFileExists(target: string): Promise<boolean> {
  try {
    await access(target)
    return true
  } catch {
    return false
  }
}

export interface StagedUploadTurnGate {
  release: () => void
  settled: Promise<void>
}

export async function holdStagedUploadTurn(
  id: string,
  afterGate?: (record: StagedUploadRecord) => Promise<unknown>,
): Promise<StagedUploadTurnGate> {
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let resolveStarted!: () => void
  const started = new Promise<void>((resolve) => {
    resolveStarted = resolve
  })
  const settled = withStagedUpload(id, async (record) => {
    resolveStarted()
    await gate
    await afterGate?.(record!)
  }).then(
    () => undefined,
    () => undefined,
  )
  await started
  return { release, settled }
}
