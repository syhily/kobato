import { CardPickerStoreContext } from '@kobato/inkling/context/CardPickerStoreContext'
import { CardSelectionStoreContext } from '@kobato/inkling/context/CardSelectionStoreContext'
import { DragDropHandleContext } from '@kobato/inkling/context/DragDropHandleContext'
import { FootnoteHandleContext } from '@kobato/inkling/context/FootnoteHandleContext'
import { TKHandleContext } from '@kobato/inkling/context/TKHandleContext'
import { WordCountHandleContext } from '@kobato/inkling/context/WordCountHandleContext'
import { createCardPickerStore } from '@kobato/inkling/plugins/behaviour/card-picker-store'
import { createCardSelectionStore } from '@kobato/inkling/plugins/behaviour/card-selection-store'
import { createDragDropHandle } from '@kobato/inkling/plugins/behaviour/drag-drop-handle'
import { createFootnoteHandle } from '@kobato/inkling/plugins/behaviour/footnote-handle'
import { createTKHandle } from '@kobato/inkling/plugins/behaviour/tk-handle'
import { createWordCountHandle } from '@kobato/inkling/plugins/behaviour/word-count-handle'
import { type ReactNode, useState } from 'react'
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
