import { TUS_VERSION } from '@kobato/api/contracts/primitives'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { FONT_DIR } from '@kobato/server/infra/data-paths'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { readStagedUpload, stagedUploadPath } from '@kobato/server/infra/uploads/staged-uploads'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { armStagedUploadsForTests, disarmStagedUploadsForTests } from '@kobato/server/tests/utils/staged-uploads'
import { pollUntil, seedAdminSession, startTusListener, type TusListener } from '@kobato/server/tests/utils/tus-harness'
import { readFileSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Upload } from 'tus-js-client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

const MIB = 1024 * 1024
const OCTET_STREAM = 'application/offset+octet-stream'
const OG_FONT_PATH = join(FONT_DIR, 'og.ttf')

let listener: TusListener
let baseUrl: string
let uploadsRoot: string
let auth: { cookie: string; csrf: string }

beforeAll(async () => {
  listener = await startTusListener()
  baseUrl = listener.baseUrl
})

afterAll(async () => {
  await listener.close()
  rmSync(OG_FONT_PATH, { force: true })
})

beforeEach(async () => {
  await clearAllTables(db)
  initAllBatchers(getTestDatabaseHandle())
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  uploadsRoot = await armStagedUploadsForTests({ fakeTimers: false })
  rmSync(OG_FONT_PATH, { force: true })
  auth = await seedAdminSession(db, 'tus-e2e-csrf')
})

afterEach(async () => {
  await resetAllBatchers()
  await disarmStagedUploadsForTests(uploadsRoot)
})

interface Ticket {
  id: string
  uploadUrl: string
  chunkSize: number
}

async function createTicket(byteLength: number): Promise<Ticket> {
  const res = await fetch(`${baseUrl}/rpc/admin/uploads/create`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({
      json: {
        kind: 'backup',
        file: { fileName: 'backup.tar.gz', contentType: 'application/octet-stream', byteLength },
      },
    }),
  })
  expect(res.status).toBe(200)
  const body: unknown = await res.json()
  return unsafeCast<{ json: Ticket }>(body).json
}

async function createCanvasFontTicket(byteLength: number): Promise<Ticket> {
  const res = await fetch(`${baseUrl}/rpc/admin/uploads/create`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({
      json: {
        kind: 'canvasFont',
        slot: 'og',
        file: { fileName: 'font.ttf', contentType: 'font/ttf', byteLength },
      },
    }),
  })
  expect(res.status).toBe(200)
  const body: unknown = await res.json()
  return unsafeCast<{ json: Ticket }>(body).json
}

async function completeCanvasFont(uploadId: string): Promise<Response> {
  return fetch(`${baseUrl}/rpc/admin/fonts/uploadCanvas`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    body: JSON.stringify({ json: { uploadId } }),
  })
}

interface UploadRun {
  upload: Upload
  patches: number
  done: Promise<void>
}

function makeUpload(
  buffer: Buffer,
  uploadUrl: string,
  options: { chunkSize: number; onProgress?: (bytesSent: number) => void },
): UploadRun {
  let patches = 0
  let resolveDone!: () => void
  let rejectDone!: (error: Error) => void
  const done = new Promise<void>((resolve, reject) => {
    resolveDone = resolve
    rejectDone = reject
  })
  const upload = new Upload(unsafeCast<File>(buffer), {
    uploadUrl: `${baseUrl}${uploadUrl}`,
    chunkSize: options.chunkSize,
    retryDelays: [],
    headers: { cookie: auth.cookie, 'x-csrf-token': auth.csrf },
    storeFingerprintForResuming: false,
    removeFingerprintOnSuccess: false,
    onProgress: (bytesSent) => options.onProgress?.(bytesSent),
    onAfterResponse: (request) => {
      if (request.getMethod() === 'PATCH') {
        patches += 1
      }
    },
    onSuccess: () => resolveDone(),
    onError: (error) => rejectDone(unsafeCast<Error>(error)),
  })
  return {
    upload,
    get patches(): number {
      return patches
    },
    done,
  }
}

async function patchBytes(path: string, offset: number, bytes: Buffer): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: 'PATCH',
    headers: {
      'Tus-Resumable': TUS_VERSION,
      'Content-Type': OCTET_STREAM,
      'Upload-Offset': String(offset),
      Cookie: auth.cookie,
      'X-CSRF-Token': auth.csrf,
    },
    body: unsafeCast<BodyInit>(bytes),
  })
}

function sourceBytes(byteLength: number): Buffer {
  const buffer = Buffer.alloc(byteLength)
  for (let index = 0; index < byteLength; index += 1) {
    buffer[index] = index % 251
  }
  return buffer
}

