import type { BookmarkNodeDataset } from '@kobato/document/nodes/cards/card-commands'

import { assembleCardNodeOnce } from '@kobato/document/nodes/assemble-card-node'
import { bookmarkDeclaration } from '@kobato/document/nodes/cards/bookmark.declaration'
export { $isBookmarkNode } from '@kobato/document/nodes/base/nodes/bookmark/BookmarkNode'
export type { SerializedBookmarkNode } from '@kobato/document/nodes/base/nodes/bookmark/BookmarkNode'
export { INSERT_BOOKMARK_COMMAND } from '@kobato/document/nodes/cards/card-commands'
export type { BookmarkNodeDataset } from '@kobato/document/nodes/cards/card-commands'

export const BookmarkNode = assembleCardNodeOnce(bookmarkDeclaration)
export type BookmarkNodeInstance = InstanceType<typeof BookmarkNode>
export const $createBookmarkNode = (dataset: BookmarkNodeDataset): BookmarkNodeInstance => {
  return new BookmarkNode(dataset)
}
