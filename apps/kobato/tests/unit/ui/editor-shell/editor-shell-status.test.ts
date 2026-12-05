import { describe, expect, it } from 'vitest'

import type { EditorShellStatus } from '@/ui/editor-shell/editor-shell-types'

import { errorMessageOf, reduceStatus } from '@/ui/editor-shell/editor-shell-status'

const saved: EditorShellStatus = { kind: 'saved', at: new Date('2026-07-10T00:00:00.000Z') }

describe('editor-shell-status — reduceStatus', () => {
  it('a success never downgrades a warning', () => {
    const warning: EditorShellStatus = { kind: 'warning', message: 'w' }
    expect(reduceStatus(warning, saved)).toBe(warning)
  })

  it('a success never downgrades a conflict', () => {
    const conflict: EditorShellStatus = { kind: 'conflict', expectedToken: 'tok' }
    expect(reduceStatus(conflict, saved)).toBe(conflict)
  })

  it('a success replaces every other previous state', () => {
    expect(reduceStatus({ kind: 'idle' }, saved)).toEqual(saved)
    expect(reduceStatus({ kind: 'saving' }, saved)).toEqual(saved)
    expect(reduceStatus({ kind: 'error', message: 'e' }, saved)).toEqual(saved)
    expect(reduceStatus({ kind: 'info', message: 'i' }, saved)).toEqual(saved)
    const stale: EditorShellStatus = { kind: 'saved', at: new Date('2026-07-09T00:00:00.000Z') }
    expect(reduceStatus(stale, saved)).toBe(saved)
  })

  it('a non-success status always wins', () => {
    expect(reduceStatus(saved, { kind: 'saving' })).toEqual({ kind: 'saving' })
    expect(reduceStatus({ kind: 'warning', message: 'w' }, { kind: 'error', message: 'e' })).toEqual({
      kind: 'error',
      message: 'e',
    })
    expect(reduceStatus(saved, { kind: 'conflict', expectedToken: 'tok' })).toEqual({
      kind: 'conflict',
      expectedToken: 'tok',
    })
  })
})

describe('editor-shell-status — errorMessageOf', () => {
  it('keeps an Error rejection message', () => {
    expect(errorMessageOf(new Error('boom'), 'fallback')).toBe('boom')
  })

  it('falls back on a non-Error rejection', () => {
    expect(errorMessageOf('boom-string', 'fallback')).toBe('fallback')
    expect(errorMessageOf(undefined, 'fallback')).toBe('fallback')
  })
})
