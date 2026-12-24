import { deviceEnvBeaconOutputSchema, deviceEnvBeaconSchema } from '../../contracts/public/analytics'
import { defineMutation } from '../define-procedure'

export const PUBLIC_ANALYTICS_RECORD_DEVICE_ENV_RPC_PATH = '/rpc/public/analytics/recordDeviceEnv'

export const publicAnalyticsContract = {
  recordDeviceEnv: defineMutation({
    csrfExempt: true,
    requestBodyLimit: { maxBytes: 4 * 1024, messageKey: 'error.api.payloadTooLarge' },
    telemetryExcluded: true,
  })
    .input(deviceEnvBeaconSchema)
    .output(deviceEnvBeaconOutputSchema),
}
