import {
  adminGeoipStatusInput,
  adminGeoipStatusOutputDto,
  adminGeoipUpdateInput,
  adminGeoipUpdateOutputDto,
  adminGeoipUploadInput,
  adminGeoipUploadOutputDto,
} from '@kobato/api/contracts/admin/geoip'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminGeoipContract = {
  status: defineQuery({ access: 'admin' }).input(adminGeoipStatusInput).output(adminGeoipStatusOutputDto),
  update: defineMutation({ access: 'admin' }).input(adminGeoipUpdateInput).output(adminGeoipUpdateOutputDto),
  upload: defineMutation({
    access: 'admin',
    requestTimeoutMs: 30 * 60_000,
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminGeoipUploadInput)
    .output(adminGeoipUploadOutputDto),
}
