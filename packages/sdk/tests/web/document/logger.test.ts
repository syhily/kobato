import { beforeEach, describe, expect, it, vi } from 'vitest'

import { configureLogger, getLogger, logger } from '../../../src/document/logger'

interface MockChildLogger {
  level: string
  debug: ReturnType<typeof vi.fn>
  info: ReturnType<typeof vi.fn>
  warn: ReturnType<typeof vi.fn>
  error: ReturnType<typeof vi.fn>
}

const { captured, rootMock } = vi.hoisted(() => {
  const captured: MockChildLogger[] = []
  const childMock = vi.fn<() => MockChildLogger>(() => {
    const child: MockChildLogger = {
      level: 'info',
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    }
    captured.push(child)
    return child
  })
  return { captured, rootMock: { child: childMock } }
})

vi.mock('pino', () => ({ default: vi.fn(() => rootMock) }))

describe('client logger', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    captured.length = 0
  })

  it('logs at every level with context', () => {
    expect(() => {
      logger.debug('debug message', { foo: 'bar' })
      logger.info('info message', { baz: 1 })
      logger.warn('warn message')
      logger.error('error message')
    }).not.toThrow()
  })

  it('creates a child logger that merges base context', () => {
    const child = logger.child({ requestId: 'abc' })
    expect(() => child.info('child log')).not.toThrow()
  })

  it('creates a scoped logger via getLogger', () => {
    const scoped = getLogger('auth')
    expect(() => scoped.warn('scoped warning')).not.toThrow()
  })

  it('re-levels children created before configureLogger and levels children created after at the configured level', () => {
    logger.child({ requestId: 'early' })
    configureLogger('debug')
    const early = captured[0]!
    expect(early.level).toBe('debug')

    logger.child({ requestId: 'late' })
    const late = captured[1]!
    expect(late.level).toBe('debug')

    configureLogger('info')
    expect(early.level).toBe('info')
    expect(late.level).toBe('info')
  })
})
