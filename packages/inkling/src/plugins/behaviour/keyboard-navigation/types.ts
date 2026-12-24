import type { CardSelectionStore } from '../card-selection-store'

export interface KeyboardNavigationDeps {
  store: CardSelectionStore
  isNested?: boolean
  cursorDidExitAtTop?: () => void
}
