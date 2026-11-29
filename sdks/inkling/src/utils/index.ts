export { DEFAULT_INKLING_VERSION, default as slugify, isLegacyVersion } from '@kobato/inkling/utils/slugify'
export type { SlugifyOptions } from '@kobato/inkling/utils/slugify'
export { default as countWords } from '@kobato/inkling/utils/count-words'
export type { SafeStringLike } from '@kobato/inkling/utils/count-words'
export { Color, textColorForBackgroundColor } from '@kobato/inkling/utils/color-utils'
export type { ColorInstance } from '@kobato/inkling/utils/color-utils'
export { debounce, throttle } from '@kobato/inkling/utils/timing'
export type { DebouncedFunction, DebounceOptions } from '@kobato/inkling/utils/timing'
export { escapeRegExp, kebabCase, pick } from '@kobato/inkling/utils/objects'
export {
  CARD_WIDTHS,
  isCardWidth,
  normalizeCardWidth,
  type CardWidth,
} from '@kobato/inkling/nodes/base/utils/card-widths'

export { $isAtStartOfDocument } from '@kobato/inkling/utils/$isAtStartOfDocument'
export { $selectDecoratorNode } from '@kobato/inkling/utils/$selectDecoratorNode'
export { $isAtTopOfNode } from '@kobato/inkling/utils/$isAtTopOfNode'
export { getTopLevelNativeElement } from '@kobato/inkling/utils/get-top-level-native-element'
