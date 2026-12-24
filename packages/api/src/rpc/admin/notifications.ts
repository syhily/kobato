import {
  adminRecallNotificationInput,
  adminRecallNotificationOutput,
  adminSendBroadcastInput,
  adminSendDirectInput,
  adminSendOutput,
} from '@kobato/api/contracts/admin/notifications'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const adminNotificationsContract = {
  sendDirect: defineMutation().input(adminSendDirectInput).output(adminSendOutput),
  sendBroadcast: defineMutation().input(adminSendBroadcastInput).output(adminSendOutput),
  recall: defineMutation().input(adminRecallNotificationInput).output(adminRecallNotificationOutput),
}
