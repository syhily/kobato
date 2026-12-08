import { errorMessage, fail, fetchManual, runCommand } from '@kobato/pack/instance/process'
import process from 'node:process'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('instance/process — fail', () => {
  it('throws instead of exiting so finally blocks and stop ledgers still run', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit')
    })
    expect(() => fail('the release archive is missing')).toThrow('the release archive is missing')
    expect(exit).not.toHaveBeenCalled()
  })
})

describe('instance/process — fetchManual', () => {
  it('creates a default 5s timeout signal when init.signal is absent', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))

    const res = await fetchManual('https://kobato.test/')

    expect(res.status).toBe(200)
    expect(fetchSpy.mock.calls.at(0)?.[0]).toBe('https://kobato.test/')
    expect(timeoutSpy).toHaveBeenCalledExactlyOnceWith(5_000)
    expect(fetchSpy.mock.calls.at(0)?.[1]?.signal).toBe(timeoutSpy.mock.results.at(0)?.value)
  })

  it('honors an explicit timeoutMs instead of the default', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))

    await fetchManual('https://kobato.test/', {}, 2_000)

    expect(timeoutSpy).toHaveBeenCalledExactlyOnceWith(2_000)
    expect(fetchSpy.mock.calls.at(0)?.[1]?.signal).toBe(timeoutSpy.mock.results.at(0)?.value)
  })

  it('keeps an explicit init.signal instead of creating a timeout', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))
    const controller = new AbortController()

    await fetchManual('https://kobato.test/', { signal: controller.signal })

    expect(timeoutSpy).not.toHaveBeenCalled()
    expect(fetchSpy.mock.calls.at(0)?.[1]?.signal).toBe(controller.signal)
  })

  it('creates no signal at all when timeoutMs is null', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))

    await fetchManual('https://kobato.test/', {}, null)

    expect(timeoutSpy).not.toHaveBeenCalled()
    expect(fetchSpy.mock.calls.at(0)?.[1]?.signal).toBeUndefined()
  })

  it('defaults redirect to manual and lets an explicit mode win', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))

    await fetchManual('https://kobato.test/one')
    await fetchManual('https://kobato.test/two', { redirect: 'follow' })

    expect(fetchSpy.mock.calls.at(0)?.[1]?.redirect).toBe('manual')
    expect(fetchSpy.mock.calls.at(1)?.[1]?.redirect).toBe('follow')
  })

  it('passes the rest of init through to fetch untouched', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))

    await fetchManual('https://kobato.test/webmention', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'source=a&target=b',
    })

    const init = fetchSpy.mock.calls.at(0)?.[1]
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('content-type')).toBe('application/x-www-form-urlencoded')
    expect(init?.body).toBe('source=a&target=b')
    expect(init?.redirect).toBe('manual')
  })
})

describe('instance/process — runCommand', () => {
  it('captures stdout and stderr and answers a zero status for a successful command', () => {
    const outcome = runCommand(process.execPath, ['-e', 'console.log("out"); console.error("err")'], { capture: true })

    expect(outcome.status).toBe(0)
    expect(outcome.stdout).toBe('out\n')
    expect(outcome.stderr).toBe('err\n')
  })

  it('throws with the command, args, exit code, and the output tail when the command exits non-zero', () => {
    expect(() =>
      runCommand(process.execPath, ['-e', 'console.error("boom"); process.exit(3)'], { capture: true }),
    ).toThrow(`${process.execPath} -e console.error("boom"); process.exit(3) exited 3:\nboom`)
  })

  it('returns the outcome without throwing under allowFailure, for exits and for spawn failures', () => {
    const exited = runCommand(process.execPath, ['-e', 'process.exit(7)'], { capture: true, allowFailure: true })
    expect(exited.status).toBe(7)

    const missing = runCommand('kobato-no-such-binary', ['--flag'], { capture: true, allowFailure: true })
    expect(missing.status).toBeNull()
    expect(missing.stderr).toContain('ENOENT')
  })

  it('throws a spawn failure without args when the command cannot run at all', () => {
    const failure = (): void => {
      runCommand('kobato-no-such-binary', ['--secret-value'], { capture: true })
    }
    expect(failure).toThrow('kobato-no-such-binary failed to run:')
    try {
      failure()
      expect.unreachable('the spawn failure must throw')
    } catch (error) {
      expect(errorMessage(error)).not.toContain('--secret-value')
    }
  })

  it('joins stdout and stderr with a newline in the failure evidence', () => {
    expect(() =>
      runCommand(process.execPath, ['-e', 'console.log("out"); console.error("err"); process.exit(4)'], {
        capture: true,
      }),
    ).toThrow('exited 4:\nout\n\nerr')
  })

  it('caps the failure evidence at 30 lines by default and prints everything with failureTailLines', () => {
    const script = 'for (let i = 1; i <= 40; i += 1) console.log(`line-${i}`); process.exit(5)'
    const noisy = (): void => {
      runCommand(process.execPath, ['-e', script], { capture: true })
    }
    try {
      noisy()
      expect.unreachable('the noisy command must throw')
    } catch (error) {
      const message = errorMessage(error)
      expect(message).toContain('exited 5:')
      const outputLines = message.split('\n').slice(1)
      expect(outputLines).toHaveLength(30)
      expect(outputLines[0]).toBe('line-11')
      expect(outputLines[29]).toBe('line-40')
    }

    try {
      runCommand(process.execPath, ['-e', script], { capture: true, failureTailLines: Infinity })
      expect.unreachable('the noisy command must throw')
    } catch (error) {
      const message = errorMessage(error)
      const outputLines = message.split('\n').slice(1)
      expect(outputLines).toHaveLength(40)
      expect(outputLines[0]).toBe('line-1')
      expect(outputLines[39]).toBe('line-40')
    }
  })

  it('raises the capture buffer with maxBufferBytes when asked', () => {
    const fourMiB = 4 * 1024 * 1024
    const oversized = ['-e', `console.log("x".repeat(${fourMiB}))`]

    expect(() => runCommand(process.execPath, oversized, { capture: true, maxBufferBytes: 1024 })).toThrow()

    const outcome = runCommand(process.execPath, oversized, {
      capture: true,
      maxBufferBytes: 16 * 1024 * 1024,
    })
    expect(outcome.status).toBe(0)
    expect(outcome.stdout.length).toBe(fourMiB + 1)
  })

  it('fails a command that outlives its timeout, like every wrapper did through the spawn-error path', () => {
    expect(() =>
      runCommand(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { capture: true, timeoutMs: 300 }),
    ).toThrow(/failed to run:.*ETIMEDOUT/)
  })

  it('feeds input on stdin and inherits stdio when neither capture nor input is asked for', () => {
    const piped = runCommand(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], {
      capture: true,
      input: 'hello stdin',
    })
    expect(piped.stdout).toBe('hello stdin')

    const inherited = runCommand(process.execPath, ['-e', 'process.exit(0)'])
    expect(inherited.status).toBe(0)
    expect(inherited.stdout).toBe('')
  })
})