async function stagedSize(id: string): Promise<number> {
  const record = await readStagedUpload(id)
  return record?.size ?? 0
}

async function waitForStagedSize(id: string, size: number): Promise<void> {
  await pollUntil(async () => (await stagedSize(id)) >= size, { timeoutMs: 10_000, intervalMs: 20 })
}

describe('tus end to end with the node build of tus-js-client', () => {
  it('uploads a 4 MiB file through create, HEAD and four PATCHes with byte equality', { timeout: 60_000 }, async () => {
    const source = sourceBytes(4 * MIB)
    const ticket = await createTicket(source.length)

    const run = makeUpload(source, ticket.uploadUrl, { chunkSize: MIB })
    run.upload.start()
    await run.done

    expect(run.patches).toBe(4)
    expect(await readFile(stagedUploadPath(ticket.id))).toEqual(source)
    const record = await readStagedUpload(ticket.id)
    expect(record?.size).toBe(source.length)
    expect(record?.completedAt).not.toBeNull()
  })

  it(
    'resumes an aborted transfer from the server offset without re-sending acknowledged bytes',
    { timeout: 60_000 },
    async () => {
      const source = sourceBytes(4 * MIB)
      const ticket = await createTicket(source.length)

      const run = makeUpload(source, ticket.uploadUrl, { chunkSize: MIB })
      run.upload.start()
      await waitForStagedSize(ticket.id, MIB)
      await run.upload.abort()
      const acknowledged = await stagedSize(ticket.id)
      expect(acknowledged).toBeGreaterThanOrEqual(MIB)

      run.upload.start()
      await run.done

      expect(run.patches).toBeGreaterThanOrEqual(2)
      expect(await readFile(stagedUploadPath(ticket.id))).toEqual(source)
    },
  )

  it('resumes with a fresh Upload over the same url and the same source', { timeout: 60_000 }, async () => {
    const source = sourceBytes(4 * MIB)
    const ticket = await createTicket(source.length)
    const manual = await patchBytes(ticket.uploadUrl, 0, source.subarray(0, MIB))
    expect(manual.status).toBe(204)

    const run = makeUpload(source, ticket.uploadUrl, { chunkSize: MIB })
    run.upload.start()
    await run.done

    expect(run.patches).toBe(3)
    expect(await readFile(stagedUploadPath(ticket.id))).toEqual(source)
  })

  it('sends no PATCH for an already-complete upload url and succeeds on HEAD alone', { timeout: 60_000 }, async () => {
    const source = sourceBytes(2 * MIB)
    const ticket = await createTicket(source.length)
    const manual = await patchBytes(ticket.uploadUrl, 0, source)
    expect(manual.status).toBe(204)

    const run = makeUpload(source, ticket.uploadUrl, { chunkSize: MIB })
    run.upload.start()
    await run.done

    expect(run.patches).toBe(0)
    expect(await readFile(stagedUploadPath(ticket.id))).toEqual(source)
  })

  it(
    'completes a canvas font through the claim path with byte equality after the tus transfer',
    { timeout: 60_000 },
    async () => {
      const source = sourceBytes(1 * MIB)
      const ticket = await createCanvasFontTicket(source.length)

      const run = makeUpload(source, ticket.uploadUrl, { chunkSize: MIB })
      run.upload.start()
      await run.done
      expect(await readFile(stagedUploadPath(ticket.id))).toEqual(source)

      const completed = await completeCanvasFont(ticket.id)
      expect(completed.status).toBe(200)
      await expect(completed.json()).resolves.toEqual({ json: { slot: 'og', size: source.length } })
      expect(readFileSync(OG_FONT_PATH).equals(source)).toBe(true)
      expect(await readStagedUpload(ticket.id)).toBeNull()
    },
  )

  it(
    'runs the completion only for an already-complete upload url and consumes the upload once',
    { timeout: 60_000 },
    async () => {
      const source = sourceBytes(1 * MIB)
      const ticket = await createCanvasFontTicket(source.length)
      const manual = await patchBytes(ticket.uploadUrl, 0, source)
      expect(manual.status).toBe(204)

      const run = makeUpload(source, ticket.uploadUrl, { chunkSize: MIB })
      run.upload.start()
      await run.done
      expect(run.patches).toBe(0)

      const completed = await completeCanvasFont(ticket.id)
      expect(completed.status).toBe(200)
      expect(readFileSync(OG_FONT_PATH).equals(source)).toBe(true)

      const replay = await completeCanvasFont(ticket.id)
      expect(replay.status).toBe(404)
      await expect(replay.json()).resolves.toMatchObject({
        json: { data: { descriptor: { messageKey: 'uploads.error.notFound' } } },
      })
    },
  )
})
