import type { ResourceNotModified, ResourceRepresentation } from '@kobato/api/contracts/primitives'

import { etagHeaderMatches } from '@kobato/api/floor/utils/etag'

export function notModifiedVerdict(
  ifNoneMatch: string | null | undefined,
  etag: string,
  representation: ResourceRepresentation,
): ResourceNotModified | null {
  if (!etagHeaderMatches(ifNoneMatch, etag)) {
    return null
  }
  return { ...representation, kind: 'not-modified', etag }
}
