import { type BrandingSlot } from '@kobato/api/floor/settings/sections/assets'
import { adminBrandingContract } from '@kobato/api/rpc/admin/branding'
import { clearBrandingAsset, uploadBrandingAsset } from '@kobato/server/domains/assets/management'
import { isBrandingSlot } from '@kobato/server/domains/assets/services/storage'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/services/record'
import { implementAdmin } from '@kobato/server/http/orpc-base'
import { claimStagedUpload } from '@kobato/server/http/staged-upload-claim'
import { ActionFailure, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { readFile } from 'node:fs/promises'

const log = getLogger('branding.controller')

const impl = implementAdmin(adminBrandingContract)

const clear = impl.clear.handler(async ({ input, context }) => {
  const slot = input.slot
  if (!isBrandingSlot(slot)) {
    throw new ActionFailure(400, descriptorFor('branding.error.unknownSlot'))
  }
  await clearBrandingAsset(context.db, slot)
  recordAuditEventFromContext(context, {
    action: 'branding_cleared',
    resourceType: 'branding',
    resourceId: slot,
  })
  log.info('Branding cleared', { slot })
  return { slot, success: true }
})

const upload = impl.upload.handler(async ({ input, context, signal }) => {
  const { slot, ref, size } = await claimStagedUpload(
    context,
    { id: input.uploadId, scope: 'admin', kind: 'branding', ownerKey: context.viewer.id, signal },
    async (claimed) => {
      const rawSlot: string = claimed.payload.slot
      if (!isBrandingSlot(rawSlot)) {
        throw new Error(`unknown branding slot ${rawSlot}`)
      }
      const slot: BrandingSlot = rawSlot
      const buffer = await readFile(claimed.path)
      const ref = await uploadBrandingAsset(context.db, slot, buffer)
      return { slot, ref, size: buffer.length }
    },
  )
  recordAuditEventFromContext(context, {
    action: 'branding_uploaded',
    resourceType: 'branding',
    resourceId: slot,
    details: { size },
  })
  log.info('Branding uploaded', { slot, size })
  return { slot, ref }
})

export const adminBrandingRouter = impl.router({ clear, upload })
