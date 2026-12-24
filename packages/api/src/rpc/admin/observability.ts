import {
  observabilityProvisionInputSchema,
  observabilityProvisionOutputSchema,
  observabilityStatusInputSchema,
  observabilityStatusOutputSchema,
  observabilityTestConnectionInputSchema,
  observabilityTestConnectionOutputSchema,
} from '../../contracts/admin/observability'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminObservabilityContract = {
  testConnection: defineMutation()
    .input(observabilityTestConnectionInputSchema)
    .output(observabilityTestConnectionOutputSchema),
  provision: defineMutation().input(observabilityProvisionInputSchema).output(observabilityProvisionOutputSchema),
  status: defineQuery().input(observabilityStatusInputSchema).output(observabilityStatusOutputSchema),
}
