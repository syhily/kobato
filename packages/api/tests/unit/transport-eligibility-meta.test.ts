import { describe, expect, it } from 'vitest'

import { accountContract } from '../../src/account-contract'
import { apiContract } from '../../src/contract'
import { getKobatoMeta } from '../../src/rpc/define-procedure'
import { collectRpcMetadata, rpcPathsForMetaFlag, TELEMETRY_EXCLUDED_RPC_PATHS } from '../../src/rpc/metadata'

function markedPaths(flag: 'installGateExempt' | 'telemetryExcluded'): string[] {
  return collectRpcMetadata(apiContract, (meta, path) => {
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
    expect(getKobatoMeta(apiContract.public.observability.rumStatus)).toEqual({
      publicRead: true,
      installGateExempt: true,
      telemetryExcluded: true,
      httpMethod: 'GET',
    })
  })
})

describe('rpcPathsForMetaFlag', () => {
  it('yields exactly the /rpc/<group>/… paths of every procedure whose boolean meta flag is true', () => {
    expect([...rpcPathsForMetaFlag('installGateExempt', apiContract)].sort()).toEqual(markedPaths('installGateExempt'))
    expect([...rpcPathsForMetaFlag('telemetryExcluded', apiContract)].sort()).toEqual(markedPaths('telemetryExcluded'))
  })

  it('yields an empty set when the walked contract tree sets the flag on no procedure', () => {
    expect(rpcPathsForMetaFlag('publicRead', accountContract).size).toBe(0)
  })

  it('answers only boolean-true flag keys', () => {
    // @ts-expect-error — requestTimeoutMs is a number override, not a boolean-true flag
    expect(rpcPathsForMetaFlag('requestTimeoutMs', apiContract).size).toBe(0)
  })
})
