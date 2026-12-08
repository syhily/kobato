import type { CheckResult } from '@kobato/pack/instance/check'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { pickFreePort, raceChildExit } from '@kobato/pack/instance/process'
import { bootServerProcess, SHUTDOWN_TIMEOUT_MS, type BootedServer } from '@kobato/pack/instance/server-process'
import {
  assert,
  buildKobatoSmokeConfig,
  runSmokeSuite,
  stopServerOrFail,
  stopServersOrFail,
  writeKobatoSmokeConfig,
  type KobatoSmokeConfigInput,
} from '@kobato/pack/instance/smoke-suite'
import { makeTempDirs, smokeDatabases } from '@kobato/pack/instance/temp'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('instance/smoke-suite — buildKobatoSmokeConfig', () => {
  const input: KobatoSmokeConfigInput = {
    dirs: {
      root: '/tmp/kobato-smoke-suite-unit',
      data: '/tmp/kobato-smoke-suite-unit/data',
      cwd: '/tmp/kobato-smoke-suite-unit/cwd',
    },
    databases: {
      database: '/tmp/kobato-smoke-suite-unit/data/kobato.db',
      analytics: '/tmp/kobato-smoke-suite-unit/data/analytics.duckdb',
    },
    port: 4321,
  }

  it('shapes the config with loopback server settings and the smoke storage paths', () => {
    const config = buildKobatoSmokeConfig(input)
    expect(config.server).toEqual({ host: '127.0.0.1', port: 4321, loggingLevel: 'info' })
    expect(config.storage).toEqual({
      data: '/tmp/kobato-smoke-suite-unit/data',
      database: '/tmp/kobato-smoke-suite-unit/data/kobato.db',
      analyticsDatabase: '/tmp/kobato-smoke-suite-unit/data/analytics.duckdb',
      defaultFont: '',
    })
  })

  it('generates independent 48-byte hex secrets', () => {
    const config = buildKobatoSmokeConfig(input)
    expect(config.security.sessionSecret).toMatch(/^[0-9a-f]{96}$/)
    expect(config.security.encryptionKey).toMatch(/^[0-9a-f]{96}$/)
    expect(config.security.sessionSecret).not.toBe(config.security.encryptionKey)
  })
})

describe('instance/smoke-suite — writeKobatoSmokeConfig', () => {
  it('writes the config JSON with mode 0o600 into the temp root and returns its path', async () => {
    const dirs = await makeTempDirs()
    const databases = smokeDatabases(dirs)
    try {
      const configPath = await writeKobatoSmokeConfig({ dirs, databases, port: 4321 })
      expect(configPath).toBe(join(dirs.root, 'kobato.config.json'))
      const written = await stat(configPath)
      expect(written.mode & 0o777).toBe(0o600)
      const parsed: unknown = JSON.parse(await readFile(configPath, 'utf-8'))
      if (!isRecord(parsed) || !isRecord(parsed.server) || !isRecord(parsed.security) || !isRecord(parsed.storage)) {
        expect.unreachable('the written config does not carry the expected top-level shape')
      }
      expect(parsed.server).toEqual({ host: '127.0.0.1', port: 4321, loggingLevel: 'info' })
      expect(parsed.security.trustedProxies).toEqual([])
      expect(parsed.security.sessionSecret).toMatch(/^[0-9a-f]{96}$/)
      expect(parsed.security.encryptionKey).toMatch(/^[0-9a-f]{96}$/)
      expect(parsed.storage).toEqual({
        data: dirs.data,
        database: databases.database,
        analyticsDatabase: databases.analytics,
        defaultFont: '',
      })
    } finally {
      await rm(dirs.root, { recursive: true, force: true })
    }
  })
})

describe('instance/smoke-suite — assert', () => {
  it('returns when the condition holds and narrows the value for the caller', () => {
    const value: string | null = 'kobato'
    assert(value !== null, 'missing value')
    expect(value.length).toBe(6)
    expect(() => assert(true, 'never thrown')).not.toThrow()
  })

  it('throws the message when the condition fails', () => {
    expect(() => assert(false, 'it broke')).toThrow('it broke')
  })
})

