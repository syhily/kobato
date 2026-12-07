import type { CardMenuLabelKeys } from '@kobato/document/nodes/cards/card-declaration'

import { audioDeclaration } from '@kobato/document/nodes/cards/audio.declaration'
import { bookmarkDeclaration } from '@kobato/document/nodes/cards/bookmark.declaration'
import { buttonDeclaration } from '@kobato/document/nodes/cards/button.declaration'
import { calloutDeclaration } from '@kobato/document/nodes/cards/callout.declaration'
import { codeBlockDeclaration } from '@kobato/document/nodes/cards/codeblock.declaration'
import { fileDeclaration } from '@kobato/document/nodes/cards/file.declaration'
import { footnoteDefinitionDeclaration } from '@kobato/document/nodes/cards/footnotedefinition.declaration'
import { galleryDeclaration } from '@kobato/document/nodes/cards/gallery.declaration'
import { headerDeclaration } from '@kobato/document/nodes/cards/header.declaration'
import { horizontalRuleDeclaration } from '@kobato/document/nodes/cards/horizontalrule.declaration'
import { htmlDeclaration } from '@kobato/document/nodes/cards/html.declaration'
import { imageDeclaration } from '@kobato/document/nodes/cards/image.declaration'
import { mathDeclaration } from '@kobato/document/nodes/cards/math.declaration'
import { toggleDeclaration } from '@kobato/document/nodes/cards/toggle.declaration'
import { videoDeclaration } from '@kobato/document/nodes/cards/video.declaration'

export type { AnyCardDeclaration, CardDeclaration } from '@kobato/document/nodes/cards/card-declaration'

export const CARD_DECLARATIONS = [
  codeBlockDeclaration,
  horizontalRuleDeclaration,
  imageDeclaration,
  audioDeclaration,
  videoDeclaration,
  calloutDeclaration,
  htmlDeclaration,
  fileDeclaration,
  buttonDeclaration,
  toggleDeclaration,
  headerDeclaration,
  bookmarkDeclaration,
  galleryDeclaration,
  mathDeclaration,
  footnoteDefinitionDeclaration,
]

export type CardNodeType = (typeof CARD_DECLARATIONS)[number]['nodeType']

export type CardMenuLabelKey = CardMenuLabelKeys<typeof CARD_DECLARATIONS>
