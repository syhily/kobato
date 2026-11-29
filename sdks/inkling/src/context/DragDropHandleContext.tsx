import { createComposerHandleBinding } from '@kobato/inkling/plugins/behaviour/composer-handle'
import { createDragDropHandle, type DragDropHandleState } from '@kobato/inkling/plugins/behaviour/drag-drop-handle'

export const {
  Context: DragDropHandleContext,
  useHandle: useDragDropHandle,
  useHandleState: useDragDropHandleState,
} = createComposerHandleBinding<DragDropHandleState>(createDragDropHandle)
