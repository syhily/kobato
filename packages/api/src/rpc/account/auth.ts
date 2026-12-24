import {
  authFlowOutputSchema,
  authIdentifyInput,
  authIdentifyOutputSchema,
  authLoginInput,
  authLogoutInput,
  authMagicLinkInput,
  authOtpCancelInput,
  authOtpResendInput,
  authOtpVerifyInput,
  authPasswordResetInput,
  authPasswordResetRequestInput,
  authStatusInput,
  authStatusOutputSchema,
} from '@kobato/api/contracts/account/auth'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const accountAuthContract = {
  status: defineQuery().input(authStatusInput).output(authStatusOutputSchema),
  identify: defineMutation().input(authIdentifyInput).output(authIdentifyOutputSchema),
  login: defineMutation().input(authLoginInput).output(authFlowOutputSchema),
  logout: defineMutation().input(authLogoutInput).output(authFlowOutputSchema),
  magicLink: defineMutation().input(authMagicLinkInput).output(authFlowOutputSchema),
  otpVerify: defineMutation().input(authOtpVerifyInput).output(authFlowOutputSchema),
  otpResend: defineMutation().input(authOtpResendInput).output(authFlowOutputSchema),
  otpCancel: defineMutation().input(authOtpCancelInput).output(authFlowOutputSchema),
  passwordResetRequest: defineMutation().input(authPasswordResetRequestInput).output(authFlowOutputSchema),
  passwordReset: defineMutation().input(authPasswordResetInput).output(authFlowOutputSchema),
}
