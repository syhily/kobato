import type { UploadTicket } from '@kobato/sdk/browser/resumable-upload'
import type { StoredUploadRecord } from '@kobato/sdk/browser/resumable-upload-model'
import type { UseResumableUploadResult } from '@kobato/sdk/browser/use-resumable-upload'

import { createResumableUpload, listPendingResumableUploads } from '@kobato/sdk/browser/resumable-upload'
import { useResumableUpload } from '@kobato/sdk/browser/use-resumable-upload'
import { renderHookValue } from '@kobato/sdk/tests/utils/hook'
import {
  flush,
  headHeaders,
  HOUR_MS,
  makeFile,
  setupResumableUploadTest,
} from '@kobato/sdk/tests/utils/resumable-upload-harness'
import { FakeHttpStack, installTusFakes } from '@kobato/sdk/tests/utils/tus-fakes'
import { act, render } from '@testing-library/react'
import { StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'

const KEY = 'hook-surface-key'

function makeTicket(id: string): UploadTicket {
  return {
    id,
    uploadUrl: `${location.origin}/rpc/tus/admin/${id}`,
    chunkSize: 64,
    expiresAt: new Date(Date.now() + HOUR_MS).toISOString(),
  }
}

interface HarnessOptions {
  scope?: 'admin' | 'account-setup'
  key?: string
  fallbackErrorMessage?: string
}

function hookOptions(options: HarnessOptions = {}) {
  return {
    scope: options.scope ?? ('admin' as const),
    kind: 'image',
    resumeKey: options.key ?? KEY,
    intent: { target: 'og' },
    create: async () => makeTicket('00000000-0000-4000-8000-000000000020'),
    complete: async () => 'completed',
    fallbackErrorMessage: options.fallbackErrorMessage ?? 'Upload failed',
  }
}

setupResumableUploadTest({ clearLocalStorage: true, restoreMocks: true })

describe('useResumableUpload', () => {
  it('returns a null state and no pending records during the server render', () => {
    const rendered = renderHookValue(() => useResumableUpload(hookOptions()))
    expect(rendered.state).toBeNull()
    expect(rendered.pending).toEqual([])
    expect(typeof rendered.start).toBe('function')
    expect(typeof rendered.retry).toBe('function')
    expect(typeof rendered.discard).toBe('function')
  })

  it('keeps the state null on the first client render and reads pending after hydration', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const seeder = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: KEY, intent: { target: 'og' } },
      create: async () => makeTicket('00000000-0000-4000-8000-000000000010'),
      complete: async () => 'completed',
    })
    void seeder.start(makeFile())
    await flush()

    const latest: { current: UseResumableUploadResult<unknown> | null } = { current: null }
    function Harness() {
      latest.current = useResumableUpload(hookOptions())
      return null
    }
    render(<Harness />)
    await act(async () => {
      await flush()
    })

    expect(latest.current?.state).toBeNull()
    expect(latest.current?.pending).toHaveLength(1)
    expect(latest.current?.pending[0]?.ticket.id).toBe('00000000-0000-4000-8000-000000000010')
  })

  it('starts through the controller, resumes the seeded record and exposes state transitions', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    let createCalls = 0
    const seeder = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: KEY, intent: { target: 'og' } },
      create: async () => {
        createCalls += 1
        return makeTicket('00000000-0000-4000-8000-000000000010')
      },
      complete: async () => 'completed',
    })
    void seeder.start(makeFile())
    await flush()

    const latest: { current: UseResumableUploadResult<unknown> | null } = { current: null }
    function Harness() {
      latest.current = useResumableUpload(hookOptions())
      return null
    }
    render(<Harness />)
    await act(async () => {
      await flush()
    })

    await act(async () => {
      latest.current?.start(makeFile('photo.jpg', 10)).catch(() => undefined)
      await flush()
    })
    expect(createCalls).toBe(1)
    expect(latest.current?.state?.phase).toBe('preparing')

    await act(async () => {
      stack.last?.respond({
        status: 200,
        headers: {
          'Upload-Offset': '0',
          'Upload-Length': '10',
          'Upload-Expires': new Date(Date.now() + HOUR_MS).toISOString(),
        },
      })
      await flush()
    })
    expect(latest.current?.state?.phase).toBe('uploading')

    await act(async () => {
      await latest.current?.pause()
    })
    expect(latest.current?.state?.phase).toBe('paused')

    await act(async () => {
      await latest.current?.resume()
      await flush()
    })
    expect(latest.current?.state?.phase).toBe('preparing')
    const head = stack.last
    await act(async () => {
      head?.respond({
        status: 200,
        headers: {
          'Upload-Offset': '0',
          'Upload-Length': '10',
          'Upload-Expires': new Date(Date.now() + HOUR_MS).toISOString(),
        },
      })
      await flush()
    })
    expect(latest.current?.state?.phase).toBe('uploading')

    await act(async () => {
      const cancelled = latest.current?.cancel()
      await flush()
      stack.ofMethod('DELETE')[0]?.respond({ status: 204, headers: {} })
      await cancelled
      await flush()
    })
    expect(latest.current?.state?.phase).toBe('cancelled')
    expect(latest.current?.retry).toBeInstanceOf(Function)
  })

  it('disposes the controller on unmount so a later start is rejected', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)

    let latest: { current: UseResumableUploadResult<unknown> | null } = { current: null }
    function Harness() {
      latest.current = useResumableUpload(hookOptions())
      return null
    }
    const { unmount } = render(<Harness />)
    await act(async () => {
      await flush()
    })

    await act(async () => {
      latest.current?.start(makeFile()).catch(() => undefined)
      await flush()
    })
    expect(latest.current?.state?.phase).toBe('preparing')

    unmount()
    await act(async () => {
      await flush()
    })

    await expect(latest.current?.start(makeFile())).rejects.toThrow('the upload controller is disposed')
  })

  it('leaves a live controller that can start an upload after the StrictMode unmount and remount cycle', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    let createCalls = 0
    const latest: { current: UseResumableUploadResult<unknown> | null } = { current: null }
    function Harness() {
      latest.current = useResumableUpload({
        scope: 'admin',
        kind: 'image',
        resumeKey: KEY,
        intent: { target: 'og' },
        create: async () => {
          createCalls += 1
          return makeTicket('00000000-0000-4000-8000-000000000020')
        },
        complete: async () => 'completed',
        fallbackErrorMessage: 'Upload failed',
      })
      return null
    }
    render(
      <StrictMode>
        <Harness />
      </StrictMode>,
    )
    await act(async () => {
      await flush()
    })
    expect(createCalls).toBe(0)

    await act(async () => {
      latest.current?.start(makeFile('photo.jpg', 10)).catch(() => undefined)
      await flush()
    })
    expect(createCalls).toBe(1)
    expect(latest.current?.state?.phase).toBe('preparing')

    await act(async () => {
      stack.last?.respond({ status: 200, headers: headHeaders(0, 10) })
      await flush()
    })
    expect(latest.current?.state?.phase).toBe('uploading')

    await act(async () => {
      stack.last?.respond({ status: 204, headers: headHeaders(10, 10) })
      await flush()
    })
    expect(latest.current?.state?.phase).toBe('success')
  })

  it('discards a pending record even when its DELETE fails', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const seeder = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: KEY, intent: { target: 'og' } },
      create: async () => makeTicket('00000000-0000-4000-8000-000000000010'),
      complete: async () => 'completed',
    })
    void seeder.start(makeFile())
    await flush()

    const latest: { current: UseResumableUploadResult<unknown> | null } = { current: null }
    function Harness() {
      latest.current = useResumableUpload(hookOptions())
      return null
    }
    render(<Harness />)
    await act(async () => {
      await flush()
    })

    const pendingBefore = latest.current?.pending ?? []
    expect(pendingBefore).toHaveLength(1)

    const stubbed = vi.fn(async () => {
      throw new Error('delete failed')
    })
    vi.stubGlobal('fetch', stubbed)

    await act(async () => {
      await latest.current?.discard(pendingBefore[0] as StoredUploadRecord)
    })
    expect(stubbed).toHaveBeenCalledTimes(1)
    expect(latest.current?.pending).toHaveLength(0)
  })

  it('forwards onState and onCompleted through the controller, including after a completion retry', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(null, {
            status: 200,
            headers: {
              'Upload-Offset': '10',
              'Upload-Length': '10',
              'Upload-Expires': new Date(Date.now() + HOUR_MS).toISOString(),
            },
          }),
      ),
    )
    const phases: string[] = []
    const completions: unknown[] = []
    let completeCalls = 0

    const latest: { current: UseResumableUploadResult<unknown> | null } = { current: null }
    function Harness() {
      latest.current = useResumableUpload({
        scope: 'admin',
        kind: 'image',
        resumeKey: KEY,
        intent: { target: 'og' },
        create: async () => makeTicket('00000000-0000-4000-8000-000000000030'),
        complete: async () => {
          completeCalls += 1
          if (completeCalls === 1) {
            throw new Error('completion failed')
          }
          return 'completed'
        },
        onState: (state) => {
          phases.push(state.phase)
        },
        onCompleted: (output) => {
          completions.push(output)
        },
      })
      return null
    }
    render(<Harness />)
    await act(async () => {
      await flush()
    })

    await act(async () => {
      latest.current?.start(makeFile('photo.jpg', 10)).catch(() => undefined)
      await flush()
      stack.last?.respond({ status: 200, headers: headHeaders(0, 10) })
      await flush()
      stack.last?.respond({ status: 204, headers: headHeaders(10, 10) })
      await flush()
    })
    expect(completeCalls).toBe(1)
    expect(latest.current?.state?.phase).toBe('error')
    expect(latest.current?.state?.error?.resumable).toBe(true)
    expect(phases).toContain('error')

    await act(async () => {
      await latest.current?.retry()
      await flush()
    })
    expect(completeCalls).toBe(2)
    expect(completions).toEqual(['completed'])
    expect(latest.current?.state?.phase).toBe('success')
    expect(phases.at(-1)).toBe('success')
  })

  it('re-reads pending when the resume key changes', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const seeder = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: 'other-hook-key', intent: { target: 'og' } },
      create: async () => makeTicket('00000000-0000-4000-8000-000000000011'),
      complete: async () => 'completed',
    })
    void seeder.start(makeFile())
    await flush()

    const latest: { current: UseResumableUploadResult<unknown> | null } = { current: null }
    let optionsKey = 'hook-surface-key'
    function Harness() {
      latest.current = useResumableUpload(hookOptions({ key: optionsKey }))
      return null
    }
    const { rerender } = render(<Harness />)
    await act(async () => {
      await flush()
    })
    expect(latest.current?.pending).toHaveLength(0)

    optionsKey = 'other-hook-key'
    await act(async () => {
      rerender(<Harness />)
      await flush()
    })
    expect(latest.current?.pending).toHaveLength(1)
    expect(latest.current?.pending[0]?.ticket.id).toBe('00000000-0000-4000-8000-000000000011')
  })

  it('leaves the active run out of pending once uploadId is known on a resumed upload', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const seeder = createResumableUpload({
      scope: 'admin',
      kind: 'image',
      resume: { key: KEY, intent: { target: 'og' } },
      create: async () => makeTicket('00000000-0000-4000-8000-000000000010'),
      complete: async () => 'completed',
    })
    void seeder.start(makeFile('photo.jpg', 10))
    await flush()

    const latest: { current: UseResumableUploadResult<unknown> | null } = { current: null }
    function Harness() {
      latest.current = useResumableUpload(hookOptions())
      return null
    }
    render(<Harness />)
    await act(async () => {
      await flush()
    })
    expect(latest.current?.pending).toHaveLength(1)

    await act(async () => {
      latest.current?.start(makeFile('photo.jpg', 10)).catch(() => undefined)
      await flush()
    })
    expect(latest.current?.state?.uploadId).toBe('00000000-0000-4000-8000-000000000010')
    expect(latest.current?.pending).toHaveLength(0)
    expect(listPendingResumableUploads({ scope: 'admin', key: KEY })).toHaveLength(1)
  })

  it('keeps the record a live run created out of pending as uploadId changes', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)

    const latest: { current: UseResumableUploadResult<unknown> | null } = { current: null }
    function Harness() {
      latest.current = useResumableUpload(hookOptions())
      return null
    }
    render(<Harness />)
    await act(async () => {
      await flush()
    })
    expect(latest.current?.pending).toHaveLength(0)

    await act(async () => {
      latest.current?.start(makeFile('photo.jpg', 10)).catch(() => undefined)
      await flush()
    })
    expect(latest.current?.state?.uploadId).toBe('00000000-0000-4000-8000-000000000020')
    expect(listPendingResumableUploads({ scope: 'admin', key: KEY })).toHaveLength(1)
    expect(latest.current?.pending).toHaveLength(0)

    await act(async () => {
      stack.last?.respond({ status: 200, headers: headHeaders(0, 10) })
      await flush()
      stack.last?.respond({ status: 204, headers: headHeaders(10, 10) })
      await flush()
    })
    expect(latest.current?.state?.phase).toBe('success')
    expect(latest.current?.pending).toHaveLength(0)
    expect(listPendingResumableUploads({ scope: 'admin', key: KEY })).toHaveLength(0)
  })
})
