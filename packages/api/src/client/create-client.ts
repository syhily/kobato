import type { apiContract } from '@kobato/api/contract'
import type { publicContract } from '@kobato/api/public-contract'
import type { ClientContext } from '@orpc/client'
import type { RPCLinkOptions } from '@orpc/client/fetch'
import type { RouterContractClient } from '@orpc/contract'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'

type RpcLinkOptions = RPCLinkOptions<ClientContext>

export type KobatoRpcUrl = string | (() => string)

export type KobatoFetch = RpcLinkOptions['fetch']

export interface KobatoClientOptions {
  url: KobatoRpcUrl
  fetch?: KobatoFetch
  getHeaders?: RpcLinkOptions['headers']
}

function resolveRpcUrl(url: KobatoRpcUrl): URL {
  return new URL(typeof url === 'function' ? url() : url)
}

function originOption(url: KobatoRpcUrl): () => string {
  return () => resolveRpcUrl(url).origin
}

function urlOption(url: KobatoRpcUrl): () => `/${string}` {
  return () => {
    const parsed = resolveRpcUrl(url)
    return unsafeCast<`/${string}`>(`${parsed.pathname}${parsed.search}`)
  }
}

export function createKobatoClient(options: KobatoClientOptions): RouterContractClient<typeof apiContract> {
  const link = new RPCLink({
    fetch: options.fetch ?? ((requestUrl, init) => globalThis.fetch(requestUrl, init)),
    headers: options.getHeaders,
    origin: originOption(options.url),
    url: urlOption(options.url),
  })
  return createORPCClient(link)
}

export function createKobatoPublicClient(options: KobatoClientOptions): RouterContractClient<typeof publicContract> {
  return createKobatoClient(options).public
}
