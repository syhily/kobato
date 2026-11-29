import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { type StubKobato } from '@kobato/api/tests/utils/stub-kobato'
import { RouterContextProvider } from 'react-router'

import type { SayakaRequestContext } from '@/server/request-context'

import { createSayakaRequestContext, sayakaRequestContext } from '@/server/request-context'

export const STUB_ANALYTICS_EVENT_ID = '11111111-2222-4333-8444-555555555555'

export function makeSayakaLoaderArgs(input: { stub: StubKobato; request: Request; params: Record<string, string> }): {
  args: unknown
  ctx: SayakaRequestContext
} {
  const ctx = createSayakaRequestContext({
    cspNonce: 'nonce-under-test',
    client: input.stub.client,
    responseHeaders: new Headers(),
    takeResourceStream: input.stub.takeResourceStream,
    analyticsEventId: STUB_ANALYTICS_EVENT_ID,
  })
  const provider = new RouterContextProvider()
  provider.set(sayakaRequestContext, ctx)
  return {
    ctx,
    args: unsafeCast<unknown>({ request: input.request, context: provider, params: input.params }),
  }
}
