import { type ReactNode, useState } from 'react'

import { createCardPickerStore } from '../plugins/behaviour/card-picker-store'
import { createCardSelectionStore } from '../plugins/behaviour/card-selection-store'
import { createDragDropHandle } from '../plugins/behaviour/drag-drop-handle'
import { createFootnoteHandle } from '../plugins/behaviour/footnote-handle'
import { createTKHandle } from '../plugins/behaviour/tk-handle'
import { createWordCountHandle } from '../plugins/behaviour/word-count-handle'
import { CardPickerStoreContext } from './CardPickerStoreContext'
import { CardSelectionStoreContext } from './CardSelectionStoreContext'
import { DragDropHandleContext } from './DragDropHandleContext'
import { FootnoteHandleContext } from './FootnoteHandleContext'
import { TKHandleContext } from './TKHandleContext'
import { WordCountHandleContext } from './WordCountHandleContext'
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
