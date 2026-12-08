import { accountContract } from '@kobato/api/account-contract'
import { apiContract } from '@kobato/api/contract'
import { collectRpcMetadata, rpcPathsForMetaFlag } from '@kobato/api/rpc/metadata'
import { rpcPathsForMetaFlagIn } from '@kobato/api/rpc/metadata-from-contract'
import { TELEMETRY_EXCLUDED_RPC_PATHS } from '@kobato/api/rpc/telemetry'
import { describe, expect, it } from 'vitest'

function markedPaths(flag: 'installGateExempt' | 'telemetryExcluded'): string[] {
  return collectRpcMetadata((meta, path) => {
    if (typeof meta === 'object' && meta !== null && flag in meta && Reflect.get(meta, flag) === true) {
      return path
    }
    return undefined
  }).sort()
}

describe('install-gate and telemetry metadata', () => {
  it('exempts exactly the setup surface, bootstrap, the branding assets, RUM status, and the two inbound protocols from the install gate', () => {
    expect(markedPaths('installGateExempt')).toEqual([
      '/rpc/account/setup/install',
      '/rpc/account/setup/restore',
      '/rpc/account/setup/status',
      '/rpc/account/setup/uploads/append',
      '/rpc/account/setup/uploads/create',
      '/rpc/account/setup/uploads/status',
      '/rpc/account/setup/uploads/terminate',
      '/rpc/account/setup/verifyToken',
      '/rpc/public/branding/asset',
      '/rpc/public/content/bootstrap',
      '/rpc/public/observability/rumIntake',
      '/rpc/public/observability/rumStatus',
      '/rpc/public/webmentions/receive',
    ])
  })

  it('excludes exactly the device beacon, realtime events, RUM status, and the RUM intake from self telemetry', () => {
    expect(markedPaths('telemetryExcluded')).toEqual([...TELEMETRY_EXCLUDED_RPC_PATHS].sort())
    expect(markedPaths('telemetryExcluded')).toEqual([
      '/rpc/admin/analytics/events',
      '/rpc/public/analytics/recordDeviceEnv',
      '/rpc/public/observability/rumIntake',
      '/rpc/public/observability/rumStatus',
    ])
  })

  it('composes independent metadata on RUM status instead of splitting declarations', () => {
    expect(apiContract.public.observability.rumStatus['~orpc'].meta.kobato).toEqual({
      publicRead: true,
      installGateExempt: true,
      telemetryExcluded: true,
    })
  })
})

describe('rpcPathsForMetaFlag and rpcPathsForMetaFlagIn', () => {
  it('yields exactly the /rpc/<group>/… paths of every procedure whose boolean meta flag is true', () => {
    expect([...rpcPathsForMetaFlag('installGateExempt')].sort()).toEqual(markedPaths('installGateExempt'))
    expect([...rpcPathsForMetaFlag('telemetryExcluded')].sort()).toEqual(markedPaths('telemetryExcluded'))
  })

  it('yields an empty set when the walked contract tree sets the flag on no procedure', () => {
    expect(rpcPathsForMetaFlagIn(accountContract, 'publicRead').size).toBe(0)
  })

  it('answers only boolean-true flag keys', () => {
    // @ts-expect-error — requestTimeoutMs is a number override, not a boolean-true flag
    expect(rpcPathsForMetaFlag('requestTimeoutMs').size).toBe(0)
    // @ts-expect-error — requestTimeoutMs is a number override, not a boolean-true flag
    expect(rpcPathsForMetaFlagIn(accountContract, 'requestTimeoutMs').size).toBe(0)
  })
})
