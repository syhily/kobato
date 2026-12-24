import type { CardMenuLabelKeys } from './card-declaration'

import { audioDeclaration } from './audio.declaration'
import { bookmarkDeclaration } from './bookmark.declaration'
import { buttonDeclaration } from './button.declaration'
import { calloutDeclaration } from './callout.declaration'
import { codeBlockDeclaration } from './codeblock.declaration'
import { fileDeclaration } from './file.declaration'
import { footnoteDefinitionDeclaration } from './footnotedefinition.declaration'
import { galleryDeclaration } from './gallery.declaration'
import { headerDeclaration } from './header.declaration'
import { horizontalRuleDeclaration } from './horizontalrule.declaration'
import { htmlDeclaration } from './html.declaration'
import { imageDeclaration } from './image.declaration'
import { mathDeclaration } from './math.declaration'
import { toggleDeclaration } from './toggle.declaration'
import { videoDeclaration } from './video.declaration'

export type { AnyCardDeclaration, CardDeclaration } from './card-declaration'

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
