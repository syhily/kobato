import type { KobatoResourceStream } from '@kobato/api/client/resource-stream'
import type {
  MediaResourceOutput,
  ResourceBinaryOk,
  ResourceNotModified,
  ResourceOk,
  ResourceRedirect,
} from '@kobato/api/contracts/primitives'

import { commonErrorStatus } from '@kobato/api/client/rpc-serialization'
import { ORPCError } from '@orpc/client'

import type { SayakaRequestContext } from '@/server/request-context'

import { notFound } from '@/server/content-response'

function resourceHeaders(
  answer: {
    contentType: string
    cacheControl: string
    contentLanguage: string | null
    etag?: string
    vary?: string
  },
  profile: ResourceProfile | undefined,
): Headers {
  const headers = new Headers()
  headers.set('Content-Type', answer.contentType)
  headers.set('Cache-Control', answer.cacheControl)
  if (answer.contentLanguage !== null) {
    headers.set('Content-Language', answer.contentLanguage)
  }
  if (answer.etag !== undefined) {
    headers.set('ETag', answer.etag)
  }
  if (answer.vary !== undefined) {
    headers.set('Vary', answer.vary)
  }
  if (profile !== undefined) {
    headers.set('X-Content-Type-Options', 'nosniff')
  }
  if (profile === 'media') {
    headers.set('Accept-Ranges', 'bytes')
  }
  return headers
}

export type ResourceProfile = 'binary' | 'media'

export interface ResourceRouteOptions {
  profile?: ResourceProfile
  takeStream?: () => KobatoResourceStream | null
}

function translateResourceError(error: unknown, profile: ResourceProfile | undefined): unknown {
  if (!(error instanceof ORPCError)) {
    return error
  }
  if (error.code === 'NOT_FOUND') {
    notFound()
  }
  if (error.code === 'BAD_REQUEST') {
    throw emptyResponse(400, profile)
  }
  const wireStatus = commonErrorStatus(String(error.code))
  if (wireStatus === 429 || wireStatus === 503) {
    throw new Response(error.message, {
      status: wireStatus,
      headers: textResponseHeaders(profile),
    })
  }
  return error
}

function emptyResponse(status: number, profile: ResourceProfile | undefined): Response {
  return new Response(null, { status, headers: profileHeaders(profile) })
}

function textResponseHeaders(profile: ResourceProfile | undefined): Headers {
  const headers = profileHeaders(profile)
  headers.set('Content-Type', 'text/plain; charset=utf-8')
  return headers
}

function profileHeaders(profile: ResourceProfile | undefined): Headers {
  const headers = new Headers()
  if (profile !== undefined) {
    headers.set('X-Content-Type-Options', 'nosniff')
  }
  return headers
}

function streamResponse(captured: KobatoResourceStream): Response {
  return new Response(captured.body, { status: captured.status, headers: captured.headers })
}

export type ResourceAnswer =
  | ResourceNotModified
  | (Omit<ResourceOk, 'etag'> & { etag?: string })
  | MediaResourceOutput
  | ResourceBinaryOk
  | ResourceRedirect

export function resourceResponse(promise: Promise<ResourceAnswer>, profile?: ResourceProfile): Promise<Response> {
  return unwrapResource(promise, profile === undefined ? undefined : { profile })
}

export function mediaStreamResponse(
  ctx: SayakaRequestContext,
  procedure: string,
  promise: Promise<ResourceAnswer>,
): Promise<Response> {
  return unwrapResource(promise, {
    profile: 'media',
    takeStream: () => ctx.takeResourceStream(procedure),
  })
}

export async function unwrapResource(
  promise: Promise<ResourceAnswer>,
  options?: ResourceRouteOptions,
): Promise<Response> {
  const profile = options?.profile
  let result: ResourceAnswer
  try {
    result = await promise
  } catch (error) {
    throw translateResourceError(error, profile)
  }
  if (typeof result !== 'object' || result === null || !('kind' in result)) {
    const captured = options?.takeStream?.() ?? null
    if (captured === null) {
      throw new Error('media procedure answered a stream without its captured transport')
    }
    return streamResponse(captured)
  }
  if (result.kind === 'not-modified') {
    return new Response(null, { status: 304, headers: resourceHeaders(result, profile) })
  }
  if (result.kind === 'redirect') {
    const headers = profileHeaders(profile)
    headers.set('Location', result.location)
    if (result.cacheControl !== null) {
      headers.set('Cache-Control', result.cacheControl)
    }
    return new Response(null, { status: 302, headers })
  }
  if (result.kind === 'range-not-satisfiable') {
    const headers = resourceHeaders(result, profile)
    headers.set('Content-Range', result.contentRange)
    return new Response(null, { status: 416, headers })
  }
  return new Response(result.body, {
    status: 200,
    headers: resourceHeaders(result, profile),
  })
}
