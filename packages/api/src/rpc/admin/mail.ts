import { adminMailSendTestInput, adminMailSendTestOutputDto } from '@kobato/api/contracts/admin/mail'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const adminMailContract = {
  sendTest: defineMutation({ access: 'admin' }).input(adminMailSendTestInput).output(adminMailSendTestOutputDto),
}
