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
  status: defineQuery({ access: 'public' }).input(authStatusInput).output(authStatusOutputSchema),
  identify: defineMutation({ access: 'public' }).input(authIdentifyInput).output(authIdentifyOutputSchema),
  login: defineMutation({ access: 'public' }).input(authLoginInput).output(authFlowOutputSchema),
  logout: defineMutation({ access: 'public' }).input(authLogoutInput).output(authFlowOutputSchema),
  magicLink: defineMutation({ access: 'public' }).input(authMagicLinkInput).output(authFlowOutputSchema),
  otpVerify: defineMutation({ access: 'public' }).input(authOtpVerifyInput).output(authFlowOutputSchema),
  otpResend: defineMutation({ access: 'public' }).input(authOtpResendInput).output(authFlowOutputSchema),
  otpCancel: defineMutation({ access: 'public' }).input(authOtpCancelInput).output(authFlowOutputSchema),
  passwordResetRequest: defineMutation({ access: 'public' })
    .input(authPasswordResetRequestInput)
    .output(authFlowOutputSchema),
  passwordReset: defineMutation({ access: 'public' }).input(authPasswordResetInput).output(authFlowOutputSchema),
}
