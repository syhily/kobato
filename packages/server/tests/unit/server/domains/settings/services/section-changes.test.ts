import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  __clearSectionChangeHandlersForTests,
  registerSectionChangeHandler,
  runAllSectionChangeHandlers,
  sectionChangeHandler,
} from '../../../../../../src/domains/settings/services/section-changes'

describe('server/domains/settings/services/section-changes', () => {
  beforeEach(() => {
    __clearSectionChangeHandlersForTests()
  })

  it('is empty before registration (no import-time side effects)', () => {
    expect(sectionChangeHandler('backup')).toBeUndefined()
  })

  it('returns a registered handler per section', () => {
    const handler = vi.fn()
    registerSectionChangeHandler('backup', handler)

    expect(sectionChangeHandler('backup')).toBe(handler)
    expect(sectionChangeHandler('limits')).toBeUndefined()
  })

  it('re-registration replaces the handler', async () => {
    const first = vi.fn()
    const second = vi.fn()
    registerSectionChangeHandler('mail', first)
    registerSectionChangeHandler('mail', second)

    await sectionChangeHandler('mail')?.()
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('clears all registrations (the test seam)', () => {
    registerSectionChangeHandler('backup', vi.fn())
    registerSectionChangeHandler('limits', vi.fn())
    __clearSectionChangeHandlersForTests()

    expect(sectionChangeHandler('backup')).toBeUndefined()
    expect(sectionChangeHandler('limits')).toBeUndefined()
  })

  it('runs each distinct handler once, in registration order', async () => {
    const order: string[] = []
    const reclaim = vi.fn(() => {
      order.push('reclaim')
    })
    const reschedule = vi.fn(() => {
      order.push('reschedule')
    })
    registerSectionChangeHandler('general', reclaim)
    registerSectionChangeHandler('content', reclaim)
    registerSectionChangeHandler('assets', reclaim)
    registerSectionChangeHandler('sidebar', reclaim)
    registerSectionChangeHandler('fonts', reclaim)
    registerSectionChangeHandler('backup', reschedule)

    await runAllSectionChangeHandlers()

    expect(order).toEqual(['reclaim', 'reschedule'])
    expect(reclaim).toHaveBeenCalledOnce()
    expect(reschedule).toHaveBeenCalledOnce()
  })

  it('runs the later handlers when one rejects and surfaces the failure', async () => {
    const failing = vi.fn(() => Promise.reject(new Error('boom')))
    const later = vi.fn()
    registerSectionChangeHandler('mail', failing)
    registerSectionChangeHandler('backup', later)

    await expect(runAllSectionChangeHandlers()).rejects.toThrow('boom')
    expect(failing).toHaveBeenCalledOnce()
    expect(later).toHaveBeenCalledOnce()
  })
})
