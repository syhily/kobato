import { describe, expect, it } from 'vitest'

import { TRACE_LOG_STREAM } from '../../../../../../src/floor/settings/telemetry/logs'
import {
  isTraceMetricStreamName,
  TRACE_METRIC_NAMES,
  TRACE_METRIC_STREAM_PREFIXES,
} from '../../../../../../src/floor/settings/telemetry/metrics'
import {
  RUM_PRIVACY_PIPELINE_DESCRIPTION,
  RUM_PRIVACY_PIPELINE_NAME,
  RUM_PRIVACY_VERSION_MARKER,
  RUM_PRIVACY_VRL_SHA256,
  RUM_STREAM_NAME,
} from '../../../../../../src/floor/settings/telemetry/pipeline'

describe('telemetry protocol vocabulary — OpenObserve identity', () => {
  it('recognises every declared metric stream family', () => {
    for (const prefix of TRACE_METRIC_STREAM_PREFIXES) {
      expect(isTraceMetricStreamName(`${prefix}probe`), prefix).toBe(true)
    }
    expect(isTraceMetricStreamName('foreign_stream')).toBe(false)
    expect(TRACE_METRIC_NAMES.httpServerDuration).toBe('http.server.duration')
  })

  it('pins the shared OpenObserve stream and privacy-pipeline identity', () => {
    expect(RUM_STREAM_NAME).toBe('_rumdata')
    expect(TRACE_LOG_STREAM).toBe('kobato_logs')
    expect(RUM_PRIVACY_PIPELINE_NAME).toBe('kobato_rum_privacy')
    expect(RUM_PRIVACY_VERSION_MARKER).toMatch(/^allowlist-version=\d+$/)
    expect(RUM_PRIVACY_VRL_SHA256).toMatch(/^[a-f0-9]{64}$/)
    expect(RUM_PRIVACY_PIPELINE_DESCRIPTION).toContain(RUM_PRIVACY_VERSION_MARKER)
    expect(RUM_PRIVACY_PIPELINE_DESCRIPTION).toContain(`vrl-sha256=${RUM_PRIVACY_VRL_SHA256}`)
  })
})
