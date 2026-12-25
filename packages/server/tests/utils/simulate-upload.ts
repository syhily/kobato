import type { UploadTicket } from '@kobato/server/tests/utils/tus-harness'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { spawn } from 'node:child_process'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { expect } from 'vitest'

const PUMP_CLIENT_PATH = fileURLToPath(new URL('../it/server/infra/uploads/memory/pump-client.mts', import.meta.url))

interface SpawnOutcome {
  code: number | null
  signal: NodeJS.Signals | null
  error?: Error
}

export async function simulateUpload(
  baseUrl: string,
  auth: { cookie: string; csrf: string },
  ticket: UploadTicket,
  filePath: string,
  byteLength: number,
): Promise<void> {
  const child = spawn(
    process.execPath,
    [
      PUMP_CLIENT_PATH,
      '--base-url',
      baseUrl,
      '--upload-url',
      ticket.uploadUrl,
      '--file',
      filePath,
      '--start',
      '0',
      '--length',
      String(byteLength),
      '--chunk',
      String(ticket.chunkSize),
      '--cookie',
      auth.cookie,
      '--csrf',
      auth.csrf,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  let stdoutText = ''
  let stderrText = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => {
    stdoutText += chunk
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk: string) => {
    stderrText += chunk
  })
  const outcome = await new Promise<SpawnOutcome>((resolve) => {
    child.once('error', (error) => resolve({ code: null, signal: null, error }))
    child.once('close', (code, signal) => resolve({ code, signal }))
  })
  if (outcome.error !== undefined || outcome.code !== 0) {
    throw new Error(
      `pump client failed: code=${outcome.code} signal=${outcome.signal} error=${outcome.error?.message ?? 'none'} stderr=${stderrText}`,
    )
  }
  const lastLine = stdoutText.trimEnd().split('\n').at(-1) ?? ''
  let reported: unknown
  try {
    reported = JSON.parse(lastLine)
  } catch {
    throw new Error(`pump client did not report acknowledged offsets: stdout=${stdoutText} stderr=${stderrText}`)
  }
  expect(testFixture<{ offsets: number[] }>(reported).offsets.at(-1)).toBe(byteLength)
}
