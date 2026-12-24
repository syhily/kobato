import {
  adminSettingsBootstrapOutputSchema,
  adminSettingsUpdateInput,
  adminSettingsUpdateOutput,
} from '@kobato/api/contracts/admin/settings'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminSettingsContract = {
  update: defineMutation().input(adminSettingsUpdateInput).output(adminSettingsUpdateOutput),
  bootstrap: defineQuery().output(adminSettingsBootstrapOutputSchema),
}
