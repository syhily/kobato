import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { limitsDefaults } from '@kobato/api/floor/settings/sections/limits'
import { SuiteClient } from '@kobato/pack/instance/client/http'
import { check } from '@kobato/pack/instance/split-smoke-context'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const TUS_VERSION = '1.0.0'
const TUS_CONTENT_TYPE = 'application/offset+octet-stream'
const CHUNK_SIZE_HEADER = 'x-kobato-upload-chunk-size'
const SMOKE_UPLOAD_FILE_NAME = 'split-smoke.ttf'
const SMOKE_UPLOAD_CONTENT_TYPE = 'font/ttf'
const SMOKE_UPLOAD_BYTES = 12 * 1024 * 1024
const SMOKE_OFFSET_GUARD_FILE_NAME = 'split-smoke-offset.ttf'
const SMOKE_OFFSET_GUARD_BYTES = 2 * 1024
const UPLOAD_FETCH_TIMEOUT_MS = 60_000

interface UploadTicket {
  id: string
  uploadUrl: string
  chunkSize: number
  expiresAt: string
}

interface CanvasFontCompletion {
  slot: string
  size: number
}

interface TusPatchAnswer {
  status: number
  offset: string | null
  tusResumable: string | null
}

function smokeUploadBytes(byteLength: number): Uint8Array {
  const bytes = new Uint8Array(byteLength)
  const pattern = new Uint8Array(64 * 1024)
  for (let index = 0; index < pattern.length; index += 1) {
    pattern[index] = (index * 7 + 13) & 0xff
  }
  for (let offset = 0; offset < byteLength; offset += pattern.length) {
    bytes.set(pattern.subarray(0, Math.min(pattern.length, byteLength - offset)), offset)
  }
  return bytes
}

function chunkStream(slice: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(slice)
      controller.close()
    },
  })
}

