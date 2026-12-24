import type { StorageObjectOutput } from '@kobato/api/contracts/public/storage'

import { contentEtag } from '@kobato/api/floor/utils/etag'
import { storageContract } from '@kobato/api/rpc/public/storage'

import type { HandlerContext } from '../../request-context'

import { resolveImageVariant } from '../../../domains/storage/image-variant'
import { lookupStoredLocalObject } from '../../../domains/storage/local-object'
import { s3StorageRedirect } from '../../../domains/storage/redirect'
import { parseTransformRequest } from '../../../domains/storage/transform-request'
import { descriptorFor } from '../../../infra/http/errors'
import { DEFAULT_PUBLIC_CACHE_CONTROL, contentTypeForKey } from '../../../infra/storage/key-policy'
import { contentNotFound } from '../../content-not-found'
import { mediaAnswerOutput, mediaBodyAnswer, mediaBufferBody, mediaFileAnswer } from '../../media-resource'
import { implementPublic, localizedOrpcError, localizedOrpcErrorDescriptor } from '../../orpc-base'

const impl = implementPublic(storageContract)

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
