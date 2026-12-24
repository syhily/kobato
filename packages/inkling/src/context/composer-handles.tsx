import type { NodeKey } from 'lexical'
import type { ReactNode } from 'react'

import { createCardPickerStore, type CardPickerState } from '@kobato/inkling/plugins/behaviour/card-picker-store'
import {
  createCardSelectionStore,
  type CardSelectionState,
} from '@kobato/inkling/plugins/behaviour/card-selection-store'
import { createComposerHandleBinding } from '@kobato/inkling/plugins/behaviour/composer-handle'
import { createDragDropHandle, type DragDropHandleState } from '@kobato/inkling/plugins/behaviour/drag-drop-handle'
import {
  createFootnoteHandle,
  type FootnoteHandle,
  type FootnoteHandleState,
} from '@kobato/inkling/plugins/behaviour/footnote-handle'
import { createTKHandle, type TKHandle, type TKHandleState } from '@kobato/inkling/plugins/behaviour/tk-handle'
import { createWordCountHandle, type WordCountHandleState } from '@kobato/inkling/plugins/behaviour/word-count-handle'
import { useState } from 'react'

export const {
  Context: DragDropHandleContext,
  useHandle: useDragDropHandle,
  useHandleState: useDragDropHandleState,
} = createComposerHandleBinding<DragDropHandleState>(createDragDropHandle)

export const {
  Context: WordCountHandleContext,
  useHandle: useWordCountHandle,
  useHandleState: useWordCountHandleState,
} = createComposerHandleBinding<WordCountHandleState>(createWordCountHandle)

export const {
  Context: CardSelectionStoreContext,
  useHandle: useCardSelectionStore,
  useHandleState: useCardSelectionState,
} = createComposerHandleBinding<CardSelectionState>(createCardSelectionStore)

export const {
  Context: CardPickerStoreContext,
  useHandle: useCardPickerStore,
  useHandleState: useCardPickerState,
} = createComposerHandleBinding<CardPickerState>(createCardPickerStore)

export const {
  Context: TKHandleContext,
  useHandle: useTKHandle,
  useHandleState: useTKHandleState,
} = createComposerHandleBinding<TKHandleState, TKHandle>(createTKHandle)

export const {
  Context: FootnoteHandleContext,
  useHandle: useFootnoteHandle,
  useHandleState: useFootnoteHandleState,
} = createComposerHandleBinding<FootnoteHandleState, FootnoteHandle>(createFootnoteHandle)

export function useCardIsSelected(nodeKey: NodeKey | undefined): boolean {
  return useCardSelectionState((state) => state.selectedCardKey === nodeKey)
}

export function useCardIsEditing(nodeKey: NodeKey | undefined): boolean {
  return useCardSelectionState((state) => state.selectedCardKey === nodeKey && state.isEditingCard)
}

export function ComposerHandlesProvider({ children }: { children: ReactNode }) {
  const [dragDropHandle] = useState(createDragDropHandle)
  const [wordCountHandle] = useState(createWordCountHandle)
  const [cardSelectionStore] = useState(createCardSelectionStore)
  const [cardPickerStore] = useState(createCardPickerStore)
  const [tkHandle] = useState(createTKHandle)
  const [footnoteHandle] = useState(createFootnoteHandle)

  return (
    <DragDropHandleContext.Provider value={dragDropHandle}>
      <WordCountHandleContext.Provider value={wordCountHandle}>
        <CardSelectionStoreContext.Provider value={cardSelectionStore}>
          <CardPickerStoreContext.Provider value={cardPickerStore}>
            <TKHandleContext.Provider value={tkHandle}>
              <FootnoteHandleContext.Provider value={footnoteHandle}>{children}</FootnoteHandleContext.Provider>
            </TKHandleContext.Provider>
          </CardPickerStoreContext.Provider>
        </CardSelectionStoreContext.Provider>
      </WordCountHandleContext.Provider>
    </DragDropHandleContext.Provider>
  )
}
