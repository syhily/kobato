import { idFromString } from '@kobato/api/floor/utils/id'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { uploadImage } from '@kobato/server/domains/images/services/upload'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { __resetStorageBackendsForTests, __setStorageBackendForTests } from '@kobato/server/infra/storage/registry'
import { readStagedUpload } from '@kobato/server/infra/uploads/staged-uploads'
import { seedAssetsRow } from '@kobato/server/tests/utils/assets-settings'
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
import { crc32 } from 'node:zlib'
import sharp from 'sharp'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const collect = ensureGcExposed()

const IMAGE_MAX_BYTES = 50 * MIB
const BUDGET_BYTES = 64 * MIB
const SLACK_BYTES = Math.max(16 * MIB, Math.floor(IMAGE_MAX_BYTES / 8))
const SENSITIVITY_SLACK_BYTES = 16 * MIB
const JPEG_QUALITY = 82
const BLOCK_BYTES = 4 * MIB

const db = getTestDb()
const mem = makeMemoryBackend()

let listener: TusListener
let baseUrl: string
let uploadsRoot: string
let auth: { cookie: string; csrf: string; userId: string }
let fixturesDir: string
let warmPngLength = 0

beforeAll(async () => {
  listener = await startTusListener()
  baseUrl = listener.baseUrl
  fixturesDir = await mkdtemp(join(tmpdir(), 'kobato-memory-image-'))
  const base = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 9, g: 8, b: 7 } } })
    .png()
    .toBuffer()
  warmPngLength = base.length
  await writePaddedPngFile(join(fixturesDir, 'image.png'), base, IMAGE_MAX_BYTES)
  await writeFileBytes(join(fixturesDir, 'warm.png'), base)
  writeLine(`memory spec kind=image max=${mib(IMAGE_MAX_BYTES)} budget=${mib(BUDGET_BYTES)} pid=${process.pid}`)
})

afterAll(async () => {
  await listener.close()
  await rm(fixturesDir, { recursive: true, force: true })
})

beforeEach(async () => {
  __setStorageBackendForTests('s3', mem.backend)
  await clearAllTables(db)
  initAllBatchers(getTestDatabaseHandle())
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    assets: { ...TEST_BLOG_SETTINGS_BUNDLE.assets!, upload: { maxBytes: IMAGE_MAX_BYTES, jpegQuality: JPEG_QUALITY } },
  })
  seedAssetsRow(db, { maxBytes: IMAGE_MAX_BYTES, jpegQuality: JPEG_QUALITY })
  uploadsRoot = await armStagedUploadsForTests({ fakeTimers: false })
  auth = await seedAdminSession(db, 'image-memory-csrf')
})

afterEach(async () => {
  await resetAllBatchers()
  await disarmStagedUploadsForTests(uploadsRoot)
  __resetStorageBackendsForTests()
  mem.reset()
})

async function writePaddedPngFile(target: string, base: Buffer, size: number): Promise<void> {
  const padLength = size - base.length - 12
  const chunkType = Buffer.from('kpAD', 'ascii')
  const handle = await open(target, 'w')
  try {
    await handle.write(base, 0, base.length, 0)
    const head = Buffer.alloc(8)
    head.writeUInt32BE(padLength, 0)
    head.write('kpAD', 4, 'ascii')
    await handle.write(head, 0, head.length, base.length)
    const block = Buffer.alloc(Math.min(BLOCK_BYTES, padLength))
    let written = 0
    let running = crc32(chunkType)
    while (written < padLength) {
      const chunk = Math.min(block.length, padLength - written)
      for (let index = 0; index < chunk; index += 1) {
        block[index] = index % 251
      }
      running = crc32(block.subarray(0, chunk), running)
      await handle.write(block, 0, chunk, base.length + head.length + written)
      written += chunk
    }
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(running >>> 0)
    await handle.write(crc, 0, crc.length, base.length + head.length + padLength)
  } finally {
    await handle.close()
  }
}

async function createImageTicket(fileName: string, byteLength: number): Promise<UploadTicket> {
  const res = await fetch(`${baseUrl}/rpc/admin/uploads/create`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({
      json: {
        kind: 'image',
        file: { fileName, contentType: 'image/png', byteLength },
        metadata: { kind: 'generic' },
      },
    }),
  })
  expect(res.status).toBe(200)
  return unsafeCast<{ json: UploadTicket }>(await res.json()).json
}

