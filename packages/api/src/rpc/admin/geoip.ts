import {
  adminGeoipStatusInput,
  adminGeoipStatusOutputDto,
  adminGeoipUpdateInput,
  adminGeoipUpdateOutputDto,
  adminGeoipUploadInput,
  adminGeoipUploadOutputDto,
} from '@kobato/api/contracts/admin/geoip'
import { defineProcedure } from '@kobato/api/rpc/define-procedure'

export const adminGeoipContract = {
  status: defineProcedure({ method: 'GET', path: '/admin/geoip/status' })
    .input(adminGeoipStatusInput)
    .output(adminGeoipStatusOutputDto),
  update: defineProcedure({ method: 'POST', path: '/admin/geoip/update' })
    .input(adminGeoipUpdateInput)
    .output(adminGeoipUpdateOutputDto),
  upload: defineProcedure(
    { method: 'POST', path: '/admin/maxmind/upload' },
    {
      requestTimeoutMs: 30 * 60_000,
      requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
    },
  )
    .input(adminGeoipUploadInput)
    .output(adminGeoipUploadOutputDto),
}
