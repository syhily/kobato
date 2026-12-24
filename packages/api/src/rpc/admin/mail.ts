import { adminMailSendTestInput, adminMailSendTestOutputDto } from '../../contracts/admin/mail'
import { defineProcedure } from '../define-procedure'

export const adminMailContract = {
  sendTest: defineProcedure({ method: 'POST', path: '/admin/mail/send-test' })
    .input(adminMailSendTestInput)
    .output(adminMailSendTestOutputDto),
}
