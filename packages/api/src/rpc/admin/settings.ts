import {
  adminSettingsBootstrapOutputSchema,
  adminSettingsUpdateInput,
  adminSettingsUpdateOutput,
} from '../../contracts/admin/settings'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminSettingsContract = {
  update: defineMutation().input(adminSettingsUpdateInput).output(adminSettingsUpdateOutput),
  bootstrap: defineQuery().output(adminSettingsBootstrapOutputSchema),
}
