import {
  adminRecallNotificationInput,
  adminRecallNotificationOutput,
  adminSendBroadcastInput,
  adminSendDirectInput,
  adminSendOutput,
} from '@kobato/api/contracts/admin/notifications'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const adminNotificationsContract = {
  sendDirect: defineMutation({ access: 'admin' }).input(adminSendDirectInput).output(adminSendOutput),
  sendBroadcast: defineMutation({ access: 'admin' }).input(adminSendBroadcastInput).output(adminSendOutput),
  recall: defineMutation({ access: 'admin' }).input(adminRecallNotificationInput).output(adminRecallNotificationOutput),
}
