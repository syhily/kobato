import type { CardConfig, LibraryImageItem } from '@kobato/inkling/context/InklingHostIntegrationContext'
import type { I18nValue } from '@kobato/ui/lib/I18nProvider'

import { orpc } from '@kobato/api/browser/client'

import { toSiteOwnedImageSrc } from '@/ui/editor/image-insert-override'
import { makeRenderMath, resolveMathError } from '@/ui/editor/render-math'

async function searchLibraryImages(query: string): Promise<LibraryImageItem[] | undefined> {
  const trimmed = query.trim()
  const { images } = await orpc.admin.images.list({
    kind: 'generic',
    limit: 60,
    q: trimmed === '' ? undefined : trimmed,
  })
  return images.map((image) => ({
    src: toSiteOwnedImageSrc(image.publicUrl),
    alt: image.note ?? '',
    width: image.width,
    height: image.height,
    thumbhash: image.thumbhash ?? undefined,
    storagePath: image.storagePath,
    imageId: image.id,
  }))
}

export function makePageEditorCardConfig(t: I18nValue['t'], localizeMessage: I18nValue['localizeMessage']): CardConfig {
  return {
    image: { allowedWidths: ['regular'] },
    imageLibrary: { search: searchLibraryImages },
    renderMath: makeRenderMath(
      (descriptor) => resolveMathError(descriptor, localizeMessage),
      t('admin.editor.math.renderFailed'),
    ),
  }
}
