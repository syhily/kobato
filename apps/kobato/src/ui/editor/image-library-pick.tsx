import '@kobato/inkling/register-card-decorate-adapter'
import type { AdminImageDto } from '@kobato/api/contracts/admin/images'
import type { CardPickerRenderProps } from '@kobato/document/nodes/cards/host-card-registry'

import { registerCardPicker } from '@kobato/document/nodes/cards/host-card-registry'
import { useCardChrome } from '@kobato/inkling/hooks/useCardChrome'
import { isKobatoImageNode, type KobatoImageNode } from '@kobato/inkling/host-cards'

import { toSiteOwnedImageSrc } from '@/ui/editor/image-insert-override'
import { ImageLibraryPicker } from '@/ui/editor/pickers/ImageLibraryPicker'

export function imageLibraryPickDataset(image: AdminImageDto): {
  src: string
  alt: string
  width: number
  height: number
  thumbhash: string
  storagePath: string
  imageId: string
} {
  return {
    src: toSiteOwnedImageSrc(image.publicUrl),
    alt: image.note ?? '',
    width: image.width,
    height: image.height,
    thumbhash: image.thumbhash ?? '',
    storagePath: image.storagePath,
    imageId: image.id,
  }
}

export function ImageLibraryCardPicker({ nodeKey, close, fromInsert }: CardPickerRenderProps) {
  const { write } = useCardChrome(nodeKey, isKobatoImageNode)
  return (
    <ImageLibraryPicker
      open
      onOpenChange={(open) => {
        if (!open) {
          close()
        }
      }}
      onPick={(image) => {
        const dataset = imageLibraryPickDataset(image)
        write(
          (node: KobatoImageNode) => {
            node.src = dataset.src
            node.alt = dataset.alt
            node.width = dataset.width
            node.height = dataset.height
            node.thumbhash = dataset.thumbhash
            node.storagePath = dataset.storagePath
            node.imageId = dataset.imageId
          },
          { mergeHistory: fromInsert === true },
        )
        close()
      }}
    />
  )
}

registerCardPicker('image', {
  render: (props) => <ImageLibraryCardPicker {...props} />,
})
