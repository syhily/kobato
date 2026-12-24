import { isUniqueConstraintError } from '@kobato/db/sqlite/errors'

import type { ContentType } from './schemas/revision'

import { DomainError, descriptorFor } from '../../infra/http/errors'

export function rethrowSlugConflict(err: unknown, entityType: ContentType, slug: string): never {
  if (isUniqueConstraintError(err, `${entityType}.slug`) || isUniqueConstraintError(err, 'slug_registry.slug')) {
    throw new DomainError('CONFLICT', descriptorFor('content.error.slugConflict', { slug }))
  }
  throw err
}
