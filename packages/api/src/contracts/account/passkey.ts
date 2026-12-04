import { isRecord } from '@kobato/api/floor/utils/type-guards'
import z from 'zod'

export const passkeyAuthBeginInputSchema = z.object({
  email: z.email().optional(),
})
export type PasskeyAuthBeginInput = z.input<typeof passkeyAuthBeginInputSchema>

export interface PasskeyRequestOptions {
  challenge: string
}

export const passkeyRequestOptionsSchema = z.custom<PasskeyRequestOptions>(
  (value) => isRecord(value) && typeof value.challenge === 'string',
  'malformed passkey request options',
)

export const accountPasskeyListOutputSchema = z.object({
  credentials: z.array(
    z.object({
      id: z.string().trim(),
      deviceName: z.string().trim().nullable(),
      createdAt: z.string().trim(),
      backedUp: z.boolean(),
    }),
  ),
})
export type AccountPasskeyListOutput = z.output<typeof accountPasskeyListOutputSchema>

export const accountPasskeyRegisterBeginInput = z.object({ deviceName: z.string().trim().max(100).optional() })
export type AccountPasskeyRegisterBeginInput = z.output<typeof accountPasskeyRegisterBeginInput>

export const accountPasskeyRegisterBeginOutputSchema = z.object({ options: passkeyRequestOptionsSchema })
export type AccountPasskeyRegisterBeginOutput = z.output<typeof accountPasskeyRegisterBeginOutputSchema>

export const passkeyAuthBeginOutputSchema = z.object({ options: passkeyRequestOptionsSchema })
export type PasskeyAuthBeginOutput = z.output<typeof passkeyAuthBeginOutputSchema>

export interface PasskeyRegistrationResponse {
  id: string
  rawId: string
  type: string
  response: { clientDataJSON: string; attestationObject: string }
}

export function isPasskeyRegistrationResponse(value: unknown): value is PasskeyRegistrationResponse {
  if (!isRecord(value)) {
    return false
  }
  const response = value.response
  return (
    typeof value.id === 'string' &&
    typeof value.rawId === 'string' &&
    typeof value.type === 'string' &&
    isRecord(response) &&
    typeof response.clientDataJSON === 'string' &&
    typeof response.attestationObject === 'string'
  )
}

export const accountPasskeyRegisterFinishInput = z.object({
  response: z.custom<PasskeyRegistrationResponse>(
    isPasskeyRegistrationResponse,
    'malformed passkey registration response',
  ),
  deviceName: z.string().trim().max(100).optional(),
  challenge: z.string().trim().min(1),
})
export type AccountPasskeyRegisterFinishInput = z.output<typeof accountPasskeyRegisterFinishInput>

export const accountPasskeyDeleteInput = z.object({ credentialId: z.string().trim().min(1) })
export type AccountPasskeyDeleteInput = z.output<typeof accountPasskeyDeleteInput>
