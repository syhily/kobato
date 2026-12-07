import type { ResourceNotModified, ResourceOk, ResourceRepresentation } from '@kobato/api/contracts/primitives'

import { notModifiedVerdict } from '@kobato/api/floor/utils/resource-verdict'

export type ResourceVerdict<B> = ResourceNotModified | (Omit<ResourceOk, 'body'> & { readonly body: B })

export function resourceAnswer<B>(
  input: { readonly ifNoneMatch: string | undefined; readonly etag: string; readonly body: () => B },
  profile: ResourceRepresentation,
): ResourceVerdict<B> {
  const notModified = notModifiedVerdict(input.ifNoneMatch, input.etag, profile)
  if (notModified !== null) {
    return notModified
  }
  return { ...profile, kind: 'ok', etag: input.etag, body: input.body() }
}
