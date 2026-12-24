import { apiContract } from '@kobato/api/contract'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { getKobatoMeta } from '@kobato/api/rpc/define-procedure'
import { ProcedureContract } from '@orpc/contract'
import { describe, expect, expectTypeOf, it } from 'vitest'

const EXPECTED_KEYS = [
  'public.analytics.recordDeviceEnv',
  'admin.backup.download',
  'admin.music.proxyCover',
  'admin.music.proxyAudio',
  'public.webmentions.receive',
  'public.observability.rumIntake',
]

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

function csrfExemptMetaOf(leaf: unknown): unknown {
  return unsafeCast<{ '~orpc': { meta: { kobato?: { csrfExempt?: unknown } } } }>(leaf)['~orpc'].meta.kobato?.csrfExempt
}

describe('csrfExempt metadata', () => {
  it('marks exactly the legacy no-CSRF procedures', () => {
    const marked = [...leavesOf(unsafeCast<Record<string, unknown>>(apiContract)).entries()]
      .filter(([, leaf]) => csrfExemptMetaOf(leaf) === true)
      .map(([key]) => key)
      .sort()
    expect(marked).toEqual([...EXPECTED_KEYS].sort())
  })

  it('stores csrfExempt in kobato meta without publicRead', () => {
    expect(getKobatoMeta(apiContract.public.analytics.recordDeviceEnv)).toMatchObject({ csrfExempt: true })
    expect(getKobatoMeta(apiContract.public.analytics.recordDeviceEnv)?.publicRead).toBeUndefined()
    expectTypeOf(getKobatoMeta(apiContract.admin.backup.download)?.csrfExempt).toEqualTypeOf<true | undefined>()
  })
})
