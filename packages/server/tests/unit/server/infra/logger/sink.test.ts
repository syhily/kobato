import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'

import { logger, root } from '../../../../../src/infra/logger'
import {
  __resetLogSinkForTests,
  clearLogSink,
  pushLogLine,
  setLogSink,
  type LogSink,
} from '../../../../../src/infra/logger/sink'

const originalRootLevel = root.level

let stdoutSpy: MockInstance<typeof process.stdout.write> | undefined
let stdoutLines: string[] = []

beforeEach(() => {
  __resetLogSinkForTests()
  root.level = 'debug'
  stdoutLines = []
  stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: unknown) => {
    stdoutLines.push(String(chunk))
    return true
  }) as typeof process.stdout.write)
})

afterEach(() => {
  vi.useRealTimers()
  __resetLogSinkForTests()
  root.level = originalRootLevel
  stdoutSpy?.mockRestore()
  stdoutSpy = undefined
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

function stdoutText(): string {
  return stdoutLines.join('')
}

describe('log sink slot', () => {
  it('installs once into the empty process-wide slot', () => {
    const firstPush = vi.fn()
    const secondPush = vi.fn()
    const first: LogSink = { push: firstPush }
    const second: LogSink = { push: secondPush }

    expect(setLogSink(first)).toBe(true)
    expect(setLogSink(second)).toBe(false)

    expect(clearLogSink(second)).toBe(false)
    expect(clearLogSink(first)).toBe(true)
    expect(setLogSink(second)).toBe(true)
  })

  it('installs and forwards in a production build — there is no build gate', () => {
    vi.stubEnv('DEV', unsafeCast<never>(false))
    vi.stubEnv('PROD', unsafeCast<never>(true))
    const sinkPush58 = vi.fn()
    const sink: LogSink = { push: sinkPush58 }

    expect(setLogSink(sink)).toBe(true)
    pushLogLine('{"level":"info","msg":"production"}\n')

    expect(sinkPush58).toHaveBeenCalledOnce()
    expect(sinkPush58).toHaveBeenCalledWith('{"level":"info","msg":"production"}\n')
  })

  it('does nothing when no sink is installed', () => {
    expect(() => pushLogLine('{"level":"info"}\n')).not.toThrow()
    expect(stdoutText()).toBe('')
  })

  it('drops direct re-entrant pushLogLine calls', () => {
    const received: string[] = []
    setLogSink({
      push: (line) => {
        received.push(line)
        pushLogLine('nested')
      },
    })

    pushLogLine('outer')

    expect(received).toEqual(['outer'])
  })
})

describe('logger writable forwarding', () => {
  it('writes the identical serialized line to stdout and to the sink', () => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00.000Z'), toFake: ['Date'] })

    logger.info('sink parity', { requestId: 'req-1' })
    const before = stdoutText()
    expect(before).not.toBe('')

    stdoutLines = []
    const sinkPush96 = vi.fn()
    const sink: LogSink = { push: sinkPush96 }
    expect(setLogSink(sink)).toBe(true)

    logger.info('sink parity', { requestId: 'req-1' })
    const after = stdoutText()

    expect(after).toBe(before)
    expect(sinkPush96).toHaveBeenCalledTimes(1)
    expect(sinkPush96).toHaveBeenCalledWith(after)
  })

  it('isolates a throwing sink from stdout and the logger caller', () => {
    const explodingPush = vi.fn(() => {
      throw new Error('sink exploded')
    })
    const sink: LogSink = { push: explodingPush }
    expect(setLogSink(sink)).toBe(true)

    expect(() => logger.warn('still logged', { scope: 'sink-test' })).not.toThrow()
    expect(stdoutText()).toContain('"msg":"still logged"')

    expect(() => logger.warn('logged again')).not.toThrow()
    expect(explodingPush).toHaveBeenCalledTimes(2)
    expect(stdoutText()).toContain('"msg":"logged again"')
  })

  it('drops re-entrant lines without recursing', () => {
    const received: string[] = []
    const sink: LogSink = {
      push: (line) => {
        received.push(line)
        logger.info('re-entrant')
      },
    }
    expect(setLogSink(sink)).toBe(true)

    expect(() => logger.info('outer')).not.toThrow()

    expect(received).toHaveLength(1)
    expect(received[0]).toContain('"msg":"outer"')
    expect(stdoutText().match(/"msg":"re-entrant"/g)).toHaveLength(1)

    logger.info('after re-entry')
    expect(received).toHaveLength(2)
    expect(received[1]).toContain('"msg":"after re-entry"')
  })
})
