import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import z from 'zod'

const UI_MESSAGE_ID_SHAPE = /^[a-z][\w-]*(?:\.[\w-]+)+$/

function hasUiMessageIdShape(value: string): value is UiMessageId {
  return UI_MESSAGE_ID_SHAPE.test(value)
}

export const uiMessageIdSchema = z.string().trim().refine(hasUiMessageIdShape, 'malformed UI message id')
