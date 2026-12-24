import { BASE_LOCALE } from '@kobato/api/floor/i18n/locales'
import { COMMON_ERROR_STATUSES } from '@orpc/server'

import { descriptorFor, descriptorWireError, orpcErrorFromWire } from '../infra/http/errors'
import { createServerTranslator } from '../infra/i18n'

export function contentNotFound(): never {
  const wire = descriptorWireError(
    COMMON_ERROR_STATUSES.NOT_FOUND,
    'NOT_FOUND',
    descriptorFor('error.api.notFound'),
    createServerTranslator(BASE_LOCALE),
  )
  throw orpcErrorFromWire(wire)
}
