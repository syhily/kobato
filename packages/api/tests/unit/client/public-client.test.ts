import type { publicContract } from '@kobato/api/public-contract'
import type { RouterContractClient } from '@orpc/contract'

import { createKobatoPublicClient } from '@kobato/api/client/create-client'
import { describe, expect, expectTypeOf, it } from 'vitest'

interface CapturedCall {
  url: string
  method: string
  headers: Headers
}

function makeCapturingFetch(calls: CapturedCall[]): (url: string, init: RequestInit) => Promise<Response> {
  return async (url: string, init: RequestInit) => {
    calls.push({
      url,
      method: init.method ?? 'GET',
      headers: new Headers(init.headers),
    })
    return new Response(JSON.stringify({ json: { key: 'post:1', likes: 2 } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
}

describe('api/client/create-client — public headless client', () => {
  it('sends calls to the canonical /rpc/public/* transport URL through the custom fetch', async () => {
    const calls: CapturedCall[] = []
    const client = createKobatoPublicClient({
      url: 'https://headless.example.com/rpc',
      fetch: makeCapturingFetch(calls),
    })

    await client.content.home({ ifNoneMatch: undefined })

    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('https://headless.example.com/rpc/public/content/home')
    expect(calls[0]!.method).toBe('POST')
  })

  it('exposes only the public group — no account or admin surface (type-level)', () => {
    const client = createKobatoPublicClient({ url: 'https://headless.example.com/rpc', fetch: makeCapturingFetch([]) })

    expectTypeOf(client).toEqualTypeOf<RouterContractClient<typeof publicContract>>()
    expectTypeOf(client).not.toHaveProperty('account')
    expectTypeOf(client).not.toHaveProperty('admin')
  })

  it('reaches the promoted interaction procedures at the type level (ADR-0008 §2)', () => {
    const client = createKobatoPublicClient({ url: 'https://headless.example.com/rpc', fetch: makeCapturingFetch([]) })

    expectTypeOf(client.likes.increase).toBeFunction()
    expectTypeOf(client.likes.decrease).toBeFunction()
    expectTypeOf(client.likes.validate).toBeFunction()
    expectTypeOf(client.friends.submit).toBeFunction()
    expectTypeOf(client.notifications.list).toBeFunction()
    expectTypeOf(client.notifications.unreadCount).toBeFunction()
    expectTypeOf(client.notifications.markRead).toBeFunction()
    expectTypeOf(client.notifications.markUnread).toBeFunction()
    expectTypeOf(client.notifications.thread).toBeFunction()
    expectTypeOf(client.notifications.reply).toBeFunction()
    expectTypeOf(client.newsletter.subscribe).toBeFunction()
    expectTypeOf(client.newsletter.confirm).toBeFunction()
    expectTypeOf(client.newsletter.unsubscribe).toBeFunction()
    expectTypeOf(client.comments.updateOwn).toBeFunction()
    expectTypeOf(client.comments.requestDeleteOwn).toBeFunction()
    expectTypeOf(client.comments.cancelDeleteOwn).toBeFunction()
    expectTypeOf(client).not.toHaveProperty('account')
    expectTypeOf(client).not.toHaveProperty('admin')
  })

  it('keeps getHeaders on the shared transport — headers reach the outgoing request', async () => {
    const calls: CapturedCall[] = []
    const client = createKobatoPublicClient({
      url: 'https://headless.example.com/rpc',
      fetch: makeCapturingFetch(calls),
      getHeaders: () => ({ 'X-CSRF-Token': 'headless-token' }),
    })

    await client.content.home({ ifNoneMatch: undefined })

    expect(calls[0]!.headers.get('x-csrf-token')).toBe('headless-token')
  })
})
