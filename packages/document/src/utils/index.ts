export { DEFAULT_INKLING_VERSION, default as slugify, isLegacyVersion } from '@kobato/document/utils/slugify'
export type { SlugifyOptions } from '@kobato/document/utils/slugify'
export { default as countWords } from '@kobato/document/utils/count-words'
export type { SafeStringLike } from '@kobato/document/utils/count-words'
export { Color, textColorForBackgroundColor } from '@kobato/document/utils/color-utils'
export type { ColorInstance } from '@kobato/document/utils/color-utils'
export { debounce, throttle } from '@kobato/document/utils/timing'
export type { DebouncedFunction, DebounceOptions } from '@kobato/document/utils/timing'
export { escapeRegExp, kebabCase, pick } from '@kobato/document/utils/objects'
export {
  CARD_WIDTHS,
  isCardWidth,
  normalizeCardWidth,
  type CardWidth,
} from '@kobato/document/nodes/base/utils/card-widths'

export { $isAtStartOfDocument } from '@kobato/document/utils/$isAtStartOfDocument'
export { $selectDecoratorNode } from '@kobato/document/utils/$selectDecoratorNode'
export { $isAtTopOfNode } from '@kobato/document/utils/$isAtTopOfNode'
export { getTopLevelNativeElement } from '@kobato/document/utils/get-top-level-native-element'
