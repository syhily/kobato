import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'

const workerDataDir = mkdtempSync(path.join(tmpdir(), `kobato-test-worker-${process.pid}-`))
process.once('exit', () => {
  try {
    rmSync(workerDataDir, { recursive: true, force: true })
  } catch {}
})
mkdirSync(workerDataDir, { recursive: true })

export const TEST_ENV = {
  storage__database: ':memory:',
  storage__analyticsDatabase: ':memory:',
  security__sessionSecret: 'vitest-session-secret-must-be-at-least-32-chars-long-ok',
  security__encryptionKey: 'vitest-encryption-key-must-be-at-least-32-chars-long-ok',
  storage__data: workerDataDir,
  server__loggingLevel: 'silent',
} as const

export function ensureTestEnv(): void {
  for (const [key, value] of Object.entries(TEST_ENV)) {
    process.env[key] = value
  }
}

ensureTestEnv()
