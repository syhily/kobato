import { describe, expect, it } from 'vitest'

import { RUM_RELAY_CLIENT_TOKEN, frontendRumBootstrapSchema } from '../../../../../src/floor/settings/telemetry/rum'

describe('telemetry protocol vocabulary — browser rum bootstrap', () => {
  it('keeps the same-origin relay placeholder token stable', () => {
    expect(RUM_RELAY_CLIENT_TOKEN).toBe('kobato-relay')
  })

  it('accepts the browser bootstrap without endpoint or credential fields', () => {
    const parsed = frontendRumBootstrapSchema.parse({
      applicationId: 'kobato',
      service: 'kobato',
      environment: 'production',
      sessionSampleRate: 0,
      clientIdentity: 'anonymous',
    })
    expect(parsed).not.toHaveProperty('endpoint')
    expect(parsed).not.toHaveProperty('clientToken')
  })
})
