import {
  adminSettingsBootstrapOutputSchema,
  adminSettingsUpdateInput,
  adminSettingsUpdateOutput,
} from '@kobato/api/contracts/admin/settings'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminSettingsContract = {
  update: defineMutation({ access: 'admin' }).input(adminSettingsUpdateInput).output(adminSettingsUpdateOutput),
  bootstrap: defineQuery({ access: 'admin' }).output(adminSettingsBootstrapOutputSchema),
}
