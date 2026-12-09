import { MAXMIND_MAX_BYTES } from '@kobato/api/contracts/admin/geoip'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { resetGeoReader } from '@kobato/server/domains/analytics/geoip/lookup'
import { readGeoipMeta } from '@kobato/server/domains/analytics/geoip/update'
import { uploadGeoipDatabase } from '@kobato/server/domains/analytics/geoip/upload'
import { MAXMIND_DB_PATH, MAXMIND_META_PATH } from '@kobato/server/infra/data-paths'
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
import { minimalMmdbBytes } from '@kobato/server/tests/utils/minimal-mmdb'
import { simulateUpload } from '@kobato/server/tests/utils/simulate-upload'
import { armStagedUploadsForTests, disarmStagedUploadsForTests, MIB } from '@kobato/server/tests/utils/staged-uploads'
import {
  seedAdminSession,
  startTusListener,
  type TusListener,
  type UploadTicket,
} from '@kobato/server/tests/utils/tus-harness'
import { Reader } from '@maxmind/geoip2-node'
import { mkdtemp, open, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const collect = ensureGcExposed()

const BUDGET_BYTES = 64 * MIB
const SLACK_BYTES = Math.max(16 * MIB, Math.floor(MAXMIND_MAX_BYTES / 8))
const SENSITIVITY_SLACK_BYTES = 16 * MIB
const BLOCK_BYTES = 4 * MIB
const METADATA_MARKER_AT = 6 + 16 + 1

const db = getTestDb()

let listener: TusListener
let baseUrl: string
let uploadsRoot: string
let auth: { cookie: string; csrf: string; userId: string }
let fixturesDir: string

beforeAll(async () => {
  listener = await startTusListener()
  baseUrl = listener.baseUrl
  fixturesDir = await mkdtemp(join(tmpdir(), 'kobato-memory-maxmind-'))
  await writePaddedMmdbFile(join(fixturesDir, 'maxmind.mmdb'), MAXMIND_MAX_BYTES)
  await writePaddedMmdbFile(join(fixturesDir, 'baseline.mmdb'), MAXMIND_MAX_BYTES)
  await writePaddedMmdbFile(join(fixturesDir, 'warm.mmdb'), minimalMmdbBytes().length)
  writeLine(`memory spec kind=maxmind max=${mib(MAXMIND_MAX_BYTES)} budget=${mib(BUDGET_BYTES)} pid=${process.pid}`)
})

afterAll(async () => {
  await listener.close()
  await rm(fixturesDir, { recursive: true, force: true })
  resetGeoReader()
})

beforeEach(async () => {
  await clearAllTables(db)
  initAllBatchers(getTestDatabaseHandle())
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  uploadsRoot = await armStagedUploadsForTests({ fakeTimers: false })
  auth = await seedAdminSession(db, 'maxmind-memory-csrf')
})

afterEach(async () => {
  await resetAllBatchers()
  await disarmStagedUploadsForTests(uploadsRoot)
  await rm(MAXMIND_DB_PATH, { force: true })
  await rm(MAXMIND_META_PATH, { force: true })
  resetGeoReader()
})

async function writePaddedMmdbFile(target: string, size: number): Promise<void> {
  const base = minimalMmdbBytes()
  if (size < base.length) {
    throw new Error(`mmdb fixture size ${size} is below the minimal database ${base.length}`)
  }
  const handle = await open(target, 'w')
  try {
    const head = base.subarray(0, METADATA_MARKER_AT)
    const tail = base.subarray(METADATA_MARKER_AT)
    await handle.write(head, 0, head.length, 0)
    const block = Buffer.alloc(Math.min(BLOCK_BYTES, size - head.length - tail.length))
    for (let index = 0; index < block.length; index += 1) {
      block[index] = index % 251
    }
    let written = 0
    const padLength = size - head.length - tail.length
    while (written < padLength) {
      const chunk = Math.min(block.length, padLength - written)
      if (chunk < block.length) {
        for (let index = 0; index < chunk; index += 1) {
          block[index] = index % 251
        }
      }
      await handle.write(block, 0, chunk, head.length + written)
      written += chunk
    }
    await handle.write(tail, 0, tail.length, head.length + padLength)
  } finally {
    await handle.close()
  }
}

async function createMaxmindTicket(fileName: string, byteLength: number): Promise<UploadTicket> {
  const res = await fetch(`${baseUrl}/rpc/admin/uploads/create`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({
      json: {
        kind: 'maxmind',
        file: { fileName, contentType: 'application/octet-stream', byteLength },
      },
    }),
  })
  expect(res.status).toBe(200)
  return unsafeCast<{ json: UploadTicket }>(await res.json()).json
}

async function completeMaxmind(uploadId: string): Promise<Response> {
  return fetch(`${baseUrl}/rpc/admin/geoip/upload`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({ json: { uploadId } }),
  })
}

