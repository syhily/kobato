import { FONT_MAX_BYTES } from '@kobato/api/contracts/admin/fonts'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { uploadFont } from '@kobato/server/domains/fonts/services/upload'
import { fontCssKey } from '@kobato/server/domains/fonts/storage'
import { fontSplitAlgorithmVersion } from '@kobato/server/domains/fonts/vendor/napi-split'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { __resetStorageBackendsForTests, __setStorageBackendForTests } from '@kobato/server/infra/storage/registry'
import { readStagedUpload } from '@kobato/server/infra/uploads/staged-uploads'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { writeFileBytes } from '@kobato/server/tests/utils/byte-file'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '@kobato/server/tests/utils/integration-db'
import {
  ensureGcExposed,
  memoryLine,
  mib,
  peakMemoryWhile,
  settledBaseline,
  writeLine,
} from '@kobato/server/tests/utils/memory-probe'
import { makeMemoryBackend } from '@kobato/server/tests/utils/memory-storage'
import { simulateUpload } from '@kobato/server/tests/utils/simulate-upload'
import { armStagedUploadsForTests, disarmStagedUploadsForTests, MIB } from '@kobato/server/tests/utils/staged-uploads'
import {
  seedAdminSession,
  startTusListener,
  type TusListener,
  type UploadTicket,
} from '@kobato/server/tests/utils/tus-harness'
import { mkdtemp, open, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const collect = ensureGcExposed()

const BUDGET_BYTES = 64 * MIB
const SLACK_BYTES = Math.max(16 * MIB, Math.floor(FONT_MAX_BYTES / 8))
const SENSITIVITY_SLACK_BYTES = 16 * MIB
const FONT_FAMILY = 'Barlow'
const FONT_TAG = 'PAD0'
const BLOCK_BYTES = 4 * MIB

const db = getTestDb()
const mem = makeMemoryBackend()

let listener: TusListener
let baseUrl: string
let uploadsRoot: string
let auth: { cookie: string; csrf: string; userId: string }
let fixturesDir: string
let warmFontLength = 0

beforeAll(async () => {
  listener = await startTusListener()
  baseUrl = listener.baseUrl
  fixturesDir = await mkdtemp(join(tmpdir(), 'kobato-memory-font-package-'))
  const original = await readFile('packages/server/tests/fixtures/fonts/Barlow-Regular.ttf')
  warmFontLength = original.length
  await writePaddedFontFile(join(fixturesDir, 'font.ttf'), original, FONT_MAX_BYTES)
  await writeFileBytes(join(fixturesDir, 'warm.ttf'), original)
  writeLine(`memory spec kind=font max=${mib(FONT_MAX_BYTES)} budget=${mib(BUDGET_BYTES)} pid=${process.pid}`)
})

afterAll(async () => {
  await listener.close()
  await rm(fixturesDir, { recursive: true, force: true })
})

beforeEach(async () => {
  __setStorageBackendForTests('s3', mem.backend)
  await clearAllTables(db)
  initAllBatchers(getTestDatabaseHandle())
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  uploadsRoot = await armStagedUploadsForTests({ fakeTimers: false })
  auth = await seedAdminSession(db, 'font-package-memory-csrf')
})

afterEach(async () => {
  await resetAllBatchers()
  await disarmStagedUploadsForTests(uploadsRoot)
  __resetStorageBackendsForTests()
  mem.reset()
})

function wordChecksum(data: Uint8Array, start: number, end: number): number {
  let sum = 0
  for (let offset = start; offset < end; offset += 4) {
    const b0 = data[offset] ?? 0
    const b1 = offset + 1 < end ? (data[offset + 1] ?? 0) : 0
    const b2 = offset + 2 < end ? (data[offset + 2] ?? 0) : 0
    const b3 = offset + 3 < end ? (data[offset + 3] ?? 0) : 0
    sum = (sum + (((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0)) >>> 0
  }
  return sum
}

async function writePaddedFontFile(target: string, original: Buffer, size: number): Promise<void> {
  const numTables = original.readUInt16BE(4)
  const entries: { tag: string; checksum: number; offset: number; length: number }[] = []
  for (let index = 0; index < numTables; index += 1) {
    const at = 12 + index * 16
    entries.push({
      tag: original.toString('ascii', at, at + 4),
      checksum: original.readUInt32BE(at + 4),
      offset: original.readUInt32BE(at + 8),
      length: original.readUInt32BE(at + 12),
    })
  }
  const bodyStart = 12 + numTables * 16
  const originalBody = original.subarray(bodyStart)
  const newDirSize = 12 + (numTables + 1) * 16
  const paddedPadStart = (newDirSize + originalBody.length + 3) & ~3
  const padLength = size - paddedPadStart
  if (padLength < 4 || padLength % 4 !== 0) {
    throw new Error(`font padding is not expressible: padStart=${paddedPadStart} padLength=${padLength}`)
  }
  const block = Buffer.alloc(Math.min(BLOCK_BYTES, padLength))
  for (let index = 0; index < block.length; index += 1) {
    block[index] = index % 251
  }
  const fullBlocks = Math.floor(padLength / block.length)
  const remainderLength = padLength - fullBlocks * block.length
  let padChecksum = (wordChecksum(block, 0, block.length) * fullBlocks) >>> 0
  if (remainderLength > 0) {
    const remainder = Buffer.alloc(remainderLength)
    for (let index = 0; index < remainder.length; index += 1) {
      remainder[index] = index % 251
    }
    padChecksum = (padChecksum + wordChecksum(remainder, 0, remainder.length)) >>> 0
  }
  const headEntry = entries.find((e) => e.tag === 'head')!
  const sorted = [...entries, { tag: FONT_TAG, checksum: padChecksum, offset: paddedPadStart, length: padLength }].sort(
    (a, b) => Buffer.compare(Buffer.from(a.tag, 'ascii'), Buffer.from(b.tag, 'ascii')),
  )
  const shift = newDirSize - bodyStart
  const directory = Buffer.alloc(newDirSize)
  directory.writeUInt32BE(original.readUInt32BE(0), 0)
  directory.writeUInt16BE(numTables + 1, 4)
  const entrySelector = Math.floor(Math.log2(numTables + 1))
  directory.writeUInt16BE(16 << entrySelector, 6)
  directory.writeUInt16BE(entrySelector, 8)
  directory.writeUInt16BE((numTables + 1) * 16 - (16 << entrySelector), 10)
  sorted.forEach((entry, index) => {
    const at = 12 + index * 16
    directory.write(entry.tag, at, 'ascii')
    directory.writeUInt32BE(entry.checksum, at + 4)
    directory.writeUInt32BE(entry.tag === FONT_TAG ? entry.offset : entry.offset + shift, at + 8)
    directory.writeUInt32BE(entry.length, at + 12)
  })
  const adjustmentFieldAt = headEntry.offset + shift + 8
  const fileChecksum =
    (wordChecksum(directory, 0, directory.length) +
      wordChecksum(originalBody, 0, adjustmentFieldAt - newDirSize) +
      wordChecksum(originalBody, adjustmentFieldAt + 4 - newDirSize, originalBody.length) +
      padChecksum) >>>
    0
  const handle = await open(target, 'w')
  try {
    await handle.write(directory, 0, directory.length, 0)
    await handle.write(originalBody, 0, originalBody.length, newDirSize)
    const alignBytes = paddedPadStart - newDirSize - originalBody.length
    if (alignBytes > 0) {
      await handle.write(Buffer.alloc(alignBytes), 0, alignBytes, newDirSize + originalBody.length)
    }
    let written = 0
    while (written < padLength) {
      const chunk = Math.min(block.length, padLength - written)
      if (chunk < block.length) {
        for (let index = 0; index < chunk; index += 1) {
          block[index] = index % 251
        }
      }
      await handle.write(block, 0, chunk, paddedPadStart + written)
      written += chunk
    }
    const adjustment = (0xb1b0afba - fileChecksum + 4294967296) % 4294967296
    const field = Buffer.alloc(4)
    field.writeUInt32BE(adjustment)
    await handle.write(field, 0, field.length, adjustmentFieldAt)
  } finally {
    await handle.close()
  }
}

async function createFontTicket(fileName: string, byteLength: number): Promise<UploadTicket> {
  const res = await fetch(`${baseUrl}/rpc/admin/uploads/create`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({
      json: { kind: 'font', familyName: FONT_FAMILY, file: { fileName, contentType: 'font/ttf', byteLength } },
    }),
  })
  expect(res.status).toBe(200)
  return unsafeCast<{ json: UploadTicket }>(await res.json()).json
}

async function completeFontPackage(uploadId: string): Promise<Response> {
  return fetch(`${baseUrl}/rpc/admin/fonts/upload`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({ json: { uploadId } }),
  })
}

describe('font package upload memory', () => {
  it('keeps a maximum-size font package transfer and completion at the domain-processing baseline', async () => {
    const warmupTicket = await createFontTicket('warm.ttf', warmFontLength)
    await simulateUpload(baseUrl, auth, warmupTicket, join(fixturesDir, 'warm.ttf'), warmFontLength)
    const warmed = await completeFontPackage(warmupTicket.id)
    expect(warmed.status).toBe(200)

    const file = join(fixturesDir, 'font.ttf')
    const sensitivityBaseline = await settledBaseline()
    let retainedFont: Buffer | undefined
    const sensitivity = await peakMemoryWhile(async () => {
      const buffer = await readFile(file)
      retainedFont = buffer
      expect(buffer.length).toBe(FONT_MAX_BYTES)
    })
    const extraLiveSensitivity = sensitivity.peakLive - sensitivityBaseline.liveBytes
    const extraRssSensitivity = sensitivity.peakRss - sensitivityBaseline.rssBytes
    writeLine(
      memoryLine({
        kind: 'font',
        phase: 'sensitivity',
        fileBytes: FONT_MAX_BYTES,
        baseline: sensitivityBaseline,
        peakLive: sensitivity.peakLive,
        peakRss: sensitivity.peakRss,
        wallMs: sensitivity.wallMs,
      }),
    )
    expect(extraLiveSensitivity).toBeGreaterThanOrEqual(FONT_MAX_BYTES - SENSITIVITY_SLACK_BYTES)
    expect(extraRssSensitivity).toBeGreaterThanOrEqual(FONT_MAX_BYTES - SENSITIVITY_SLACK_BYTES)
    expect(retainedFont?.length).toBe(FONT_MAX_BYTES)
    retainedFont = undefined
    collect()

    const domainBaseline = await settledBaseline()
    const domain = await peakMemoryWhile(async () => {
      const buffer = await readFile(file)
      buffer[buffer.length - 1] ^= 0xff
      await uploadFont(db, { buffer, sourceName: 'font.ttf', familyName: FONT_FAMILY })
    })
    const extraLiveDomain = domain.peakLive - domainBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'font',
        phase: 'domain',
        fileBytes: FONT_MAX_BYTES,
        baseline: domainBaseline,
        peakLive: domain.peakLive,
        peakRss: domain.peakRss,
        wallMs: domain.wallMs,
      }),
    )

    const transferBaseline = await settledBaseline()
    const ticket = await createFontTicket('font.ttf', FONT_MAX_BYTES)
    const transfer = await peakMemoryWhile(() => simulateUpload(baseUrl, auth, ticket, file, FONT_MAX_BYTES))
    const extraLiveTransfer = transfer.peakLive - transferBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'font',
        phase: 'transfer',
        fileBytes: FONT_MAX_BYTES,
        baseline: transferBaseline,
        peakLive: transfer.peakLive,
        peakRss: transfer.peakRss,
        wallMs: transfer.wallMs,
      }),
    )
    expect(extraLiveTransfer).toBeLessThan(BUDGET_BYTES)

    const completionBaseline = await settledBaseline()
    const completion = await peakMemoryWhile(async () => {
      const completed = await completeFontPackage(ticket.id)
      expect(completed.status).toBe(200)
      return unsafeCast<{ json: { font: { hash: string; chunkCount: number; totalBytes: number } } }>(
        await completed.json(),
      ).json
    })
    const extraLiveCompletion = completion.peakLive - completionBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'font',
        phase: 'completion',
        fileBytes: FONT_MAX_BYTES,
        baseline: completionBaseline,
        peakLive: completion.peakLive,
        peakRss: completion.peakRss,
        wallMs: completion.wallMs,
      }),
    )
    expect(extraLiveCompletion).toBeLessThanOrEqual(extraLiveDomain + SLACK_BYTES)

    const { font } = completion.result
    const packageKeys = [...mem.store.keys()].filter((key) => key.startsWith(`fonts/${font.hash}/`))
    expect(packageKeys).toHaveLength(font.chunkCount + 1)
    expect(packageKeys).toContain(fontCssKey(font.hash, fontSplitAlgorithmVersion()))
    expect(await readStagedUpload(ticket.id)).toBeNull()
  })
})
