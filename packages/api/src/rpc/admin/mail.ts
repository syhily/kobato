import { adminMailSendTestInput, adminMailSendTestOutputDto } from '../../contracts/admin/mail'
import { defineMutation } from '../define-procedure'

export const adminMailContract = {
  sendTest: defineMutation().input(adminMailSendTestInput).output(adminMailSendTestOutputDto),
}
