import { toSlug } from '@kobato/api/floor/utils/slug'
import { pinyin } from 'pinyin-pro'

export function deriveSlug(text: string): string {
  const romanised = pinyin(text, {
    toneType: 'none',
    separator: ' ',
    nonZh: 'consecutive',
  })
  return toSlug(romanised)
}