async function completeImage(uploadId: string): Promise<Response> {
  return fetch(`${baseUrl}/rpc/admin/images/upload`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({ json: { uploadId } }),
  })
}

describe('image upload memory', () => {
  it('keeps a maximum-size image transfer and completion at the domain-processing baseline', async () => {
    const warmupTicket = await createImageTicket('warm.png', warmPngLength)
    await simulateUpload(baseUrl, auth, warmupTicket, join(fixturesDir, 'warm.png'), warmPngLength)
    const warmed = await completeImage(warmupTicket.id)
    expect(warmed.status).toBe(200)

    const file = join(fixturesDir, 'image.png')
    const sensitivityBaseline = await settledBaseline()
    let retainedImage: Buffer | undefined
    const sensitivity = await peakMemoryWhile(async () => {
      const buffer = await readFile(file)
      retainedImage = buffer
      expect(buffer.length).toBe(IMAGE_MAX_BYTES)
    })
    const extraLiveSensitivity = sensitivity.peakLive - sensitivityBaseline.liveBytes
    const extraRssSensitivity = sensitivity.peakRss - sensitivityBaseline.rssBytes
    writeLine(
      memoryLine({
        kind: 'image',
        phase: 'sensitivity',
        fileBytes: IMAGE_MAX_BYTES,
        baseline: sensitivityBaseline,
        peakLive: sensitivity.peakLive,
        peakRss: sensitivity.peakRss,
        wallMs: sensitivity.wallMs,
      }),
    )
    expect(extraLiveSensitivity).toBeGreaterThanOrEqual(IMAGE_MAX_BYTES - SENSITIVITY_SLACK_BYTES)
    expect(extraRssSensitivity).toBeGreaterThanOrEqual(IMAGE_MAX_BYTES - SENSITIVITY_SLACK_BYTES)
    expect(retainedImage?.length).toBe(IMAGE_MAX_BYTES)
    retainedImage = undefined
    collect()

    const domainBaseline = await settledBaseline()
    const domain = await peakMemoryWhile(async () => {
      const buffer = await readFile(file)
      await uploadImage(db, {
        kind: { kind: 'generic' },
        buffer,
        note: null,
        uploader: { id: idFromString(auth.userId), name: 'Admin' },
        maxBytes: IMAGE_MAX_BYTES,
        jpegQuality: JPEG_QUALITY,
      })
    })
    const extraLiveDomain = domain.peakLive - domainBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'image',
        phase: 'domain',
        fileBytes: IMAGE_MAX_BYTES,
        baseline: domainBaseline,
        peakLive: domain.peakLive,
        peakRss: domain.peakRss,
        wallMs: domain.wallMs,
      }),
    )

    const transferBaseline = await settledBaseline()
    const ticket = await createImageTicket('image.png', IMAGE_MAX_BYTES)
    const transfer = await peakMemoryWhile(() => simulateUpload(baseUrl, auth, ticket, file, IMAGE_MAX_BYTES))
    const extraLiveTransfer = transfer.peakLive - transferBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'image',
        phase: 'transfer',
        fileBytes: IMAGE_MAX_BYTES,
        baseline: transferBaseline,
        peakLive: transfer.peakLive,
        peakRss: transfer.peakRss,
        wallMs: transfer.wallMs,
      }),
    )
    expect(extraLiveTransfer).toBeLessThan(BUDGET_BYTES)

    const completionBaseline = await settledBaseline()
    const completion = await peakMemoryWhile(async () => {
      const completed = await completeImage(ticket.id)
      expect(completed.status).toBe(200)
      return unsafeCast<{ json: { image: { storagePath: string; byteSize: number } } }>(await completed.json()).json
    })
    const extraLiveCompletion = completion.peakLive - completionBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'image',
        phase: 'completion',
        fileBytes: IMAGE_MAX_BYTES,
        baseline: completionBaseline,
        peakLive: completion.peakLive,
        peakRss: completion.peakRss,
        wallMs: completion.wallMs,
      }),
    )
    expect(extraLiveCompletion).toBeLessThanOrEqual(extraLiveDomain + SLACK_BYTES)

    expect(mem.store.size).toBe(3)
    expect(mem.store.get(completion.result.image.storagePath)?.body.length).toBe(completion.result.image.byteSize)
    expect(await readStagedUpload(ticket.id)).toBeNull()
  })
})
