import type { AdminCanvasFontUploadOutput } from '@kobato/api/contracts/admin/fonts'

import { FONT_DIR } from '@kobato/server/infra/data-paths'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { copyFile, mkdir, stat } from 'node:fs/promises'
import path from 'node:path'

export type CanvasFontUploadResult = AdminCanvasFontUploadOutput & {
  contentType: 'font/ttf' | 'font/otf'
  destination: string
}

export async function uploadCanvasFont(input: {
  path: string
  fileName: string
  slot: 'og' | 'calendar'
}): Promise<CanvasFontUploadResult> {
  const lower = input.fileName.toLowerCase()
  const contentType = lower.endsWith('.ttf') ? 'font/ttf' : lower.endsWith('.otf') ? 'font/otf' : null
  if (contentType === null) {
    throw new DomainError('BAD_REQUEST', descriptorFor('fonts.error.wrongFormat'))
  }
  const info = await stat(input.path)
  const size = info.size
  if (size === 0) {
    throw new DomainError('BAD_REQUEST', descriptorFor('common.error.uploadEmpty'))
  }

  await mkdir(FONT_DIR, { recursive: true })
  const extension = contentType === 'font/otf' ? 'otf' : 'ttf'
  const destination = path.join(FONT_DIR, `${input.slot}.${extension}`)
  await copyFile(input.path, destination)
  return { slot: input.slot, size, contentType, destination }
}
