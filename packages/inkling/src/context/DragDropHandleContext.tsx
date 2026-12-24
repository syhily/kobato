import { createComposerHandleBinding } from '../plugins/behaviour/composer-handle'
import { createDragDropHandle, type DragDropHandleState } from '../plugins/behaviour/drag-drop-handle'

export const {
  Context: DragDropHandleContext,
  useHandle: useDragDropHandle,
  useHandleState: useDragDropHandleState,
} = createComposerHandleBinding<DragDropHandleState>(createDragDropHandle)
