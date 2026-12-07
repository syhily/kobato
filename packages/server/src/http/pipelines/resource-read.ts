import type { ResourceNotModified, ResourceOk, ResourceRepresentation } from '@kobato/api/contracts/primitives'

import { etagHeaderMatches } from '@kobato/api/floor/utils/etag'

export type ResourceProfile = Pick<ResourceRepresentation, 'contentType' | 'cacheControl' | 'contentLanguage'>

export type ResourceVerdict<B> = ResourceNotModified | (Omit<ResourceOk, 'body'> & { readonly body: B })

export function resourceAnswer<B>(
  input: { readonly ifNoneMatch: string | undefined; readonly etag: string; readonly body: () => B },
  profile: ResourceProfile,
): ResourceVerdict<B> {
  if (etagHeaderMatches(input.ifNoneMatch, input.etag)) {
    return {
      kind: 'not-modified',
      etag: input.etag,
      contentType: profile.contentType,
      cacheControl: profile.cacheControl,
      contentLanguage: profile.contentLanguage,
    }
  }
  return {
    kind: 'ok',
    body: input.body(),
    etag: input.etag,
    contentType: profile.contentType,
    cacheControl: profile.cacheControl,
    contentLanguage: profile.contentLanguage,
  }
}
