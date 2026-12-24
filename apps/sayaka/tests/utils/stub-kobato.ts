import type { LoaderFunctionArgs } from 'react-router'

import { type StubKobato } from '@kobato/sdk/testing/stub-kobato'
import { RouterContextProvider } from 'react-router'

import type { SayakaRequestContext } from '@/server/request-context'

import { createSayakaRequestContext, sayakaRequestContext } from '@/server/request-context'

export const STUB_ANALYTICS_EVENT_ID = '11111111-2222-4333-8444-555555555555'

export interface SayakaLoaderArgs<Params extends Record<string, string>> {
  request: Request
  url: URL
  params: Params
  pattern: string
  context: LoaderFunctionArgs['context']
}

export function makeSayakaLoaderArgs<Params extends Record<string, string>>(input: {
  stub: StubKobato
  request: Request
  params: Params
}): { args: SayakaLoaderArgs<Params>; ctx: SayakaRequestContext } {
  input.stub.setInboundRequest(input.request)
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
    args: {
      request: input.request,
      url: new URL(input.request.url),
      params: input.params,
      pattern: new URL(input.request.url).pathname,
      context: provider,
    },
  }
}
