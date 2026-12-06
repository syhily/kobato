import { pickFreePort } from '@kobato/pack/instance/process'
import { bootServerProcess, stopServerProcess, waitForServerHttp } from '@kobato/pack/instance/server-process'
import { mkdtempSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const LISTENING_MARKER = 'server-process test listening'

const childScript = `
const http = require('node:http')
const server = http.createServer((_req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain' })
  res.end('kobato server-process test body')
})
server.listen(Number(process.env.TEST_PORT), '127.0.0.1', () => {
  console.log('${LISTENING_MARKER} on port ' + process.env.TEST_PORT)
})
`

describe('instance/server-process — the booted-server lifecycle', () => {
  let root: string | null = null

  afterEach(() => {
    if (root !== null) {
      rmSync(root, { recursive: true, force: true })
      root = null
    }
  })

  it(
    'boots a child server, answers waitForServerHttp, stops it, and its log file holds the child output',
    { timeout: 30_000 },
    async () => {
      root = mkdtempSync(join(tmpdir(), 'kobato-server-process-'))
      const logPath = join(root, 'child.log')
      const port = await pickFreePort()
      const server = await bootServerProcess({
        command: process.execPath,
        args: ['-e', childScript],
        cwd: root,
        env: { TEST_PORT: String(port) },
        port,
        logPath,
        flags: 'w',
      })
      expect(server.port).toBe(port)
      expect(server.logPath).toBe(logPath)
      expect(server.exitState.exited).toBe(false)

      const res = await waitForServerHttp(`http://127.0.0.1:${port}/`, server.exitState)
      expect(res.status).toBe(200)
      expect(await res.text()).toBe('kobato server-process test body')

      expect(await stopServerProcess(server)).toBe('stopped')
      expect(server.exitState.exited).toBe(true)
      await server.logClosed
      expect(await readFile(logPath, 'utf-8')).toContain(`${LISTENING_MARKER} on port ${port}`)
    },
  )
})
