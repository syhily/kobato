import { createReadStream } from 'node:fs'
import { request } from 'node:http'
import process from 'node:process'

const TUS_VERSION = '1.0.0'
const OCTET_STREAM = 'application/offset+octet-stream'

interface PumpOptions {
  baseUrl: string
  uploadUrl: string
  file: string
  cookie: string
  csrf: string
}

interface PatchResult {
  status: number | undefined
  offset: string | undefined
  body: string
}

function headerValue(raw: string | string[] | undefined): string | undefined {
  return Array.isArray(raw) ? raw[0] : raw
}

class PumpFailure extends Error {}

function fail(message: string): never {
  throw new PumpFailure(message)
}

function parseFlags(argv: readonly string[]): Map<string, string> {
  const flags = new Map<string, string>()
  for (let index = 0; index + 1 < argv.length; index += 2) {
    const key = argv[index]
    const value = argv[index + 1]
    if (key !== undefined && value !== undefined) {
      flags.set(key, value)
    }
  }
  return flags
}

function requiredFlag(flags: ReadonlyMap<string, string>, name: string): string {
  const value = flags.get(name)
  if (value === undefined || value === '') {
    fail(`pump client is missing argument: ${name}`)
  }
  return value
}

function patchOnce(options: PumpOptions, offset: number, byteCount: number): Promise<PatchResult> {
  return new Promise((resolve, reject) => {
    const outgoing = request(`${options.baseUrl}${options.uploadUrl}`, {
      method: 'PATCH',
      agent: false,
      headers: {
        'Tus-Resumable': TUS_VERSION,
        'Content-Type': OCTET_STREAM,
        'Upload-Offset': String(offset),
        Cookie: options.cookie,
        'X-CSRF-Token': options.csrf,
      },
    })
    const body = createReadStream(options.file, { start: offset, end: offset + byteCount - 1 })
    outgoing.on('error', reject)
    body.on('error', reject)
    outgoing.on('response', (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => {
        chunks.push(chunk)
      })
      response.on('error', reject)
      response.on('end', () => {
        resolve({
          status: response.statusCode,
          offset: headerValue(response.headers['upload-offset']),
          body: Buffer.concat(chunks).toString('utf8'),
        })
      })
    })
    body.pipe(outgoing)
  })
}

async function main(): Promise<void> {
  const flags = parseFlags(process.argv.slice(2))
  const start = Number(requiredFlag(flags, '--start'))
  const length = Number(requiredFlag(flags, '--length'))
  const chunkSize = Number(requiredFlag(flags, '--chunk'))
  if (
    !Number.isInteger(start) ||
    start < 0 ||
    !Number.isInteger(length) ||
    length < 0 ||
    !Number.isInteger(chunkSize) ||
    chunkSize <= 0
  ) {
    fail(
      `pump client got invalid range arguments: start=${flags.get('--start')} length=${flags.get('--length')} chunk=${flags.get('--chunk')}`,
    )
  }
  const options: PumpOptions = {
    baseUrl: requiredFlag(flags, '--base-url'),
    uploadUrl: requiredFlag(flags, '--upload-url'),
    file: requiredFlag(flags, '--file'),
    cookie: requiredFlag(flags, '--cookie'),
    csrf: requiredFlag(flags, '--csrf'),
  }
  const offsets: number[] = []
  let sent = 0
  while (sent < length) {
    const byteCount = Math.min(chunkSize, length - sent)
    const offset = start + sent
    const response = await patchOnce(options, offset, byteCount)
    const expected = offset + byteCount
    if (response.status !== 204 || Number(response.offset) !== expected) {
      fail(
        `pump client PATCH was rejected: status=${response.status} expected-offset=${expected} acknowledged-offset=${String(response.offset)} body=${response.body}`,
      )
    }
    offsets.push(expected)
    sent += byteCount
  }
  process.stdout.write(`${JSON.stringify({ offsets })}\n`, () => process.exit(0))
}

main().catch((error: unknown) => {
  const message = error instanceof PumpFailure ? error.message : `pump client crashed: ${String(error)}`
  process.stderr.write(`${message}\n`, () => process.exit(1))
})
