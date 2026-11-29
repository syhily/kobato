import { createComposerHandleBinding } from '@kobato/inkling/plugins/behaviour/composer-handle'
import { createWordCountHandle, type WordCountHandleState } from '@kobato/inkling/plugins/behaviour/word-count-handle'

export const {
  Context: WordCountHandleContext,
  useHandle: useWordCountHandle,
  useHandleState: useWordCountHandleState,
} = createComposerHandleBinding<WordCountHandleState>(createWordCountHandle)
