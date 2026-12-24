import { createComposerHandleBinding } from '../plugins/behaviour/composer-handle'
import { createWordCountHandle, type WordCountHandleState } from '../plugins/behaviour/word-count-handle'

export const {
  Context: WordCountHandleContext,
  useHandle: useWordCountHandle,
  useHandleState: useWordCountHandleState,
} = createComposerHandleBinding<WordCountHandleState>(createWordCountHandle)
