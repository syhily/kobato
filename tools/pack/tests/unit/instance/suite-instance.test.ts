import type { TempDirs } from '@kobato/pack/instance/temp'
import type { ChildProcess } from 'node:child_process'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { pickFreePort, raceChildExit, sleep } from '@kobato/pack/instance/process'
import { bootServerProcess, SHUTDOWN_TIMEOUT_MS } from '@kobato/pack/instance/server-process'
import { stopSuiteInstance, type SuiteInstance } from '@kobato/pack/instance/suite-instance'
import { makeTempDirs, smokeDatabases } from '@kobato/pack/instance/temp'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { afterEach, describe, expect, it, vi } from 'vitest'

const KEEP_ALIVE = ';setInterval(() => {}, 10_000)'

function markerScript(markerPath: string, marker: string): string {
  return `process.on("SIGTERM", () => { require("node:fs").appendFileSync(${JSON.stringify(markerPath)}, ${JSON.stringify(marker)}); process.exit(0) })${KEEP_ALIVE}`
}

function readyScript(readyPath: string, body: string): string {
  const ready = `require("node:fs").writeFileSync(${JSON.stringify(readyPath)}, "ready")`
  if (body === '') {
    return ready
  }
  const withKeepAlive = body.endsWith(KEEP_ALIVE) ? body.slice(0, -KEEP_ALIVE.length) : body
  return `${withKeepAlive};${ready}${KEEP_ALIVE}`
}

const IGNORE_TERM_SCRIPT = 'process.on("SIGTERM", () => {})' + KEEP_ALIVE

const spawned: ChildProcess[] = []
let currentRoot: string | null = null

async function waitForFile(path: string): Promise<void> {
  const deadline = Date.now() + 10_000
  while (!existsSync(path)) {
    if (Date.now() > deadline) {
      throw new Error(`${path} never appeared`)
    }
    await sleep(50)
  }
}

describe('instance/suite-instance — stopSuiteInstance', () => {
  afterEach(() => {
    vi.useRealTimers()
    for (const child of spawned) {
      child.kill('SIGKILL')
    }
    spawned.length = 0
    if (currentRoot !== null) {
      rmSync(currentRoot, { recursive: true, force: true })
      currentRoot = null
    }
  })

  async function buildInstance(dirs: TempDirs, kobatoScript: string, sayakaScript: string): Promise<SuiteInstance> {
    currentRoot = dirs.root
    const port = await pickFreePort()
    const sayakaPort = await pickFreePort()
    const serverLogPath = join(dirs.root, 'kobato.log')
    const sayakaLogPath = join(dirs.root, 'sayaka.log')
    const server = await bootServerProcess({
      command: process.execPath,
      args: ['-e', readyScript(join(dirs.root, 'kobato.ready'), kobatoScript)],
      cwd: dirs.cwd,
      env: {},
      port,
      logPath: serverLogPath,
      flags: 'w',
    })
    spawned.push(server.child)
    const sayaka = await bootServerProcess({
      command: process.execPath,
      args: ['-e', readyScript(join(dirs.root, 'sayaka.ready'), sayakaScript)],
      cwd: dirs.cwd,
      env: {},
      port: sayakaPort,
      logPath: sayakaLogPath,
      flags: 'w',
    })
    spawned.push(sayaka.child)
    await waitForFile(join(dirs.root, 'kobato.ready'))
    await waitForFile(join(dirs.root, 'sayaka.ready'))
    return testFixture<SuiteInstance>({
      dirs,
      databases: smokeDatabases(dirs),
      server,
      sayaka,
      serverLogPath,
      sayakaLogPath,
      baseUrl: `http://127.0.0.1:${port}`,
      publicBaseUrl: `http://127.0.0.1:${sayakaPort}`,
      adminEmail: 'unit@example.com',
      adminPassword: '',
      kobato: { releaseDir: dirs.root, manifest: null },
      sayakaRelease: { releaseDir: dirs.root, manifest: null },
    })
  }

  it('stops the tracked servers in reverse boot order (sayaka before kobato)', { timeout: 30_000 }, async () => {
    const dirs = await makeTempDirs()
    const markerPath = join(dirs.root, 'stops.log')
    const instance = await buildInstance(dirs, markerScript(markerPath, 'kobato'), markerScript(markerPath, 'sayaka'))
    try {
      await stopSuiteInstance(instance, { removeRoot: false })
      expect(readFileSync(markerPath, 'utf-8')).toBe('sayakakobato')
      expect(existsSync(dirs.root)).toBe(true)
    } finally {
      rmSync(dirs.root, { recursive: true, force: true })
    }
  })

  it('removes the temp root when removeRoot is set', { timeout: 30_000 }, async () => {
    const dirs = await makeTempDirs()
    const instance = await buildInstance(dirs, '', '')
    await raceChildExit(instance.server.child, instance.server.exitState, 10_000)
    await raceChildExit(instance.sayaka.child, instance.sayaka.exitState, 10_000)
    await stopSuiteInstance(instance, { removeRoot: true })
    expect(existsSync(dirs.root)).toBe(false)
  })

  it('keeps the temp root and its logs when removeRoot is false', { timeout: 30_000 }, async () => {
    const dirs = await makeTempDirs()
    const instance = await buildInstance(dirs, '', '')
    await raceChildExit(instance.server.child, instance.server.exitState, 10_000)
    await raceChildExit(instance.sayaka.child, instance.sayaka.exitState, 10_000)
    try {
      await stopSuiteInstance(instance, { removeRoot: false })
      expect(existsSync(dirs.root)).toBe(true)
      expect(existsSync(instance.serverLogPath)).toBe(true)
      expect(existsSync(instance.sayakaLogPath)).toBe(true)
    } finally {
      rmSync(dirs.root, { recursive: true, force: true })
    }
  })

  it(
    'still stops the other server, removes the root, and traces the hang when a stop times out',
    { timeout: 30_000 },
    async () => {
      const dirs = await makeTempDirs()
      const markerRoot = mkdtempSync(join(tmpdir(), 'kobato-suite-instance-marker-'))
      const markerPath = join(markerRoot, 'stops.log')
      const instance = await buildInstance(dirs, markerScript(markerPath, 'kobato'), IGNORE_TERM_SCRIPT)
      vi.useFakeTimers()
      const write = vi.fn()
      try {
        const stopped = stopSuiteInstance(instance, { removeRoot: true, write })
        await vi.advanceTimersByTimeAsync(SHUTDOWN_TIMEOUT_MS)
        await stopped
        expect(write).toHaveBeenCalledWith(
          `stop failed — server on port ${instance.sayaka.port} did not stop within ${SHUTDOWN_TIMEOUT_MS / 1000}s`,
        )
        expect(readFileSync(markerPath, 'utf-8')).toBe('kobato')
        expect(existsSync(dirs.root)).toBe(false)
        await instance.sayaka.logClosed
      } finally {
        rmSync(markerRoot, { recursive: true, force: true })
        rmSync(dirs.root, { recursive: true, force: true })
      }
    },
  )
})
