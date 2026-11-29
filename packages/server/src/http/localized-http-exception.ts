import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

import { descriptorFor } from '@kobato/server/infra/http/error-descriptor'
import { HTTPException } from 'hono/http-exception'

export class LocalizedHttpException extends HTTPException {
  readonly descriptor: ErrorMessageDescriptor

  constructor(status: ContentfulStatusCode, descriptor: ErrorMessageDescriptor) {
    super(status, { message: descriptor.fallbackMessage })
    this.descriptor = descriptor
  }
}

export function localizedHttpException(status: ContentfulStatusCode, messageKey: UiMessageId): LocalizedHttpException {
  return new LocalizedHttpException(status, descriptorFor(messageKey))
}
