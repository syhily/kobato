import type { GalleryImage } from '@kobato/document/types/gallery'

import { $isGalleryNode } from '@kobato/document/nodes/base/nodes/gallery/GalleryNode'
import { createGalleryImagesMirror, type GalleryImagesMirror } from '@kobato/inkling/hooks/gallery-images-mirror'
import { useCardWriter } from '@kobato/inkling/hooks/useCardWriter'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $getNodeByKey, type NodeKey } from 'lexical'
import { useEffect, useState, useSyncExternalStore } from 'react'
export interface GalleryImagesBinding {
  images: GalleryImage[]
  setImages: GalleryImagesMirror['setImages']
  setPreviewImages: GalleryImagesMirror['setPreviewImages']
}
export function useGalleryImages(nodeKey: NodeKey): GalleryImagesBinding {
  const [editor] = useLexicalComposerContext()
  const write = useCardWriter(nodeKey, $isGalleryNode)

  const [mirror] = useState(() =>
    createGalleryImagesMirror({
      readNodeImages: () =>
        editor.getEditorState().read(() => {
          const node = $getNodeByKey(nodeKey)
          return $isGalleryNode(node) ? node.images : undefined
        }),
      writeNodeImages: (images) => {
        write((node) => node.setImages(images))
      },
      subscribeToNodeImages: (listener) =>
        editor.registerUpdateListener(({ dirtyLeaves, dirtyElements }) => {
          if (dirtyLeaves.has(nodeKey) || dirtyElements.has(nodeKey)) {
            listener()
          }
        }),
    }),
  )

  useEffect(() => {
    mirror.start()
    return () => {
      mirror.dispose()
    }
  }, [mirror])

  const images = useSyncExternalStore(mirror.subscribe, mirror.getSnapshot)

  return { images, setImages: mirror.setImages, setPreviewImages: mirror.setPreviewImages }
}
