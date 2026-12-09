import { CANVAS_FONT_MAX_BYTES } from '@kobato/api/contracts/admin/fonts'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { FONT_DIR } from '@kobato/server/infra/data-paths'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { readStagedUpload } from '@kobato/server/infra/uploads/staged-uploads'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '@kobato/server/tests/utils/integration-db'
import {
  ensureGcExposed,
  memoryLine,
  mib,
  peakMemoryWhile,
  settledBaseline,
  writeLine,
} from '@kobato/server/tests/utils/memory-probe'
import { simulateUpload } from '@kobato/server/tests/utils/simulate-upload'
import { armStagedUploadsForTests, disarmStagedUploadsForTests, MIB } from '@kobato/server/tests/utils/staged-uploads'
import {
  seedAdminSession,
  startTusListener,
  type TusListener,
  type UploadTicket,
} from '@kobato/server/tests/utils/tus-harness'
import { mkdtemp, open, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const collect = ensureGcExposed()

const BUDGET_BYTES = 64 * MIB
const SENSITIVITY_SLACK_BYTES = 16 * MIB
const WARMUP_BYTES = MIB
const OG_FONT_PATH = join(FONT_DIR, 'og.ttf')
const BLOCK_BYTES = 4 * MIB

const db = getTestDb()

let listener: TusListener
let baseUrl: string
let uploadsRoot: string
let auth: { cookie: string; csrf: string }
let fixturesDir: string

beforeAll(async () => {
  listener = await startTusListener()
  baseUrl = listener.baseUrl
  fixturesDir = await mkdtemp(join(tmpdir(), 'kobato-memory-canvas-font-'))
  await writePatternFile(join(fixturesDir, 'font.ttf'), CANVAS_FONT_MAX_BYTES)
  await writePatternFile(join(fixturesDir, 'warm.ttf'), WARMUP_BYTES)
  writeLine(`memory spec kind=canvasFont max=${(CANVAS_FONT_MAX_BYTES / MIB).toFixed(1)}MiB pid=${process.pid}`)
})

afterAll(async () => {
  await listener.close()
  await rm(fixturesDir, { recursive: true, force: true })
  await rm(OG_FONT_PATH, { force: true })
})

beforeEach(async () => {
  await clearAllTables(db)
  initAllBatchers(getTestDatabaseHandle())
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  uploadsRoot = await armStagedUploadsForTests({ fakeTimers: false })
  await rm(OG_FONT_PATH, { force: true })
  auth = await seedAdminSession(db, 'canvas-font-memory-csrf')
})

afterEach(async () => {
  await resetAllBatchers()
  await disarmStagedUploadsForTests(uploadsRoot)
})

async function writePatternFile(target: string, size: number): Promise<void> {
  const block = Buffer.alloc(Math.min(BLOCK_BYTES, size))
  for (let index = 0; index < block.length; index += 1) {
    block[index] = index % 251
  }
  const handle = await open(target, 'w')
  try {
    let written = 0
    while (written < size) {
      const chunk = Math.min(block.length, size - written)
      await handle.write(block, 0, chunk, written)
      written += chunk
    }
  } finally {
    await handle.close()
  }
}

async function createCanvasFontTicket(fileName: string, byteLength: number): Promise<UploadTicket> {
  const res = await fetch(`${baseUrl}/rpc/admin/uploads/create`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({
      json: { kind: 'canvasFont', slot: 'og', file: { fileName, contentType: 'font/ttf', byteLength } },
    }),
  })
  expect(res.status).toBe(200)
  return unsafeCast<{ json: UploadTicket }>(await res.json()).json
}

async function completeCanvasFont(uploadId: string): Promise<Response> {
  return fetch(`${baseUrl}/rpc/admin/fonts/uploadCanvas`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({ json: { uploadId } }),
  })
}

