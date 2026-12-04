import { BASE_LOCALE } from '@kobato/api/floor/i18n/locales'
import { descriptorFor, descriptorWireError, orpcErrorFromWire } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { COMMON_ERROR_STATUSES } from '@orpc/server'

export function contentNotFound(): never {
  const wire = descriptorWireError(
    COMMON_ERROR_STATUSES.NOT_FOUND,
    'NOT_FOUND',
    descriptorFor('error.api.notFound'),
    createServerTranslator(BASE_LOCALE),
  )
  throw orpcErrorFromWire(wire)
}
