import { deployedBaselineJson, parseDeployedBaseline } from '@kobato/fonts/scripts/bench/suite/page-cost'
import { syntheticResults } from '@kobato/fonts/tests/unit/scripts/bench/results-fixture'
import { describe, expect, it } from 'vitest'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

describe('the deployed-package baseline', () => {
  it('reads back in the shape a fresh measurement records', () => {
    const measured = syntheticResults().pageCost.deployed
    const json = deployedBaselineJson(measured)
    const parsed: unknown = JSON.parse(json)
    if (!isRecord(parsed)) {
      throw new Error('deployedBaselineJson did not serialize into a JSON record')
    }
    expect(Object.keys(parsed)).toEqual([
      'schemaVersion',
      'measured',
      'source',
      'font',
      'chunks',
      'chunkBytes',
      'cssBytes',
      'corpora',
    ])
    expect(parseDeployedBaseline(json)).toStrictEqual(measured)
  })

  it('rejects a malformed file', () => {
    expect(() => parseDeployedBaseline('{"schemaVersion": 2}')).toThrow(/malformed/)
    expect(() => parseDeployedBaseline('{"schemaVersion": 1, "measured": "2026-11-27"}')).toThrow(/malformed/)
    expect(() => parseDeployedBaseline('not json')).toThrow()
  })
})
