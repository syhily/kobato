// oxlint-disable typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return
import { createReadStream } from 'node:fs'
import { request } from 'node:http'
import process from 'node:process'

const TUS_VERSION = '1.0.0'
const OCTET_STREAM = 'application/offset+octet-stream'

class PumpFailure extends Error {}

function fail(message) {
  throw new PumpFailure(message)
}

function parseFlags(argv) {
  const flags = new Map()
  for (let index = 0; index + 1 < argv.length; index += 2) {
    const key = argv[index]
    const value = argv[index + 1]
    if (key !== undefined && value !== undefined) {
      flags.set(key, value)
    }
  }
  return flags
}

function requiredFlag(flags, name) {
  const value = flags.get(name)
  if (value === undefined || value === '') {
    fail(`pump client is missing argument: ${name}`)
  }
  return value
}

function patchOnce(options, offset, byteCount) {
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
      const chunks = []
      response.on('data', (chunk) => {
        chunks.push(chunk)
      })
      response.on('error', reject)
      response.on('end', () => {
        resolve({
          status: response.statusCode,
          offset: response.headers['upload-offset'],
          body: Buffer.concat(chunks).toString('utf8'),
        })
      })
    })
    body.pipe(outgoing)
  })
}

async function main() {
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
  const options = {
    baseUrl: requiredFlag(flags, '--base-url'),
    uploadUrl: requiredFlag(flags, '--upload-url'),
    file: requiredFlag(flags, '--file'),
    cookie: requiredFlag(flags, '--cookie'),
    csrf: requiredFlag(flags, '--csrf'),
  }
  const offsets = []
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

main().catch((error) => {
  const message = error instanceof PumpFailure ? error.message : `pump client crashed: ${error}`
  process.stderr.write(`${message}\n`, () => process.exit(1))
})
