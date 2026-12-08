import type { RpcProcedureMeta } from '@kobato/api/rpc/define-procedure'

import { apiContract } from '@kobato/api/contract'
import { TUS_APPEND_TIMEOUT_MS } from '@kobato/api/contracts/primitives'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { defineProcedure } from '@kobato/api/rpc/define-procedure'
import { ProcedureContract } from '@orpc/contract'
import { describe, expect, expectTypeOf, it } from 'vitest'

const EXPECTED = new Map([
  ['admin.backup.uploadRestore', 1_800_000],
  ['admin.backup.uploadRestoreDecrypt', 1_800_000],
  ['admin.backup.create', 1_800_000],
  ['admin.backup.restore', 1_800_000],
  ['admin.branding.upload', 1_800_000],
  ['admin.fonts.upload', 1_800_000],
  ['admin.fonts.uploadCanvas', 1_800_000],
  ['admin.geoip.upload', 1_800_000],
  ['account.setup.restore', 1_800_000],
  ['admin.uploads.append', TUS_APPEND_TIMEOUT_MS],
  ['account.setup.uploads.append', TUS_APPEND_TIMEOUT_MS],
])

function leavesOf(tree: Record<string, unknown>, prefix = ''): Map<string, unknown> {
  const leaves = new Map<string, unknown>()
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === '' ? key : `${prefix}.${key}`
    if (value instanceof ProcedureContract) {
      leaves.set(path, value)
    } else if (typeof value === 'object' && value !== null) {
      for (const [nestedPath, nestedLeaf] of leavesOf(unsafeCast<Record<string, unknown>>(value), path)) {
        leaves.set(nestedPath, nestedLeaf)
      }
    }
  }
  return leaves
}

describe('requestTimeoutMs metadata', () => {
  it('marks exactly the in-request long jobs and the interactive admin uploads with a 30-minute budget', () => {
    const marked = [...leavesOf(unsafeCast<Record<string, unknown>>(apiContract)).entries()]
      .filter(([, leaf]) => {
        const kobato = unsafeCast<{ '~orpc': { meta: { kobato?: object } } }>(leaf)['~orpc'].meta.kobato
        return kobato !== undefined && 'requestTimeoutMs' in kobato
      })
      .map(([key, leaf]) => {
        const proc = unsafeCast<{ '~orpc': { meta: { kobato?: { requestTimeoutMs?: number } } } }>(leaf)
        return [key, proc['~orpc'].meta.kobato?.requestTimeoutMs] as const
      })
    expect(new Map(marked)).toEqual(EXPECTED)
  })

  it('pins the literal meta type and validates the declaration', () => {
    expectTypeOf(apiContract.admin.backup.uploadRestore['~orpc'].meta.kobato).toExtend<RpcProcedureMeta>()
    expectTypeOf(apiContract.account.setup.restore['~orpc'].meta.kobato.requestTimeoutMs).toEqualTypeOf<number>()
    expect('requestTimeoutMs' in apiContract.public.observability.rumIntake['~orpc'].meta.kobato).toBe(false)
    expect(() => defineProcedure({ method: 'POST', path: '/setup/other' }, { requestTimeoutMs: 0 })).toThrow(RangeError)
    expect(() => defineProcedure({ method: 'POST', path: '/setup/other' }, { requestTimeoutMs: 1.5 })).toThrow(
      RangeError,
    )
  })
})