describe('canvas font upload memory', () => {
  it('keeps a maximum-size canvas font transfer and completion under the memory budget', async () => {
    const warmupTicket = await createCanvasFontTicket('warm.ttf', WARMUP_BYTES)
    await simulateUpload(baseUrl, auth, warmupTicket, join(fixturesDir, 'warm.ttf'), WARMUP_BYTES)
    const warmed = await completeCanvasFont(warmupTicket.id)
    expect(warmed.status).toBe(200)

    const ticket = await createCanvasFontTicket('font.ttf', CANVAS_FONT_MAX_BYTES)
    const file = join(fixturesDir, 'font.ttf')

    const sensitivityBaseline = await settledBaseline()
    let retainedFont: Buffer | undefined
    const sensitivity = await peakMemoryWhile(async () => {
      const buffer = await readFile(file)
      retainedFont = buffer
      expect(buffer.length).toBe(CANVAS_FONT_MAX_BYTES)
    })
    const extraLiveSensitivity = sensitivity.peakLive - sensitivityBaseline.liveBytes
    const extraRssSensitivity = sensitivity.peakRss - sensitivityBaseline.rssBytes
    writeLine(
      memoryLine({
        kind: 'canvasFont',
        phase: 'sensitivity',
        fileBytes: CANVAS_FONT_MAX_BYTES,
        baseline: sensitivityBaseline,
        peakLive: sensitivity.peakLive,
        peakRss: sensitivity.peakRss,
        wallMs: sensitivity.wallMs,
      }),
    )
    expect(extraLiveSensitivity).toBeGreaterThanOrEqual(CANVAS_FONT_MAX_BYTES - SENSITIVITY_SLACK_BYTES)
    expect(extraRssSensitivity).toBeGreaterThanOrEqual(CANVAS_FONT_MAX_BYTES - SENSITIVITY_SLACK_BYTES)
    expect(retainedFont?.length).toBe(CANVAS_FONT_MAX_BYTES)
    retainedFont = undefined
    collect()

    const transferBaseline = await settledBaseline()
    const transfer = await peakMemoryWhile(() => simulateUpload(baseUrl, auth, ticket, file, CANVAS_FONT_MAX_BYTES))
    const extraLiveTransfer = transfer.peakLive - transferBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'canvasFont',
        phase: 'transfer',
        fileBytes: CANVAS_FONT_MAX_BYTES,
        baseline: transferBaseline,
        peakLive: transfer.peakLive,
        peakRss: transfer.peakRss,
        wallMs: transfer.wallMs,
      }),
    )
    const transferEnd = transfer.endUsage
    writeLine(
      `kind=canvasFont phase=transferEnd file=${mib(CANVAS_FONT_MAX_BYTES)} rssEnd=${mib(transferEnd.rss)} heapUsed=${mib(transferEnd.heapUsed)} arrayBuffers=${mib(transferEnd.arrayBuffers)} external=${mib(transferEnd.external)} retained=${mib(transferEnd.rss - transferBaseline.rssBytes)} pid=${process.pid}`,
    )
    expect(extraLiveTransfer).toBeLessThan(BUDGET_BYTES)

    const completionBaseline = await settledBaseline()
    const completion = await peakMemoryWhile(async () => {
      const completed = await completeCanvasFont(ticket.id)
      expect(completed.status).toBe(200)
      await expect(completed.json()).resolves.toEqual({ json: { slot: 'og', size: CANVAS_FONT_MAX_BYTES } })
    })
    const extraLiveCompletion = completion.peakLive - completionBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'canvasFont',
        phase: 'completion',
        fileBytes: CANVAS_FONT_MAX_BYTES,
        baseline: completionBaseline,
        peakLive: completion.peakLive,
        peakRss: completion.peakRss,
        wallMs: completion.wallMs,
      }),
    )
    expect(extraLiveCompletion).toBeLessThan(BUDGET_BYTES)

    const stagedFont = await stat(OG_FONT_PATH)
    expect(stagedFont.size).toBe(CANVAS_FONT_MAX_BYTES)
    expect(await readStagedUpload(ticket.id)).toBeNull()
  })
})
