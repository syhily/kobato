import type { StorageObjectOutput } from '@kobato/api/contracts/public/storage'
import type { HandlerContext } from '@kobato/server/http/request-context'

import { contentEtag } from '@kobato/api/floor/utils/etag'
import { storageContract } from '@kobato/api/rpc/public/storage'
import { resolveImageVariant } from '@kobato/server/domains/media/storage/image-variant'
import { lookupStoredLocalObject } from '@kobato/server/domains/media/storage/local-object'
import { s3StorageRedirect } from '@kobato/server/domains/media/storage/redirect'
import { parseTransformRequest } from '@kobato/server/domains/media/storage/transform-request'
import { contentNotFound } from '@kobato/server/http/content-not-found'
import {
  mediaAnswerOutput,
  mediaBodyAnswer,
  mediaBufferBody,
  mediaFileAnswer,
} from '@kobato/server/http/media-resource'
import { implementForAccess, localizedOrpcError, localizedOrpcErrorDescriptor } from '@kobato/server/http/orpc-base'
import { descriptorFor } from '@kobato/server/infra/http/errors'
import { DEFAULT_PUBLIC_CACHE_CONTROL, contentTypeForKey } from '@kobato/server/infra/storage/key-policy'

const impl = implementForAccess(storageContract, 'public')

const STORAGE_ROUTE_PREFIX = '/storage/'

const PUBLIC_STORAGE_PREFIXES = ['images/', 'musics/', 'branding/']

const TRANSFORM_FAILURE_CACHE_CONTROL = 'public, max-age=300'

function isPublicStorageKey(key: string): boolean {
  if (key === '') {
    return false
  }
  for (const segment of key.split('/')) {
    if (segment === '' || segment.startsWith('.')) {
      return false
    }
  }
  return PUBLIC_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))
}

function badPath(context: HandlerContext): never {
  throw localizedOrpcError(context, 'BAD_REQUEST', 'error.api.badRequest')
}

const object = impl.object.handler(async ({ input, context }): Promise<StorageObjectOutput> => {
  if (!input.path.startsWith(STORAGE_ROUTE_PREFIX)) {
    contentNotFound()
  }
  let key: string
  try {
    key = decodeURIComponent(input.path.slice(STORAGE_ROUTE_PREFIX.length))
  } catch {
    badPath(context)
  }
  if (!isPublicStorageKey(key)) {
    contentNotFound()
  }

  const redirect = s3StorageRedirect(key, input.search ?? '', context.settings)
  if (redirect === 'unavailable') {
    throw localizedOrpcErrorDescriptor(context, 'SERVICE_UNAVAILABLE', descriptorFor('storage.error.unavailable'))
  }
  if (redirect !== null) {
    return redirect
  }

  const lookup = await lookupStoredLocalObject(key, 'storage.local.http', 'local object')
  if (lookup === 'invalid-path') {
    badPath(context)
  }
  if (lookup === 'missing') {
    contentNotFound()
  }

  const headers = { ifNoneMatch: input.ifNoneMatch, range: input.range }
  const original = {
    contentType: contentTypeForKey(key),
    cacheControl: DEFAULT_PUBLIC_CACHE_CONTROL,
    contentLanguage: null,
  }
  const transform = parseTransformRequest(input.search ?? '')
  if (transform === null) {
    return mediaAnswerOutput(context, mediaFileAnswer(lookup, headers, original))
  }

  const resolution = await resolveImageVariant(lookup, key, transform, input.accept)
  if (resolution.kind === 'failed') {
    return mediaAnswerOutput(
      context,
      mediaFileAnswer(lookup, headers, { ...original, cacheControl: TRANSFORM_FAILURE_CACHE_CONTROL, vary: 'Accept' }),
    )
  }
  if (resolution.kind === 'passthrough') {
    return mediaAnswerOutput(context, mediaFileAnswer(lookup, headers, original))
  }
  return mediaAnswerOutput(
    context,
    mediaBodyAnswer(mediaBufferBody(resolution.buffer, await contentEtag(resolution.buffer)), headers, {
      contentType: resolution.contentType,
      cacheControl: DEFAULT_PUBLIC_CACHE_CONTROL,
      contentLanguage: null,
      vary: 'Accept',
    }),
  )
})

export const storageRouter = impl.router({
  object,
})
