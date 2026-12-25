import type { KobatoServerClient } from '@kobato/api/client/create-server-client'
import type { DetailPageComments } from '@kobato/api/contracts/public/comments'
import type { PublicWebmentionWire } from '@kobato/api/contracts/public/webmentions'
import type { ContentSignal } from '@kobato/api/floor/catalog/content-signals'

import { isContentNotModifiedSignal, isContentRedirectSignal } from '@kobato/api/floor/catalog/content-signals'
import { narrowWith } from '@kobato/api/floor/utils/type-guards'
import { ORPCError } from '@orpc/client'
import { data, redirect } from 'react-router'

import type { SayakaRequestContext } from '@/server/request-context'

import { CACHE_PROFILES } from '@/server/headers'

function isSignal(candidate: object): boolean {
  return isContentRedirectSignal(candidate) || isContentNotModifiedSignal(candidate)
}

function stripContentSignal<T>(value: T): Exclude<T, ContentSignal> {
  if (narrowWith<Exclude<T, ContentSignal>>(value, (candidate) => !isSignal(candidate))) {
    return value
  }
  throw new TypeError('unexpected content signal after signal handling')
}

export function isOrpcNotFound(error: unknown): boolean {
  return error instanceof ORPCError && error.code === 'NOT_FOUND'
}

export function notFound(message = 'Not Found'): never {
  throw new Response(message, { status: 404 })
}

export function ifNoneMatchOf(request: Request): string | undefined {
  return request.headers.get('if-none-match') ?? undefined
}

function notModifiedResponse(etag: string, locale: string): Response {
  return new Response(null, {
    status: 304,
    headers: {
      ETag: etag,
      'Content-Language': locale,
      'Cache-Control': CACHE_PROFILES.document,
      Vary: 'Cookie',
    },
  })
}

export async function fetchContent<T>(
  ctx: SayakaRequestContext,
  run: (options: { context: { responseHeaders: Headers } }) => Promise<T>,
): Promise<{ dto: Exclude<T, ContentSignal>; etag: string | null }> {
  const responseHeaders = new Headers()
  let result: [T, Awaited<ReturnType<SayakaRequestContext['bootstrap']>>]
  try {
    result = await Promise.all([run({ context: { responseHeaders } }), ctx.bootstrap()])
  } catch (error) {
    if (isOrpcNotFound(error)) {
      notFound()
    }
    throw error
  }
  const [body, boot] = result
  if (isContentRedirectSignal(body)) {
    throw redirect(body.to, { status: body.status })
  }
  if (isContentNotModifiedSignal(body)) {
    throw notModifiedResponse(body.etag, boot.i18n.locale)
  }
  return { dto: stripContentSignal(body), etag: responseHeaders.get('ETag') }
}

export async function respondListing<T>(
  ctx: SayakaRequestContext,
  run: (options: { context: { responseHeaders: Headers } }) => Promise<T>,
) {
  const { dto, etag } = await fetchContent(ctx, run)
  return data({ ...dto, eid: ctx.analyticsEventId }, { headers: etag === null ? undefined : { ETag: etag } })
}

export function detailExtras(
  client: KobatoServerClient['client'],
  commentKey: string,
): { comments: Promise<DetailPageComments>; webmentions: Promise<PublicWebmentionWire[]> } {
  return {
    comments: client.public.content.comments.byKey({ pageKey: commentKey }),
    webmentions: client.public.webmentions.list({ page_key: commentKey }).then((r) => r.webmentions),
  }
}
