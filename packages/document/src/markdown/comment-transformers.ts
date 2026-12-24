import type { Transformer } from '@lexical/markdown'

import {
  ORDERED_LIST,
  QUOTE,
  TEXT_FORMAT_TRANSFORMERS,
  TEXT_MATCH_TRANSFORMERS,
  UNORDERED_LIST,
} from '@lexical/markdown'

import { CODE_BLOCK } from './code-block-transformer'
import { CUSTOM_TEXT_FORMAT_TRANSFORMERS } from './transformers-core'

export const COMMENT_MARKDOWN_TRANSFORMERS: Transformer[] = [
  QUOTE,
  UNORDERED_LIST,
  ORDERED_LIST,
  CODE_BLOCK,
  ...TEXT_FORMAT_TRANSFORMERS,
  ...CUSTOM_TEXT_FORMAT_TRANSFORMERS,
  ...TEXT_MATCH_TRANSFORMERS,
]
