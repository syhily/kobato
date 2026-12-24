import { createCardPickerStore, type CardPickerState } from '../plugins/behaviour/card-picker-store'
import { createComposerHandleBinding } from '../plugins/behaviour/composer-handle'

export const {
  Context: CardPickerStoreContext,
  useHandle: useCardPickerStore,
  useHandleState: useCardPickerState,
} = createComposerHandleBinding<CardPickerState>(createCardPickerStore)
