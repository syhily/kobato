import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'

import { ORPCError } from '@orpc/server'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { makeRenderMath, resolveMathError } = await import('@/ui/editor/render-math')

const RENDER_FAILED: ErrorMessageDescriptor = {
  messageKey: 'admin.editor.math.renderFailed',
}

describe('ui/admin/editor/render-math — descriptor resolution', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('resolves the wire descriptor through the caller locale', async () => {
    installStubKobato({ 'admin.renders.math': () => ({ mathml: '', error: RENDER_FAILED }) })
    const resolveError = vi.fn(() => '无法渲染公式')
    const renderMath = makeRenderMath(resolveError)

    const result = renderMath({ tex: 'x^2', display: false })
    await vi.advanceTimersByTimeAsync(200)

    await expect(result).resolves.toEqual({ error: '无法渲染公式' })
    expect(resolveError).toHaveBeenCalledWith(RENDER_FAILED)
  })

  it('surfaces a rejected render as its error message', async () => {
    const descriptor: ErrorMessageDescriptor = { messageKey: 'error.api.internal' }
    installStubKobato({
      'admin.renders.math': () => {
        throw new ORPCError('INTERNAL_SERVER_ERROR', { message: 'boom', data: { descriptor } })
      },
    })
    const renderMath = makeRenderMath(() => 'unused')

    const result = renderMath({ tex: 'x^2', display: false })
    await vi.advanceTimersByTimeAsync(200)

    await expect(result).resolves.toEqual({ error: 'boom' })
  })
})

describe('ui/admin/editor/render-math — resolveMathError', () => {
  it('returns the locale-resolved sentence for a known key', () => {
    expect(resolveMathError(RENDER_FAILED, () => 'Could not render the formula')).toBe('Could not render the formula')
  })

  it('delegates messageKey and params to the localizer without wire fallback text', () => {
    const calls: [string, unknown][] = []
    const localizeMessage = (value: string, params?: unknown) => {
      calls.push([value, params])
      return '本地化消息'
    }
    expect(
      resolveMathError({ messageKey: 'error.api.rawMessage', params: { message: 'raw detail' } }, localizeMessage),
    ).toBe('本地化消息')
    expect(calls).toEqual([['error.api.rawMessage', { message: 'raw detail' }]])
  })
})
