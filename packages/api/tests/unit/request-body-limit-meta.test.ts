import { apiContract } from '@kobato/api/contract'
import { collectRpcMetadata } from '@kobato/api/rpc/metadata'
import { describe, expect, it } from 'vitest'

const EXPECTED = new Map([
  ['/rpc/admin/backup/uploadRestoreDecrypt', { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' }],
  ['/rpc/admin/branding/upload', { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' }],
  ['/rpc/admin/fonts/uploadCanvas', { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' }],
  ['/rpc/admin/fonts/upload', { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' }],
  ['/rpc/admin/geoip/upload', { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' }],
  ['/rpc/admin/backup/uploadRestore', { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' }],
  ['/rpc/admin/images/upload', { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' }],
  ['/rpc/account/setup/restore', { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' }],
  ['/rpc/account/setup/uploads/create', { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' }],
  ['/rpc/admin/uploads/create', { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' }],
  ['/rpc/public/analytics/recordDeviceEnv', { maxBytes: 4 * 1024, messageKey: 'error.api.payloadTooLarge' }],
  ['/rpc/public/observability/rumIntake', { maxBytes: 2 * 1024 * 1024, messageKey: 'error.api.payloadTooLarge' }],
])

describe('requestBodyLimit metadata', () => {
  it('declares every first-party upload cap once on its procedure', () => {
    const limits = collectRpcMetadata(apiContract, (meta, path) => {
      if (typeof meta !== 'object' || meta === null || !('requestBodyLimit' in meta)) {
        return undefined
      }
      return [path, meta.requestBodyLimit] as const
    })
    expect(new Map(limits)).toEqual(EXPECTED)
  })
})
