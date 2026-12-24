import { describe, expect, it } from 'vitest'

import { DomainError } from '../../../../src/infra/http/errors'
import { computeNextRun } from '../../../../src/infra/job-timing'

describe('infra/job-timing — computeNextRun', () => {
  const timeZone = 'Asia/Shanghai'

  it('computes next daily run when target is later today', () => {
    const now = new Date('2024-01-15T10:00:00+08:00')
    const next = computeNextRun({ frequency: 'daily', hour: 14, minute: 30 }, timeZone, now)
    expect(next.toISOString()).toBe('2024-01-15T14:30:00.000+08:00')
  })

  it('computes next daily run when target has passed today', () => {
    const now = new Date('2024-01-15T16:00:00+08:00')
    const next = computeNextRun({ frequency: 'daily', hour: 14, minute: 30 }, timeZone, now)
    expect(next.toISOString()).toBe('2024-01-16T14:30:00.000+08:00')
  })

  it('computes next weekly run on same day when time has not passed', () => {
    const now = new Date('2024-01-15T10:00:00+08:00')
    const next = computeNextRun({ frequency: 'weekly', hour: 14, minute: 0, dayOfWeek: 1 }, timeZone, now)
    expect(next.toISOString()).toBe('2024-01-15T14:00:00.000+08:00')
  })

  it('computes next weekly run on same day when time has passed', () => {
    const now = new Date('2024-01-15T16:00:00+08:00')
    const next = computeNextRun({ frequency: 'weekly', hour: 14, minute: 0, dayOfWeek: 1 }, timeZone, now)
    expect(next.toISOString()).toBe('2024-01-22T14:00:00.000+08:00')
  })

  it('computes next weekly run for a different day', () => {
    const now = new Date('2024-01-15T10:00:00+08:00')
    const next = computeNextRun({ frequency: 'weekly', hour: 3, minute: 0, dayOfWeek: 3 }, timeZone, now)
    expect(next.toISOString()).toBe('2024-01-17T03:00:00.000+08:00')
  })

  it('computes next monthly run on same day when time has not passed', () => {
    const now = new Date('2024-01-15T10:00:00+08:00')
    const next = computeNextRun({ frequency: 'monthly', hour: 14, minute: 0, dayOfMonth: 15 }, timeZone, now)
    expect(next.toISOString()).toBe('2024-01-15T14:00:00.000+08:00')
  })

  it('computes next monthly run on same day when time has passed', () => {
    const now = new Date('2024-01-15T16:00:00+08:00')
    const next = computeNextRun({ frequency: 'monthly', hour: 14, minute: 0, dayOfMonth: 15 }, timeZone, now)
    expect(next.toISOString()).toBe('2024-02-15T14:00:00.000+08:00')
  })

  it('computes next monthly run for a different day in the same month', () => {
    const now = new Date('2024-01-10T10:00:00+08:00')
    const next = computeNextRun({ frequency: 'monthly', hour: 3, minute: 30, dayOfMonth: 20 }, timeZone, now)
    expect(next.toISOString()).toBe('2024-01-20T03:30:00.000+08:00')
  })

  it('handles Sunday as dayOfWeek 7', () => {
    const now = new Date('2024-01-15T10:00:00+08:00')
    const next = computeNextRun({ frequency: 'weekly', hour: 3, minute: 0, dayOfWeek: 7 }, timeZone, now)
    expect(next.toISOString()).toBe('2024-01-21T03:00:00.000+08:00')
  })

  it('throws when weekly schedule lacks dayOfWeek', () => {
    const now = new Date('2024-01-15T10:00:00+08:00')
    expect(() => computeNextRun({ frequency: 'weekly', hour: 3, minute: 0 }, timeZone, now)).toThrow(DomainError)
  })

  it('throws when weekly dayOfWeek is out of range', () => {
    const now = new Date('2024-01-15T10:00:00+08:00')
    expect(() => computeNextRun({ frequency: 'weekly', hour: 3, minute: 0, dayOfWeek: 0 }, timeZone, now)).toThrow(
      DomainError,
    )
    expect(() => computeNextRun({ frequency: 'weekly', hour: 3, minute: 0, dayOfWeek: 8 }, timeZone, now)).toThrow(
      DomainError,
    )
  })

  it('throws when monthly schedule lacks dayOfMonth', () => {
    const now = new Date('2024-01-15T10:00:00+08:00')
    expect(() => computeNextRun({ frequency: 'monthly', hour: 3, minute: 0 }, timeZone, now)).toThrow(DomainError)
  })

  it('throws when monthly dayOfMonth is out of range', () => {
    const now = new Date('2024-01-15T10:00:00+08:00')
    expect(() => computeNextRun({ frequency: 'monthly', hour: 3, minute: 0, dayOfMonth: 0 }, timeZone, now)).toThrow(
      DomainError,
    )
    expect(() => computeNextRun({ frequency: 'monthly', hour: 3, minute: 0, dayOfMonth: 32 }, timeZone, now)).toThrow(
      DomainError,
    )
  })

  it('ignores day fields for daily schedule', () => {
    const now = new Date('2024-01-15T10:00:00+08:00')
    const next = computeNextRun(
      { frequency: 'daily', hour: 14, minute: 30, dayOfWeek: 99, dayOfMonth: 99 },
      timeZone,
      now,
    )
    expect(next.toISOString()).toBe('2024-01-15T14:30:00.000+08:00')
  })
})
