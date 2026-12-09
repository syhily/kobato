import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { uploadBrandingAsset } from '@kobato/server/domains/assets/management'
import { SLOT_MAX_BYTES } from '@kobato/server/domains/assets/services/storage'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { __resetStorageBackendsForTests, __setStorageBackendForTests } from '@kobato/server/infra/storage/registry'
import { readStagedUpload } from '@kobato/server/infra/uploads/staged-uploads'
import { seedAssetsRow } from '@kobato/server/tests/utils/assets-settings'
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

const OPEN_GRAPH_MAX_BYTES = SLOT_MAX_BYTES.openGraph
const WARMUP_BYTES = 8 * 1024
const BUDGET_BYTES = 64 * MIB
const SLACK_BYTES = Math.max(16 * MIB, Math.floor(OPEN_GRAPH_MAX_BYTES / 8))
const SENSITIVITY_SLACK_BYTES = 256 * 1024
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const BLOCK_BYTES = 4 * MIB

const db = getTestDb()
const mem = makeMemoryBackend()

let listener: TusListener
let baseUrl: string
let uploadsRoot: string
let auth: { cookie: string; csrf: string }
let fixturesDir: string

beforeAll(async () => {
  listener = await startTusListener()
  baseUrl = listener.baseUrl
  fixturesDir = await mkdtemp(join(tmpdir(), 'kobato-memory-branding-'))
  await writePngPatternFile(join(fixturesDir, 'open-graph.png'), OPEN_GRAPH_MAX_BYTES)
  await writePngPatternFile(join(fixturesDir, 'warm.png'), WARMUP_BYTES)
  writeLine(
    `memory spec kind=branding max=${mib(OPEN_GRAPH_MAX_BYTES)} slot=openGraph budget=${mib(BUDGET_BYTES)} pid=${process.pid}`,
  )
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
  seedAssetsRow(db, { maxBytes: 8 * MIB, jpegQuality: 82 })
  uploadsRoot = await armStagedUploadsForTests({ fakeTimers: false })
  auth = await seedAdminSession(db, 'branding-memory-csrf')
})

afterEach(async () => {
  await resetAllBatchers()
  await disarmStagedUploadsForTests(uploadsRoot)
  __resetStorageBackendsForTests()
  mem.reset()
})

async function writePngPatternFile(target: string, size: number): Promise<void> {
  const block = Buffer.alloc(Math.min(BLOCK_BYTES, size - PNG_SIGNATURE.length))
  for (let index = 0; index < block.length; index += 1) {
    block[index] = index % 251
  }
  const handle = await open(target, 'w')
  try {
    await handle.write(PNG_SIGNATURE, 0, PNG_SIGNATURE.length, 0)
    let written = PNG_SIGNATURE.length
    while (written < size) {
      const chunk = Math.min(block.length, size - written)
      await handle.write(block, 0, chunk, written)
      written += chunk
    }
  } finally {
    await handle.close()
  }
}

async function createBrandingTicket(fileName: string, byteLength: number): Promise<UploadTicket> {
  const res = await fetch(`${baseUrl}/rpc/admin/uploads/create`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({
      json: { kind: 'branding', slot: 'openGraph', file: { fileName, contentType: 'image/png', byteLength } },
    }),
  })
  expect(res.status).toBe(200)
  return unsafeCast<{ json: UploadTicket }>(await res.json()).json
}

async function completeBranding(uploadId: string): Promise<Response> {
  return fetch(`${baseUrl}/rpc/admin/branding/upload`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({ json: { uploadId } }),
  })
}

describe('branding upload memory', () => {
  it('keeps a maximum-size branding completion at the domain-processing baseline', async () => {
    const warmupTicket = await createBrandingTicket('warm.png', WARMUP_BYTES)
    await simulateUpload(baseUrl, auth, warmupTicket, join(fixturesDir, 'warm.png'), WARMUP_BYTES)
    const warmed = await completeBranding(warmupTicket.id)
    expect(warmed.status).toBe(200)

    const file = join(fixturesDir, 'open-graph.png')
    const sensitivityBaseline = await settledBaseline()
    let retainedGraph: Buffer | undefined
    const sensitivity = await peakMemoryWhile(async () => {
      const buffer = await readFile(file)
      retainedGraph = buffer
      expect(buffer.length).toBe(OPEN_GRAPH_MAX_BYTES)
    })
    const extraLiveSensitivity = sensitivity.peakLive - sensitivityBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'branding',
        phase: 'sensitivity',
        fileBytes: OPEN_GRAPH_MAX_BYTES,
        baseline: sensitivityBaseline,
        peakLive: sensitivity.peakLive,
        peakRss: sensitivity.peakRss,
        wallMs: sensitivity.wallMs,
      }),
    )
    expect(extraLiveSensitivity).toBeGreaterThanOrEqual(OPEN_GRAPH_MAX_BYTES - SENSITIVITY_SLACK_BYTES)
    expect(retainedGraph?.length).toBe(OPEN_GRAPH_MAX_BYTES)
    retainedGraph = undefined
    collect()

    const domainBaseline = await settledBaseline()
    const domain = await peakMemoryWhile(async () => {
      const buffer = await readFile(file)
      await uploadBrandingAsset(db, 'openGraph', buffer)
    })
    const extraLiveDomain = domain.peakLive - domainBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'branding',
        phase: 'domain',
        fileBytes: OPEN_GRAPH_MAX_BYTES,
        baseline: domainBaseline,
        peakLive: domain.peakLive,
        peakRss: domain.peakRss,
        wallMs: domain.wallMs,
      }),
    )

    const transferBaseline = await settledBaseline()
    const retained = transferBaseline.rssBytes - domainBaseline.rssBytes
    writeLine(
      `kind=branding phase=retained file=${mib(OPEN_GRAPH_MAX_BYTES)} before=${mib(domainBaseline.rssBytes)} after=${mib(transferBaseline.rssBytes)} retained=${mib(retained)} pid=${process.pid}`,
    )

    const ticket = await createBrandingTicket('open-graph.png', OPEN_GRAPH_MAX_BYTES)
    const transfer = await peakMemoryWhile(() => simulateUpload(baseUrl, auth, ticket, file, OPEN_GRAPH_MAX_BYTES))
    const extraLiveTransfer = transfer.peakLive - transferBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'branding',
        phase: 'transfer',
        fileBytes: OPEN_GRAPH_MAX_BYTES,
        baseline: transferBaseline,
        peakLive: transfer.peakLive,
        peakRss: transfer.peakRss,
        wallMs: transfer.wallMs,
      }),
    )
    expect(extraLiveTransfer).toBeLessThan(BUDGET_BYTES)

    const completionBaseline = await settledBaseline()
    const completion = await peakMemoryWhile(async () => {
      const completed = await completeBranding(ticket.id)
      expect(completed.status).toBe(200)
      await expect(completed.json()).resolves.toMatchObject({ json: { slot: 'openGraph' } })
    })
    const extraLiveCompletion = completion.peakLive - completionBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'branding',
        phase: 'completion',
        fileBytes: OPEN_GRAPH_MAX_BYTES,
        baseline: completionBaseline,
        peakLive: completion.peakLive,
        peakRss: completion.peakRss,
        wallMs: completion.wallMs,
      }),
    )
    expect(extraLiveCompletion).toBeLessThanOrEqual(extraLiveDomain + SLACK_BYTES)

    expect(mem.store.size).toBe(1)
    const stored = [...mem.store.values()][0]!
    expect(stored.body.length).toBe(OPEN_GRAPH_MAX_BYTES)
    expect(await readStagedUpload(ticket.id)).toBeNull()
  })
})
