import { fail, fetchManual } from '@kobato/pack/instance/process'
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
