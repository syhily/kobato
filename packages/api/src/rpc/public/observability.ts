import {
  publicRumStatusInputSchema,
  publicRumStatusOutputSchema,
  rumIntakeInputSchema,
  rumIntakeOutputSchema,
} from '../../contracts/public/observability'
import { defineMutation, defineQuery } from '../define-procedure'

export const publicObservabilityContract = {
  rumStatus: defineQuery({ publicRead: true, installGateExempt: true, telemetryExcluded: true })
    .input(publicRumStatusInputSchema)
    .output(publicRumStatusOutputSchema),
  rumIntake: defineMutation({
    csrfExempt: true,
    installGateExempt: true,
    telemetryExcluded: true,
    requestBodyLimit: { maxBytes: 2 * 1024 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(rumIntakeInputSchema)
    .output(rumIntakeOutputSchema),
}
