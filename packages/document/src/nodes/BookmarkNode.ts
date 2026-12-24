import type { BookmarkNodeDataset } from './cards/card-commands'

import { assembleCardNodeOnce } from './assemble-card-node'
import { bookmarkDeclaration } from './cards/bookmark.declaration'
export { $isBookmarkNode } from './base/nodes/bookmark/BookmarkNode'
export type { SerializedBookmarkNode } from './base/nodes/bookmark/BookmarkNode'
export { INSERT_BOOKMARK_COMMAND } from './cards/card-commands'
export type { BookmarkNodeDataset } from './cards/card-commands'

export const BookmarkNode = assembleCardNodeOnce(bookmarkDeclaration)
export type BookmarkNodeInstance = InstanceType<typeof BookmarkNode>
export const $createBookmarkNode = (dataset: BookmarkNodeDataset): BookmarkNodeInstance => {
  return new BookmarkNode(dataset)
}
