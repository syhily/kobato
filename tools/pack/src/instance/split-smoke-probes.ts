import type { RpcAnswer } from '@kobato/pack/instance/client/http'

import { SuiteClient } from '@kobato/pack/instance/client/http'

export interface CspNoncePair {
  headerNonce: string | null
  scriptNonces: string[]
}

export function extractCspNonces(csp: string | null, body: string): CspNoncePair {
  return {
    headerNonce: /'nonce-([^']+)'/.exec(csp ?? '')?.[1] ?? null,
    scriptNonces: [...body.matchAll(/<script[^>]*\snonce="([^"]+)"/g)].map((match) => match[1]),
  }
}

export function extractAssetUrls(body: string, assetPattern: RegExp): string[] {
  return [...new Set([...body.matchAll(assetPattern)].map((match) => match[1]!))]
}

export function stripCsrfTokens(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripCsrfTokens)
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'csrfToken')
        .map(([key, entry]) => [key, stripCsrfTokens(entry)]),
    )
  }
  return value
}

export function strongEtag(value: string): string {
  return value.startsWith('W/') ? value.slice(2) : value
}

export function probeRpc(
  origin: string,
  path: string,
  headers: Record<string, string> = {},
  input: unknown = {},
): Promise<RpcAnswer<unknown>> {
  return new SuiteClient(origin).rpc(path, input, { headers })
}
