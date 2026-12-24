import type { AdminUploadCreateInput } from '@kobato/api/contracts/admin/uploads'
import type { ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { ImageUploadRejection } from '@kobato/server/domains/media/images/upload'
import type { AuthedHandlerContext } from '@kobato/server/http/request-context'

import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import { BRANDING_UPLOAD_MAX_BYTES } from '@kobato/api/contracts/admin/branding'
import { CANVAS_FONT_MAX_BYTES, FONT_MAX_BYTES } from '@kobato/api/contracts/admin/fonts'
import { MAXMIND_MAX_BYTES } from '@kobato/api/contracts/admin/geoip'
import { TUS_BASE_PATHS } from '@kobato/api/contracts/primitives'
import { formatBytes } from '@kobato/api/floor/settings/format'
import { adminUploadsContract } from '@kobato/api/rpc/admin/uploads'
import { assertBrandingSlot } from '@kobato/server/domains/media/branding/storage'
import { checkImageUpload } from '@kobato/server/domains/media/images/upload'
import {
  admitStagedUpload,
  stagedUploadProcedures,
  stagedUploadTicket,
} from '@kobato/server/http/controllers/uploads-shared'
import { implementForAccess, localizedOrpcErrorDescriptor, rateLimitByIp } from '@kobato/server/http/orpc-base'
import { assertUploadRoleAllowed } from '@kobato/server/http/staged-upload-claim'
import { descriptorFor } from '@kobato/server/infra/http/errors'
import { requireSettingsSection } from '@kobato/server/infra/settings-holder'

const impl = implementForAccess(
  {
    append: adminUploadsContract.append,
    status: adminUploadsContract.status,
    terminate: adminUploadsContract.terminate,
  },
  'authenticated',
)

const createImpl = implementForAccess({ create: adminUploadsContract.create }, 'authenticated').use(
  rateLimitByIp('uploadCreate', { windowSeconds: 3600, maxAttempts: 120 }),
)

function overLimit(
  byteLength: number,
  maxBytes: number,
  messageKey: UiMessageId,
  params?: ErrorMessageParams,
): ImageUploadRejection | null {
  if (byteLength <= maxBytes) {
    return null
  }
  return { code: 'PAYLOAD_TOO_LARGE', descriptor: descriptorFor(messageKey, params) }
}

function createRejection(input: AdminUploadCreateInput, locale: AppLocale): ImageUploadRejection | null {
  switch (input.kind) {
    case 'image':
      return checkImageUpload(
        { type: input.file.contentType, size: input.file.byteLength },
        requireSettingsSection('assets').upload.maxBytes,
        locale,
      )
    case 'font':
      return overLimit(input.file.byteLength, FONT_MAX_BYTES, 'fonts.error.packageTooLarge', {
        max: formatBytes(FONT_MAX_BYTES, { locale }),
      })
    case 'canvasFont':
      return overLimit(input.file.byteLength, CANVAS_FONT_MAX_BYTES, 'common.error.uploadTooLarge')
    case 'branding':
      return overLimit(input.file.byteLength, BRANDING_UPLOAD_MAX_BYTES, 'common.error.uploadTooLarge')
    case 'maxmind':
      return overLimit(input.file.byteLength, MAXMIND_MAX_BYTES, 'common.error.uploadTooLarge')
    case 'backup':
      return overLimit(input.file.byteLength, BACKUP_FILE_MAX_BYTES, 'backup.error.uploadTooLarge')
  }
}

const create = createImpl.create.handler(async ({ input, context }) => {
  assertUploadRoleAllowed(context, input)
  if (input.kind === 'branding') {
    assertBrandingSlot(input.slot)
  }
  const rejection = createRejection(input, context.localization.locale)
  if (rejection !== null) {
    throw localizedOrpcErrorDescriptor(context, rejection.code, rejection.descriptor)
  }
  const record = await admitStagedUpload(context, {
    scope: 'admin',
    ownerKey: context.viewer.id,
    payload: input,
  })
  return stagedUploadTicket(record, TUS_BASE_PATHS.admin)
})

const uploads = stagedUploadProcedures<AuthedHandlerContext>({
  scope: 'admin',
  ownerKey: (context) => context.viewer.id,
})

const append = impl.append.handler(uploads.append)
const status = impl.status.handler(uploads.status)
const terminate = impl.terminate.handler(uploads.terminate)

export const adminUploadsRouter = {
  ...createImpl.router({ create }),
  ...impl.router({ append, status, terminate }),
}
