import { adminMailSendTestInput, adminMailSendTestOutputDto } from '@kobato/api/contracts/admin/mail'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const adminMailContract = {
  sendTest: defineMutation({ access: 'admin' })
    .input(adminMailSendTestInput)
    .output(adminMailSendTestOutputDto)
    .meta(
      auditMeta(adminMailSendTestInput, adminMailSendTestOutputDto, {
        resourceType: 'mail',
        action: 'test_mail_sent',
        details: (input) => ({ email: input.to }),
      }),
    ),
}