describe('maxmind upload memory', () => {
  it('keeps a maximum-size maxmind transfer and completion at the domain-processing baseline', async () => {
    const warmupInfo = await stat(join(fixturesDir, 'warm.mmdb'))
    const warmupBytes = warmupInfo.size
    const warmupTicket = await createMaxmindTicket('warm.mmdb', warmupBytes)
    await simulateUpload(baseUrl, auth, warmupTicket, join(fixturesDir, 'warm.mmdb'), warmupBytes)
    const warmed = await completeMaxmind(warmupTicket.id)
    expect(warmed.status).toBe(200)

    const file = join(fixturesDir, 'maxmind.mmdb')
    const sensitivityBaseline = await settledBaseline()
    let retainedMmdb: Buffer | undefined
    const sensitivity = await peakMemoryWhile(async () => {
      const buffer = await readFile(file)
      retainedMmdb = buffer
      expect(buffer.length).toBe(MAXMIND_MAX_BYTES)
    })
    const extraLiveSensitivity = sensitivity.peakLive - sensitivityBaseline.liveBytes
    const extraRssSensitivity = sensitivity.peakRss - sensitivityBaseline.rssBytes
    writeLine(
      memoryLine({
        kind: 'maxmind',
        phase: 'sensitivity',
        fileBytes: MAXMIND_MAX_BYTES,
        baseline: sensitivityBaseline,
        peakLive: sensitivity.peakLive,
        peakRss: sensitivity.peakRss,
        wallMs: sensitivity.wallMs,
      }),
    )
    expect(extraLiveSensitivity).toBeGreaterThanOrEqual(MAXMIND_MAX_BYTES - SENSITIVITY_SLACK_BYTES)
    expect(extraRssSensitivity).toBeGreaterThanOrEqual(MAXMIND_MAX_BYTES - SENSITIVITY_SLACK_BYTES)
    expect(retainedMmdb?.length).toBe(MAXMIND_MAX_BYTES)
    retainedMmdb = undefined
    collect()

    {
      const reader = await Reader.open(join(fixturesDir, 'maxmind.mmdb'))
      const raw = unsafeCast<{ mmdbReader: { get(ipAddress: string): unknown } }>(reader).mmdbReader
      expect(raw.get('128.0.0.1')).toBeNull()
    }

    const domainBaseline = await settledBaseline()
    const domain = await peakMemoryWhile(() =>
      uploadGeoipDatabase(join(fixturesDir, 'baseline.mmdb'), 'GeoLite2-City.mmdb'),
    )
    const extraLiveDomain = domain.peakLive - domainBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'maxmind',
        phase: 'domain',
        fileBytes: MAXMIND_MAX_BYTES,
        baseline: domainBaseline,
        peakLive: domain.peakLive,
        peakRss: domain.peakRss,
        wallMs: domain.wallMs,
      }),
    )

    const transferBaseline = await settledBaseline()
    const ticket = await createMaxmindTicket('maxmind.mmdb', MAXMIND_MAX_BYTES)
    const transfer = await peakMemoryWhile(() => simulateUpload(baseUrl, auth, ticket, file, MAXMIND_MAX_BYTES))
    const extraLiveTransfer = transfer.peakLive - transferBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'maxmind',
        phase: 'transfer',
        fileBytes: MAXMIND_MAX_BYTES,
        baseline: transferBaseline,
        peakLive: transfer.peakLive,
        peakRss: transfer.peakRss,
        wallMs: transfer.wallMs,
      }),
    )
    expect(extraLiveTransfer).toBeLessThan(BUDGET_BYTES)

    const completionBaseline = await settledBaseline()
    const completion = await peakMemoryWhile(async () => {
      const completed = await completeMaxmind(ticket.id)
      expect(completed.status).toBe(200)
      await expect(completed.json()).resolves.toEqual({ json: { size: MAXMIND_MAX_BYTES } })
    })
    const extraLiveCompletion = completion.peakLive - completionBaseline.liveBytes
    writeLine(
      memoryLine({
        kind: 'maxmind',
        phase: 'completion',
        fileBytes: MAXMIND_MAX_BYTES,
        baseline: completionBaseline,
        peakLive: completion.peakLive,
        peakRss: completion.peakRss,
        wallMs: completion.wallMs,
      }),
    )
    expect(extraLiveCompletion).toBeLessThanOrEqual(extraLiveDomain + SLACK_BYTES)

    const installed = await stat(MAXMIND_DB_PATH)
    expect(installed.size).toBe(MAXMIND_MAX_BYTES)
    expect(await readGeoipMeta()).toMatchObject({ source: 'upload' })
    expect(await readStagedUpload(ticket.id)).toBeNull()
  })
})