function sha256Of(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

async function rpcFailure(answer: { status: number; res: Response }, label: string): Promise<Error> {
  const text = await answer.res.clone().text()
  const body = text.trim()
  return new Error(`${label} returned ${answer.status}${body === '' ? '' : `: ${body.slice(0, 512)}`}`)
}

async function tusHead(client: SuiteClient, uploadUrl: string, csrfToken: string): Promise<Headers> {
  const res = await client.send(uploadUrl, {
    method: 'HEAD',
    headers: { 'tus-resumable': TUS_VERSION, 'x-csrf-token': csrfToken },
  })
  if (res.status !== 200) {
    throw new Error(`HEAD ${uploadUrl} answered ${res.status}`)
  }
  return res.headers
}

async function tusPatch(
  client: SuiteClient,
  uploadUrl: string,
  csrfToken: string,
  offset: number,
  slice: Uint8Array,
): Promise<TusPatchAnswer> {
  const init: RequestInit & { duplex: 'half' } = {
    method: 'PATCH',
    headers: {
      'content-type': TUS_CONTENT_TYPE,
      'tus-resumable': TUS_VERSION,
      'upload-offset': String(offset),
      'x-csrf-token': csrfToken,
    },
    body: chunkStream(slice),
    duplex: 'half',
  }
  const res = await client.send(uploadUrl, init)
  return {
    status: res.status,
    offset: res.headers.get('upload-offset'),
    tusResumable: res.headers.get('tus-resumable'),
  }
}

async function createCanvasFontTicket(
  client: SuiteClient,
  csrfToken: string,
  fileName: string,
  byteLength: number,
): Promise<UploadTicket> {
  const created = await client.rpc<UploadTicket>(
    '/admin/uploads/create',
    {
      kind: 'canvasFont',
      slot: 'og',
      file: { fileName, contentType: SMOKE_UPLOAD_CONTENT_TYPE, byteLength },
    },
    { csrfToken },
  )
  if (created.status !== 200) {
    throw await rpcFailure(created, 'admin.uploads.create')
  }
  return created.json()
}

export async function runUploadsPhase(ctx: SmokeContext): Promise<void> {
  const client = new SuiteClient(ctx.sayakaOrigin, { timeoutMs: UPLOAD_FETCH_TIMEOUT_MS })
  let csrfToken: string | null = null
  await check(ctx, 'admin signin through sayaka answers the redirect flow and mints an admin CSRF token', async () => {
    const login = await client.login({ email: ctx.adminEmail, password: ctx.adminPassword })
    if (login.res.status !== 200) {
      throw new Error(`account.auth.login returned ${login.res.status}`)
    }
    if (login.flow.type !== 'redirect') {
      throw new Error('account.auth.login did not answer the redirect flow result')
    }
    csrfToken = await client.adminCsrf()
    return `signed in ${ctx.adminEmail}, admin CSRF minted through sayaka`
  })
  await check(
    ctx,
    'a canvas font larger than the per-request body limit crosses it in tus PATCHes without Content-Length and lands as og.ttf',
    async () => {
      if (csrfToken === null) {
        throw new Error('skipped: admin signin failed')
      }
      if (SMOKE_UPLOAD_BYTES <= limitsDefaults.maxRequestBodySize) {
        throw new Error(
          `fixture is ${SMOKE_UPLOAD_BYTES} bytes, must exceed the ${limitsDefaults.maxRequestBodySize}-byte request body limit`,
        )
      }
      const bytes = smokeUploadBytes(SMOKE_UPLOAD_BYTES)
      const expectedHash = sha256Of(bytes)
      const ticket = await createCanvasFontTicket(client, csrfToken, SMOKE_UPLOAD_FILE_NAME, SMOKE_UPLOAD_BYTES)
      const initial = await tusHead(client, ticket.uploadUrl, csrfToken)
      const advertised = initial.get(CHUNK_SIZE_HEADER)
      if (advertised === null || !/^\d+$/.test(advertised) || Number(advertised) !== ticket.chunkSize) {
        throw new Error(`HEAD advertised chunk size ${advertised ?? '(none)'}, create offered ${ticket.chunkSize}`)
      }
      if (initial.get('upload-length') !== String(SMOKE_UPLOAD_BYTES)) {
        throw new Error(`HEAD declared upload length ${initial.get('upload-length') ?? '(none)'}`)
      }
      if (initial.get('upload-offset') !== '0') {
        throw new Error(`fresh upload HEAD answered offset ${initial.get('upload-offset') ?? '(none)'}, expected 0`)
      }
      const chunkSize = Number(advertised)
      let offset = 0
      let patchCount = 0
      while (offset < SMOKE_UPLOAD_BYTES) {
        const end = Math.min(offset + chunkSize, SMOKE_UPLOAD_BYTES)
        const patch = await tusPatch(client, ticket.uploadUrl, csrfToken, offset, bytes.subarray(offset, end))
        patchCount += 1
        if (patch.status !== 204 || patch.offset !== String(end)) {
          throw new Error(
            `PATCH at offset ${offset} answered ${patch.status} with offset ${patch.offset ?? '(none)'}, expected 204 with ${end}`,
          )
        }
        offset = end
      }
      if (patchCount <= 1) {
        throw new Error(
          `${patchCount} PATCH(es) carried ${SMOKE_UPLOAD_BYTES} bytes, expected more than one behind the ${limitsDefaults.maxRequestBodySize}-byte limit`,
        )
      }
      const settled = await tusHead(client, ticket.uploadUrl, csrfToken)
      if (settled.get('upload-offset') !== String(SMOKE_UPLOAD_BYTES)) {
        throw new Error(
          `final HEAD answered offset ${settled.get('upload-offset') ?? '(none)'}, expected ${SMOKE_UPLOAD_BYTES}`,
        )
      }
      const completed = await client.rpc<CanvasFontCompletion>(
        '/admin/fonts/uploadCanvas',
        { uploadId: ticket.id },
        { csrfToken },
      )
      if (completed.status !== 200) {
        throw await rpcFailure(completed, 'admin.fonts.uploadCanvas')
      }
      const answer = await completed.json()
      if (answer.slot !== 'og' || answer.size !== SMOKE_UPLOAD_BYTES) {
        throw new Error(`completion answered slot ${answer.slot} size ${answer.size}`)
      }
      const ogFont = await readFile(join(ctx.dirs.data, 'fonts', 'og.ttf'))
      if (ogFont.byteLength !== SMOKE_UPLOAD_BYTES || sha256Of(ogFont) !== expectedHash) {
        throw new Error(`og.ttf drifted: ${ogFont.byteLength} bytes on disk, expected ${SMOKE_UPLOAD_BYTES}`)
      }
      for (const leftover of [ticket.id, `${ticket.id}.json`]) {
        if (existsSync(join(ctx.dirs.data, 'uploads', leftover))) {
          throw new Error(`staged upload leftover for ${ticket.id}: ${leftover}`)
        }
      }
      return `${patchCount} chunked PATCH(es) of ≤ ${chunkSize} bytes moved ${SMOKE_UPLOAD_BYTES} bytes without Content-Length; og.ttf byte-identical; no staged leftovers for ${ticket.id}`
    },
  )
  await check(
    ctx,
    'a PATCH with a wrong Upload-Offset answers 409 with Tus-Resumable and leaves the staged bytes untouched',
    async () => {
      if (csrfToken === null) {
        throw new Error('skipped: admin signin failed')
      }
      const guardBytes = smokeUploadBytes(1024)
      const ticket = await createCanvasFontTicket(
        client,
        csrfToken,
        SMOKE_OFFSET_GUARD_FILE_NAME,
        SMOKE_OFFSET_GUARD_BYTES,
      )
      const stagedPath = join(ctx.dirs.data, 'uploads', ticket.id)
      const seeded = await tusPatch(client, ticket.uploadUrl, csrfToken, 0, guardBytes)
      if (seeded.status !== 204 || seeded.offset !== String(guardBytes.byteLength)) {
        throw new Error(
          `staging PATCH answered ${seeded.status} with offset ${seeded.offset ?? '(none)'}, expected 204 with ${guardBytes.byteLength}`,
        )
      }
      const before = await readFile(stagedPath)
      const beforeHash = sha256Of(before)
      const wrong = await tusPatch(client, ticket.uploadUrl, csrfToken, 999, smokeUploadBytes(64))
      if (wrong.status !== 409 || wrong.tusResumable !== TUS_VERSION) {
        throw new Error(
          `wrong-offset PATCH answered ${wrong.status} with tus-resumable ${wrong.tusResumable ?? '(none)'}`,
        )
      }
      const after = await readFile(stagedPath)
      if (after.byteLength !== before.byteLength || sha256Of(after) !== beforeHash) {
        throw new Error(`staged bytes drifted to ${after.byteLength} after the 409, expected ${before.byteLength}`)
      }
      const settled = await tusHead(client, ticket.uploadUrl, csrfToken)
      if (settled.get('upload-offset') !== String(guardBytes.byteLength)) {
        throw new Error(`staged offset moved to ${settled.get('upload-offset') ?? '(none)'}`)
      }
      return `409 with Tus-Resumable ${TUS_VERSION}, staged file stayed ${before.byteLength} bytes`
    },
  )
}
