import type { BootedServer } from '@kobato/pack/instance/server-process'

import { pickFreePort, raceChildExit } from '@kobato/pack/instance/process'
import {
  bootServerProcess,
  stopServerProcess,
  waitForLogClose,
  waitForServerHttp,
} from '@kobato/pack/instance/server-process'
import { mkdtempSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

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

describe('instance/server-process — waitForLogClose', () => {
  let root: string | null = null
  let server: BootedServer | null = null

  afterEach(() => {
    if (server !== null && !server.exitState.exited) {
      server.child.kill('SIGKILL')
    }
    server = null
    if (root !== null) {
      rmSync(root, { recursive: true, force: true })
      root = null
    }
    vi.useRealTimers()
  })

  it('resolves as soon as the log closes and leaves no timer behind', { timeout: 30_000 }, async () => {
    vi.useFakeTimers()
    root = mkdtempSync(join(tmpdir(), 'kobato-server-process-log-close-'))
    const port = await pickFreePort()
    server = await bootServerProcess({
      command: process.execPath,
      args: ['-e', ''],
      cwd: root,
      env: {},
      port,
      logPath: join(root, 'child.log'),
      flags: 'w',
    })
    await raceChildExit(server.child, server.exitState, 10_000)
    await waitForLogClose(server)
    expect(vi.getTimerCount()).toBe(0)
    await server.logClosed
  })

  it('resolves after the timeout when the log never closes', { timeout: 30_000 }, async () => {
    vi.useFakeTimers()
    root = mkdtempSync(join(tmpdir(), 'kobato-server-process-log-open-'))
    const port = await pickFreePort()
    server = await bootServerProcess({
      command: process.execPath,
      args: ['-e', 'setInterval(() => {}, 10_000)'],
      cwd: root,
      env: {},
      port,
      logPath: join(root, 'child.log'),
      flags: 'w',
    })
    let closed = false
    const closing = waitForLogClose(server).then(() => {
      closed = true
    })
    await vi.advanceTimersByTimeAsync(1_000)
    expect(closed).toBe(false)
    await vi.advanceTimersByTimeAsync(1_000)
    await closing
    expect(closed).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
    server.child.kill('SIGKILL')
    await raceChildExit(server.child, server.exitState, 10_000)
    await server.logClosed
  })
})
