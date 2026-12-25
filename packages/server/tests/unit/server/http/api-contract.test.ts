import { apiContract } from '@kobato/api/contract'
import { getKobatoMeta } from '@kobato/api/rpc/define-procedure'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { apiRouter } from '@kobato/server/http/api-router'
import { ProcedureContract } from '@orpc/contract'
import { Procedure } from '@orpc/server'
import { describe, expect, it } from 'vitest'

type Entry = [string, object]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function contractEntries(value: unknown, prefix = '', out: Entry[] = []): Entry[] {
  if (value instanceof ProcedureContract) {
    out.push([prefix, value])
    return out
  }
  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value)) {
      contractEntries(child, prefix === '' ? key : `${prefix}.${key}`, out)
    }
  }
  return out
}

function implementedEntries(value: unknown, prefix = '', out: Entry[] = []): Entry[] {
  if (value instanceof Procedure) {
    out.push([prefix, value])
    return out
  }
  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value)) {
      implementedEntries(child, prefix === '' ? key : `${prefix}.${key}`, out)
    }
  }
  return out
}

interface ProcDef {
  inputSchemas?: unknown[]
  outputSchemas?: unknown[]
  meta: Parameters<typeof getKobatoMeta>[0]['~orpc']['meta']
}

function def(procedure: object): { '~orpc': ProcDef } {
  return testFixture<{ '~orpc': ProcDef }>(procedure)
}

describe('apiContract ⇄ apiRouter full parity', () => {
  const contracts = new Map(contractEntries(apiContract))
  const implemented = new Map(implementedEntries(apiRouter))

  it('implements exactly the same procedure keys across every domain', () => {
    expect(contracts.size).toBeGreaterThan(150)
    expect([...implemented.keys()].sort()).toEqual([...contracts.keys()].sort())
  })

  it.each([...contracts.entries()])('%s keeps meta and schema identity', (key) => {
    const contract = contracts.get(key)!
    const procedure = implemented.get(key)!
    expect(def(procedure)['~orpc'].inputSchemas?.[0]).toBe(def(contract)['~orpc'].inputSchemas?.[0])
    expect(def(procedure)['~orpc'].outputSchemas?.[0]).toBe(def(contract)['~orpc'].outputSchemas?.[0])
    expect(getKobatoMeta(def(procedure))).toEqual(getKobatoMeta(def(contract)))
  })
})
