import z from 'zod'

import type { UiMessageId } from './messages/ui/en-US'

const UI_MESSAGE_ID_SHAPE = /^[a-z][\w-]*(?:\.[\w-]+)+$/

function hasUiMessageIdShape(value: string): value is UiMessageId {
  return UI_MESSAGE_ID_SHAPE.test(value)
}

export const uiMessageIdSchema = z.string().trim().refine(hasUiMessageIdShape, 'malformed UI message id')
