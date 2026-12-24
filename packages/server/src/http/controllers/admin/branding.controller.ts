import { adminBrandingContract } from '@kobato/api/rpc/admin/branding'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { clearBrandingAsset, uploadBrandingAsset } from '@kobato/server/domains/media/branding/management'
import { assertBrandingSlot } from '@kobato/server/domains/media/branding/storage'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { claimStagedUpload } from '@kobato/server/http/staged-upload-claim'
import { getLogger } from '@kobato/server/infra/logger'
import { readFile } from 'node:fs/promises'

const log = getLogger('branding.controller')

const impl = implementForAccess(adminBrandingContract, 'admin')

const clear = impl.clear.handler(async ({ input, context }) => {
  const slot = assertBrandingSlot(input.slot)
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
      const slot = assertBrandingSlot(claimed.payload.slot)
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
