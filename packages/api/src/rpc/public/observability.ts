import {
  publicRumStatusInputSchema,
  publicRumStatusOutputSchema,
  rumIntakeInputSchema,
  rumIntakeOutputSchema,
} from '@kobato/api/contracts/public/observability'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const publicObservabilityContract = {
  rumStatus: defineQuery({ access: 'public', publicRead: true, installGateExempt: true, telemetryExcluded: true })
    .input(publicRumStatusInputSchema)
    .output(publicRumStatusOutputSchema),
  rumIntake: defineMutation({
    access: 'public',
    csrfExempt: true,
    installGateExempt: true,
    telemetryExcluded: true,
    requestBodyLimit: { maxBytes: 2 * 1024 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(rumIntakeInputSchema)
    .output(rumIntakeOutputSchema),
}
