import {
  observabilityProvisionInputSchema,
  observabilityProvisionOutputSchema,
  observabilityStatusInputSchema,
  observabilityStatusOutputSchema,
  observabilityTestConnectionInputSchema,
  observabilityTestConnectionOutputSchema,
} from '@kobato/api/contracts/admin/observability'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminObservabilityContract = {
  testConnection: defineMutation({ access: 'admin' })
    .input(observabilityTestConnectionInputSchema)
    .output(observabilityTestConnectionOutputSchema),
  provision: defineMutation({ access: 'admin' })
    .input(observabilityProvisionInputSchema)
    .output(observabilityProvisionOutputSchema),
  status: defineQuery({ access: 'admin' })
    .input(observabilityStatusInputSchema)
    .output(observabilityStatusOutputSchema),
}
