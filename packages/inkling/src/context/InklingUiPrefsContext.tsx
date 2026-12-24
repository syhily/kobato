import { createContext } from 'react'

import type { EmojiLocale } from '../plugins/behaviour/emoji-datasets'

import { DEFAULT_LABELS, type InklingLabels } from '../labels/inkling-labels'
export interface InklingUiPrefsContextValue {
  darkMode: boolean
  isTKEnabled?: boolean

  isEmojiEnabled?: boolean
  codeEditor?: 'rich' | 'plain'

  wordCountLanguage?: string
  emojiLocale?: EmojiLocale
  labels: InklingLabels
}

const InklingUiPrefsContext = createContext<InklingUiPrefsContextValue>({
  darkMode: false,
  labels: DEFAULT_LABELS,
})

export default InklingUiPrefsContext
