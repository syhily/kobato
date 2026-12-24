import { boxLog } from '@kobato/server/infra/logger/box-console'
import { assertString } from '@kobato/server/tests/utils/assert'
import { describe, expect, it, vi } from 'vitest'

describe('infra/logger/box-console — boxLog', () => {
  it('prints a single-line box in double style by default', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    boxLog('hello')
    const out = assertString(spy.mock.calls[0]![0])
    expect(out).toContain('╗')
    expect(out).toContain('hello')
    spy.mockRestore()
  })

  it('prints a multi-line box with padding', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    boxLog(['line one', 'line two'])
    const out = assertString(spy.mock.calls[0]![0])
    expect(out).toContain('line one')
    expect(out).toContain('line two')
    expect(out.split('\n').length).toBeGreaterThanOrEqual(4)
    spy.mockRestore()
  })

  it('supports single / round / bold styles', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    for (const style of ['single', 'round', 'bold'] as const) {
      boxLog('x', { style })
      const out = assertString(spy.mock.calls.at(-1)![0])
      expect(out).toMatch(/[┌╭┏]/)
    }
    spy.mockRestore()
  })

  it('renders the title in the top border when supplied', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    boxLog('body', { title: 'INFO' })
    const out = assertString(spy.mock.calls[0]![0])
    expect(out).toContain('INFO')
    spy.mockRestore()
  })

  it('right-aligns content when align: right', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    boxLog(['short', 'a much longer line'], { align: 'right' })
    const out = assertString(spy.mock.calls[0]![0])
    const rows = out.split('\n')
    const shortRow = rows[1]!
    const longRow = rows[2]!
    expect(shortRow.indexOf('short')).toBeGreaterThan(longRow.indexOf('a much longer line'))
    spy.mockRestore()
  })

  it('center-aligns content when align: center', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    boxLog(['short', 'a much longer line'], { align: 'center' })
    const out = assertString(spy.mock.calls[0]![0])
    const rows = out.split('\n')
    const shortRow = rows[1]!
    const longRow = rows[2]!
    expect(shortRow.indexOf('short')).toBeGreaterThan(longRow.indexOf('a much longer line'))
    spy.mockRestore()
  })
})
