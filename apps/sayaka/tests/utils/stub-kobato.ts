import type { SayakaRequestContext } from '@sayaka/server/request-context'

import { type StubKobato } from '@kobato/api/tests/utils/stub-kobato'
import { unsafeCast } from '@kobato/base/utils/unsafe-cast'
import { createSayakaRequestContext, sayakaRequestContext } from '@sayaka/server/request-context'
import { RouterContextProvider } from 'react-router'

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
