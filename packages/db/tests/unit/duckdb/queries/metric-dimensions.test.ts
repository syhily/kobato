import { METRIC_TYPES } from '@kobato/api/contracts/admin/analytics'
import { describe, expect, it } from 'vitest'

import { METRIC_DIMENSIONS, dimensionWhere } from '../../../../src/duckdb/queries/metric-dimensions'
import { compileAnalyticsQuery, createAnalyticsQuery, createEnvMetricQuery } from '../../../../src/duckdb/query'
import { accessEvents } from '../../../../src/duckdb/schema'

const ENV_DIMENSIONS = ['screen', 'viewport', 'dpr', 'touch', 'colorScheme', 'netEffectiveType']

function envDimensionSql(type: 'dpr' | 'touch'): string {
  const dimension = METRIC_DIMENSIONS[type]
  if (dimension.source !== 'env') {
    throw new Error(`${type} is not an env dimension`)
  }
  return compileAnalyticsQuery(createEnvMetricQuery({ bucket: dimension.select })).sql
}

describe('METRIC_DIMENSIONS registry', () => {
  it('has exactly one definition per metric type', () => {
    expect(Object.keys(METRIC_DIMENSIONS).sort()).toEqual([...METRIC_TYPES].sort())
  })

  it('classifies blob dimensions and environment dimensions explicitly', () => {
    const env = METRIC_TYPES.filter((type) => METRIC_DIMENSIONS[type].source === 'env')
    expect([...env].sort()).toEqual([...ENV_DIMENSIONS].sort())

    for (const type of METRIC_TYPES) {
      const dimension = METRIC_DIMENSIONS[type]
      if (dimension.source === 'events') {
        expect(dimension.column).toMatch(/^blob\d+$/)
      } else {
        expect(dimension.select).toBeDefined()
      }
    }
  })

  it('binds the environment filter values instead of inlining them', () => {
    const compiled = compileAnalyticsQuery(
      createAnalyticsQuery({ path: accessEvents.blob1 }).where(
        dimensionWhere(METRIC_DIMENSIONS.viewport, ['≤480', '≤768']),
      ),
    )

    expect(compiled.sql).toContain('device_env_client')
    expect(compiled.sql).toMatch(/in \(\$\d+, \$\d+\)/)
    expect(compiled.params).toEqual(['≤480', '≤768'])
  })

  it('emits locale-neutral bucket tokens (the UI owns their labels)', () => {
    const dpr = envDimensionSql('dpr')
    expect(dpr).toContain("'other'")
    expect(dpr).not.toMatch(/[\u4e00-\u9fff]/)

    const touch = envDimensionSql('touch')
    for (const token of ["'none'", "'1-5'", "'6-10'", "'many'"]) {
      expect(touch).toContain(token)
    }
    expect(touch).not.toMatch(/[\u4e00-\u9fff]/)
  })

  it('targets the blob column for a blob dimension filter', () => {
    const compiled = compileAnalyticsQuery(
      createAnalyticsQuery({ path: accessEvents.blob1 }).where(dimensionWhere(METRIC_DIMENSIONS.country, ['US'])),
    )

    expect(compiled.sql).toContain('access_events.blob7 in (')
    expect(compiled.params).toEqual(['US'])
  })
})
