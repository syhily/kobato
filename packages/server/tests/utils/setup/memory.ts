import { installZodMessageIds } from '@kobato/api/contracts/zod-message-ids'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { afterAll } from 'vitest'
import '@kobato/test/setup/node'

const memoryDataDir = join(tmpdir(), `kobato-memory-${process.pid}`)
process.env.storage__data = memoryDataDir

installZodMessageIds()

await import('@kobato/server/tests/utils/setup/it')

afterAll(async () => {
  try {
    await rm(memoryDataDir, { recursive: true, force: true })
  } catch {}
})
