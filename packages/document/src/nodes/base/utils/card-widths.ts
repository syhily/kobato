import type { LexicalNode } from 'lexical'

import { isMemberOf } from '@kobato/api/floor/utils/type-guards'

export const CARD_WIDTHS = ['regular', 'wide', 'full'] as const

export type CardWidth = (typeof CARD_WIDTHS)[number]

export function isCardWidth(width: unknown): width is CardWidth {
  return typeof width === 'string' && isMemberOf(CARD_WIDTHS, width)
}

export function normalizeCardWidth(width: unknown): CardWidth | undefined {
  return isCardWidth(width) ? width : undefined
}

export function decorateCardWidth(node: LexicalNode): CardWidth {
  const width: unknown = Reflect.get(node, 'cardWidth')
  return normalizeCardWidth(width) ?? 'regular'
}