function killBooted(booted: BootedServer[]): void {
  for (const server of booted) {
    if (!server.exitState.exited) {
      try {
        server.child.kill('SIGKILL')
      } catch {}
    }
  }
}

describe('instance/smoke-suite — stopServerOrFail', () => {
  it('resolves once the child has already exited', { timeout: 30_000 }, async () => {
    const root = mkdtempSync(join(tmpdir(), 'kobato-smoke-suite-stop-'))
    const booted: BootedServer[] = []
    try {
      const port = await pickFreePort()
      const server = await bootServerProcess({
        command: process.execPath,
        args: ['-e', ''],
        cwd: root,
        env: {},
        port,
        logPath: join(root, 'child.log'),
        flags: 'w',
      })
      booted.push(server)
      await raceChildExit(server.child, server.exitState, 10_000)
      await expect(stopServerOrFail(server)).resolves.toBeUndefined()
    } finally {
      killBooted(booted)
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('rejects with the port and the timeout when the child ignores SIGTERM', { timeout: 30_000 }, async () => {
    vi.useFakeTimers()
    const root = mkdtempSync(join(tmpdir(), 'kobato-smoke-suite-stop-'))
    const booted: BootedServer[] = []
    try {
      const port = 45678
      const server = await bootServerProcess({
        command: process.execPath,
        args: ['-e', 'process.on("SIGTERM", () => {});setInterval(() => {}, 10_000)'],
        cwd: root,
        env: {},
        port,
        logPath: join(root, 'child.log'),
        flags: 'w',
      })
      booted.push(server)
      const rejection = expect(stopServerOrFail(server)).rejects.toThrow(
        `server on port ${port} did not stop within ${SHUTDOWN_TIMEOUT_MS / 1000}s`,
      )
      await vi.advanceTimersByTimeAsync(SHUTDOWN_TIMEOUT_MS)
      await rejection
      await server.logClosed
    } finally {
      vi.useRealTimers()
      killBooted(booted)
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('instance/smoke-suite — stopServersOrFail', () => {
  it('attempts every server and throws one joined error naming each port', { timeout: 30_000 }, async () => {
    const sleep = (ms: number): Promise<void> => {
      return new Promise((resolve) => {
        setTimeout(resolve, ms)
      })
    }
    const waitUntilReady = async (logPath: string): Promise<void> => {
      for (let attempt = 0; attempt < 200; attempt += 1) {
        try {
          if (readFileSync(logPath, 'utf-8').includes('ready')) {
            return
          }
        } catch {}
        await sleep(20)
      }
      throw new Error('the stub server never became ready')
    }
    const root = mkdtempSync(join(tmpdir(), 'kobato-smoke-suite-stop-all-'))
    const booted: BootedServer[] = []
    try {
      const stubborn = ['-e', 'process.on("SIGTERM", () => {}); console.log("ready"); setInterval(() => {}, 10_000)']
      const firstLog = join(root, 'first.log')
      const secondLog = join(root, 'second.log')
      const first = await bootServerProcess({
        command: process.execPath,
        args: stubborn,
        cwd: root,
        env: {},
        port: 45681,
        logPath: firstLog,
        flags: 'w',
      })
      booted.push(first)
      const second = await bootServerProcess({
        command: process.execPath,
        args: stubborn,
        cwd: root,
        env: {},
        port: 45682,
        logPath: secondLog,
        flags: 'w',
      })
      booted.push(second)
      await waitUntilReady(firstLog)
      await waitUntilReady(secondLog)
      vi.useFakeTimers()
      const expected = `${SHUTDOWN_TIMEOUT_MS / 1000}s`
      const rejection = expect(stopServersOrFail([first, second])).rejects.toThrow(
        `server on port 45681 did not stop within ${expected}; server on port 45682 did not stop within ${expected}`,
      )
      for (let round = 0; round < 4; round += 1) {
        await vi.advanceTimersByTimeAsync(SHUTDOWN_TIMEOUT_MS)
      }
      await rejection
      await first.logClosed
      await second.logClosed
    } finally {
      vi.useRealTimers()
      killBooted(booted)
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('stops cleanly past null slots and already-exited servers', { timeout: 30_000 }, async () => {
    const root = mkdtempSync(join(tmpdir(), 'kobato-smoke-suite-stop-exited-'))
    const booted: BootedServer[] = []
    try {
      const port = await pickFreePort()
      const exited = await bootServerProcess({
        command: process.execPath,
        args: ['-e', ''],
        cwd: root,
        env: {},
        port,
        logPath: join(root, 'child.log'),
        flags: 'w',
      })
      booted.push(exited)
      await raceChildExit(exited.child, exited.exitState, 10_000)
      await expect(stopServersOrFail([exited, null])).resolves.toBeUndefined()
    } finally {
      killBooted(booted)
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('instance/smoke-suite — runSmokeSuite', () => {
  let root: string | null = null
  let exitCodeBefore: string | number | null | undefined = undefined

  beforeEach(() => {
    exitCodeBefore = process.exitCode
  })

  afterEach(() => {
    if (root !== null) {
      rmSync(root, { recursive: true, force: true })
      root = null
    }
    process.exitCode = exitCodeBefore
  })

  function tempRoot(): string {
    root ??= mkdtempSync(join(tmpdir(), 'kobato-smoke-suite-run-'))
    return root
  }

  it('removes the temp root on success, keeps the exit code untouched, and prints the summary', async () => {
    const root = tempRoot()
    const results: CheckResult[] = []
    const lines: string[] = []
    const exitCodeAtStart = process.exitCode
    await runSmokeSuite({
      title: 'unit smoke',
      results,
      tempRoot: root,
      write: (line) => {
        lines.push(line)
      },
      run: async () => {
        results.push({ name: 'one', ok: true, detail: '' })
      },
    })
    expect(existsSync(root)).toBe(false)
    expect(process.exitCode).toBe(exitCodeAtStart)
    expect(lines).toEqual(['\nunit smoke: 1/1 checks passed'])
  })

  it('keeps the temp root, sets the exit code, and names the failure log when a check failed', async () => {
    const root = tempRoot()
    const results: CheckResult[] = []
    const lines: string[] = []
    await runSmokeSuite({
      title: 'unit smoke',
      results,
      tempRoot: root,
      failLogLine: '    log: /tmp/unit.log',
      write: (line) => {
        lines.push(line)
      },
      run: async () => {
        results.push({ name: 'one', ok: false, detail: 'boom' })
      },
    })
    expect(existsSync(root)).toBe(true)
    expect(process.exitCode).toBe(1)
    expect(lines).toEqual([
      `    temp dir kept for inspection: ${root}`,
      '\nunit smoke: 0/1 checks passed',
      '    log: /tmp/unit.log',
    ])
  })

  it('records a thrown error as the boot failure, stops tracked servers in reverse order, and keeps the temp root', async () => {
    const root = tempRoot()
    const results: CheckResult[] = []
    const stopped: string[] = []
    const lines: string[] = []
    await runSmokeSuite({
      title: 'unit smoke',
      results,
      tempRoot: root,
      write: (line) => {
        lines.push(line)
      },
      run: async (ledger) => {
        ledger.track(() => {
          stopped.push('first')
        })
        ledger.track(async () => {
          stopped.push('second')
        })
        throw new Error('boot exploded')
      },
    })
    expect(results).toEqual([{ name: 'boot', ok: false, detail: 'boot exploded' }])
    expect(stopped).toEqual(['second', 'first'])
    expect(existsSync(root)).toBe(true)
    expect(process.exitCode).toBe(1)
    expect(lines).toEqual([
      '  FAIL  boot — boot exploded',
      `    temp dir kept for inspection: ${root}`,
      '\nunit smoke: 0/1 checks passed',
    ])
  })

  it('still runs the other stop, removes the temp root, and keeps the summary when a tracked stop rejects', async () => {
    const root = tempRoot()
    const results: CheckResult[] = []
    const stopped: string[] = []
    const lines: string[] = []
    const exitCodeAtStart = process.exitCode
    await runSmokeSuite({
      title: 'unit smoke',
      results,
      tempRoot: root,
      write: (line) => {
        lines.push(line)
      },
      run: async (ledger) => {
        ledger.track(async () => {
          stopped.push('first')
          throw new Error('first stop exploded')
        })
        ledger.track(async () => {
          stopped.push('second')
        })
        results.push({ name: 'one', ok: true, detail: '' })
      },
    })
    expect(stopped).toEqual(['second', 'first'])
    expect(lines).toEqual(['stop failed — first stop exploded', '\nunit smoke: 1/1 checks passed'])
    expect(process.exitCode).toBe(exitCodeAtStart)
    expect(existsSync(root)).toBe(false)
  })

  it('writes no keep line with a null temp root when every check passed', async () => {
    const results: CheckResult[] = []
    const lines: string[] = []
    const exitCodeAtStart = process.exitCode
    await runSmokeSuite({
      title: 'unit smoke',
      results,
      tempRoot: null,
      write: (line) => {
        lines.push(line)
      },
      run: async () => {
        results.push({ name: 'one', ok: true, detail: '' })
      },
    })
    expect(process.exitCode).toBe(exitCodeAtStart)
    expect(lines).toEqual(['\nunit smoke: 1/1 checks passed'])
  })

  it('writes no keep line with a null temp root when a check failed', async () => {
    const results: CheckResult[] = []
    const lines: string[] = []
    await runSmokeSuite({
      title: 'unit smoke',
      results,
      tempRoot: null,
      failLogLine: '    log: /tmp/unit.log',
      write: (line) => {
        lines.push(line)
      },
      run: async () => {
        results.push({ name: 'one', ok: false, detail: 'boom' })
      },
    })
    expect(process.exitCode).toBe(1)
    expect(lines).toEqual(['\nunit smoke: 0/1 checks passed', '    log: /tmp/unit.log'])
  })

  it('calls the failure hook once after the summary line when a check failed', async () => {
    const root = tempRoot()
    const results: CheckResult[] = []
    const sequence: string[] = []
    const exitCodeAtStart = process.exitCode
    let hookExitCode: string | null = null
    await runSmokeSuite({
      title: 'unit smoke',
      results,
      tempRoot: root,
      failLogLine: '    log: /tmp/unit.log',
      onFailure: () => {
        hookExitCode = String(process.exitCode)
        sequence.push('failure hook')
      },
      write: (line) => {
        sequence.push(line)
      },
      run: async () => {
        results.push({ name: 'one', ok: false, detail: 'boom' })
      },
    })
    expect(sequence).toEqual([
      `    temp dir kept for inspection: ${root}`,
      '\nunit smoke: 0/1 checks passed',
      '    log: /tmp/unit.log',
      'failure hook',
    ])
    expect(hookExitCode).toBe(String(exitCodeAtStart))
    expect(process.exitCode).toBe(1)
    expect(existsSync(root)).toBe(true)
  })

  it('does not call the failure hook when every check passed', async () => {
    const root = tempRoot()
    const results: CheckResult[] = []
    const lines: string[] = []
    const onFailure = vi.fn()
    const exitCodeAtStart = process.exitCode
    await runSmokeSuite({
      title: 'unit smoke',
      results,
      tempRoot: root,
      onFailure,
      write: (line) => {
        lines.push(line)
      },
      run: async () => {
        results.push({ name: 'one', ok: true, detail: '' })
      },
    })
    expect(onFailure).not.toHaveBeenCalled()
    expect(existsSync(root)).toBe(false)
    expect(process.exitCode).toBe(exitCodeAtStart)
    expect(lines).toEqual(['\nunit smoke: 1/1 checks passed'])
  })

  it('keeps the exit code and the other lines intact when the failure hook rejects', async () => {
    const root = tempRoot()
    const results: CheckResult[] = []
    const lines: string[] = []
    await runSmokeSuite({
      title: 'unit smoke',
      results,
      tempRoot: root,
      failLogLine: '    log: /tmp/unit.log',
      onFailure: async () => {
        throw new Error('failure hook exploded')
      },
      write: (line) => {
        lines.push(line)
      },
      run: async () => {
        results.push({ name: 'one', ok: false, detail: 'boom' })
      },
    })
    expect(process.exitCode).toBe(1)
    expect(lines).toEqual([
      `    temp dir kept for inspection: ${root}`,
      '\nunit smoke: 0/1 checks passed',
      '    log: /tmp/unit.log',
      '  FAIL  failure hook — failure hook exploded',
    ])
  })
})
