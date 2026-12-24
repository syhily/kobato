import {
  adminSettingsBootstrapOutputSchema,
  adminSettingsUpdateInput,
  adminSettingsUpdateOutput,
} from '@kobato/api/contracts/admin/settings'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminSettingsContract = {
  update: defineMutation({ access: 'admin' })
    .input(adminSettingsUpdateInput)
    .output(adminSettingsUpdateOutput)
    .meta(
      auditMeta(adminSettingsUpdateInput, adminSettingsUpdateOutput, {
        resourceType: 'setting',
        action: 'settings_updated',
        resourceId: (input) => input.section,
        details: (input) => ({ section: input.section }),
      }),
    ),
  bootstrap: defineQuery({ access: 'admin' }).output(adminSettingsBootstrapOutputSchema),
}
