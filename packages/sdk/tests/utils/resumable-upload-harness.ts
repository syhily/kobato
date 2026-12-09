import type { FakeHttpRequest, FakeHttpStack } from '@kobato/sdk/tests/utils/tus-fakes'

import { primeTusFakes, restoreTusDefaults } from '@kobato/sdk/tests/utils/tus-fakes'
import { afterEach, beforeEach, vi } from 'vitest'

export const HOUR_MS = 3_600_000

export function makeFile(name = 'photo.jpg', size = 10, type = 'image/jpeg', lastModified = 1_700_000_000_000): File {
  return new File([new Uint8Array(size)], name, { type, lastModified })
}

export function headHeaders(
  offset: number,
  length: number,
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    'Upload-Offset': String(offset),
    'Upload-Length': String(length),
    'Upload-Expires': new Date(Date.now() + HOUR_MS).toISOString(),
    ...extra,
  }
}

export function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => canonicalize(entry))
  }
  if (typeof value === 'object' && value !== null) {
    const canonical: Record<string, unknown> = {}
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    for (const [key, entry] of entries) {
      canonical[key] = canonicalize(entry)
    }
    return canonical
  }
  return value
}

export async function flush(rounds = 6): Promise<void> {
  for (let round = 0; round < rounds; round += 1) {
    await vi.advanceTimersByTimeAsync(0)
  }
}

export interface OpenPatchHarness {
  controller: { start(file: File): Promise<unknown> }
  stack: FakeHttpStack
}

export interface OpenPatchResult {
  promise: Promise<unknown>
  head: FakeHttpRequest | undefined
  patch: FakeHttpRequest | undefined
}

export async function openPatch(
  harness: OpenPatchHarness,
  file: File,
  offset = 0,
  extraHeaders: Record<string, string> = {},
): Promise<OpenPatchResult> {
  const promise = harness.controller.start(file)
  promise.catch(() => undefined)
  await flush()
  const head = harness.stack.last
  head?.respond({ status: 200, headers: headHeaders(offset, file.size, extraHeaders) })
  await flush()
  return { promise, head, patch: harness.stack.last }
}

export interface ResumableUploadTestOptions {
  origin?: string
  clearLocalStorage?: boolean
  restoreMocks?: boolean
}

export function setupResumableUploadTest(options: ResumableUploadTestOptions = {}): void {
  beforeEach(async () => {
    vi.useFakeTimers()
    if (options.clearLocalStorage === true) {
      localStorage.clear()
    }
    if (options.origin !== undefined) {
      vi.stubGlobal('location', { origin: options.origin })
    }
    await primeTusFakes()
  })
  afterEach(async () => {
    await restoreTusDefaults()
    if (options.clearLocalStorage === true) {
      localStorage.clear()
    }
    if (options.restoreMocks === true) {
      vi.restoreAllMocks()
    }
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
}
