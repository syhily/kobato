import { REQUEST_TIMEOUT_PATH_PREFIXES_MS } from '@kobato/api/client/request-timeout'
import { apiContract } from '@kobato/api/contract'
import { TUS_APPEND_TIMEOUT_MS } from '@kobato/api/contracts/primitives'
import { defineMutation, getKobatoMeta } from '@kobato/api/rpc/define-procedure'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { ProcedureContract } from '@orpc/contract'
import { describe, expect, it } from 'vitest'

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
      for (const [nestedPath, nestedLeaf] of leavesOf(testFixture<Record<string, unknown>>(value), path)) {
        leaves.set(nestedPath, nestedLeaf)
      }
    }
  }
  return leaves
}

describe('requestTimeoutMs metadata', () => {
  it('marks exactly the in-request long jobs and the interactive admin uploads with a 30-minute budget', () => {
    const marked = [...leavesOf(testFixture<Record<string, unknown>>(apiContract)).entries()]
      .filter(([, leaf]) => {
        const kobato = testFixture<{ '~orpc': { meta: { kobato?: object } } }>(leaf)['~orpc'].meta.kobato
        return kobato !== undefined && 'requestTimeoutMs' in kobato
      })
      .map(([key, leaf]) => {
        const proc = testFixture<{ '~orpc': { meta: { kobato?: { requestTimeoutMs?: number } } } }>(leaf)
        return [key, proc['~orpc'].meta.kobato?.requestTimeoutMs] as const
      })
    expect(new Map(marked)).toEqual(EXPECTED)
  })

  it('reads timeout budgets and validates the declaration', () => {
    expect(getKobatoMeta(apiContract.admin.backup.uploadRestore)?.requestTimeoutMs).toBe(1_800_000)
    expect(getKobatoMeta(apiContract.public.observability.rumIntake)?.requestTimeoutMs).toBeUndefined()
    expect(() => defineMutation({ requestTimeoutMs: 0 })).toThrow(RangeError)
    expect(() => defineMutation({ requestTimeoutMs: 1.5 })).toThrow(RangeError)
  })

  it('keeps the client timeout prefix table in sync with procedure requestTimeoutMs metadata', () => {
    const fromMeta = [...EXPECTED.entries()]
      .filter(([, ms]) => ms !== TUS_APPEND_TIMEOUT_MS)
      .map(([key, ms]) => [`/rpc/${key.replaceAll('.', '/')}`, ms] as [string, number])
      .sort((a, b) => a[0].localeCompare(b[0]))
    expect([...REQUEST_TIMEOUT_PATH_PREFIXES_MS].sort((a, b) => a[0].localeCompare(b[0]))).toEqual(fromMeta)
  })
})
