import type { ClientContext } from '@orpc/client'
import type { RPCLinkOptions } from '@orpc/client/fetch'
import type { RouterContractClient } from '@orpc/contract'

import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'

import type { apiContract } from '../contract'
import type { publicContract } from '../public-contract'

type RpcLinkOptions = RPCLinkOptions<ClientContext>

export type KobatoRpcUrl = string | (() => string)

export type KobatoFetch = RpcLinkOptions['fetch']

export interface KobatoClientOptions {
  url: KobatoRpcUrl
  fetch?: KobatoFetch
  getHeaders?: RpcLinkOptions['headers']
  plugins?: RpcLinkOptions['plugins']
}

function rpcUrlParser(url: KobatoRpcUrl): () => URL {
  let lastResolved: string | undefined
  let lastParsed: URL | undefined
  return () => {
    const resolved = typeof url === 'function' ? url() : url
    if (lastParsed === undefined || resolved !== lastResolved) {
      lastParsed = new URL(resolved)
      lastResolved = resolved
    }
    return lastParsed
  }
}

function isAbsolutePath(value: string): value is `/${string}` {
  return value.startsWith('/')
}

export function createKobatoClient(options: KobatoClientOptions): RouterContractClient<typeof apiContract> {
  const parseRpcUrl = rpcUrlParser(options.url)
  const link = new RPCLink({
    fetch: options.fetch ?? ((requestUrl, init) => globalThis.fetch(requestUrl, init)),
    headers: options.getHeaders,
    plugins: options.plugins,
    origin: () => parseRpcUrl().origin,
    url: () => {
      const parsed = parseRpcUrl()
      const path = `${parsed.pathname}${parsed.search}`
      return isAbsolutePath(path) ? path : `/${path}`
    },
  })
  return createORPCClient(link)
}

export function createKobatoPublicClient(options: KobatoClientOptions): RouterContractClient<typeof publicContract> {
  return createKobatoClient(options).public
}
