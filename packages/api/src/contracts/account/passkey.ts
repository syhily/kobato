import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const passkeyAuthBeginInputSchema = z.object({
  email: z.email().optional(),
})
export type PasskeyAuthBeginInput = z.input<typeof passkeyAuthBeginInputSchema>

const userVerificationSchema = z.enum(['discouraged', 'preferred', 'required'])
const authenticatorAttachmentSchema = z.enum(['cross-platform', 'platform'])
const descriptorSchema = z.object({
  id: verbatimStringSchema,
  type: verbatimStringSchema,
  transports: z.array(verbatimStringSchema).optional(),
})

export const passkeyCreationOptionsSchema = z.object({
  rp: z.object({ id: z.string().trim().optional(), name: z.string().trim() }),
  user: z.object({
    id: verbatimStringSchema,
    name: verbatimStringSchema,
    displayName: verbatimStringSchema,
  }),
  challenge: verbatimStringSchema,
  pubKeyCredParams: z.array(z.object({ alg: z.number(), type: z.literal('public-key') })),
  timeout: z.number().optional(),
  excludeCredentials: z.array(descriptorSchema).optional(),
  authenticatorSelection: z
    .object({
      authenticatorAttachment: z.optional(authenticatorAttachmentSchema),
      requireResidentKey: z.boolean().optional(),
      residentKey: z.optional(userVerificationSchema),
      userVerification: z.optional(userVerificationSchema),
    })
    .optional(),
  attestation: z.enum(['direct', 'enterprise', 'indirect', 'none']).optional(),
  extensions: z.object({ credProps: z.boolean().optional() }).optional(),
  hints: z.array(z.enum(['security-key', 'client-device', 'hybrid'])).optional(),
})

export const passkeyRequestOptionsSchema = z.object({
  challenge: verbatimStringSchema,
  timeout: z.number().optional(),
  rpId: z.string().trim().optional(),
  allowCredentials: z.array(descriptorSchema).optional(),
  userVerification: z.optional(userVerificationSchema),
  extensions: z.object({ credProps: z.boolean().optional() }).optional(),
  hints: z.array(z.enum(['security-key', 'client-device', 'hybrid'])).optional(),
})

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

export const accountPasskeyRegisterBeginOutputSchema = z.object({ options: passkeyCreationOptionsSchema })
export type AccountPasskeyRegisterBeginOutput = z.output<typeof accountPasskeyRegisterBeginOutputSchema>

export const passkeyAuthBeginOutputSchema = z.object({ options: passkeyRequestOptionsSchema })
export type PasskeyAuthBeginOutput = z.output<typeof passkeyAuthBeginOutputSchema>

const clientExtensionResultsSchema = z.object({
  appid: z.boolean().optional(),
  credProps: z.object({ rk: z.boolean().optional() }).optional(),
  hmacCreateSecret: z.boolean().optional(),
})

export const passkeyRegistrationResponseSchema = z.object({
  id: verbatimStringSchema,
  rawId: verbatimStringSchema,
  type: z.literal('public-key'),
  authenticatorAttachment: z.optional(authenticatorAttachmentSchema),
  clientExtensionResults: clientExtensionResultsSchema.default({}),
  response: z.object({
    clientDataJSON: verbatimStringSchema,
    attestationObject: verbatimStringSchema,
    authenticatorData: z.optional(verbatimStringSchema),
    publicKey: z.optional(verbatimStringSchema),
    transports: z.array(verbatimStringSchema).optional(),
    publicKeyAlgorithm: z.number().optional(),
  }),
})
export type PasskeyRegistrationResponse = z.output<typeof passkeyRegistrationResponseSchema>

export const passkeyAuthenticationResponseSchema = z.object({
  id: verbatimStringSchema,
  rawId: verbatimStringSchema,
  type: z.literal('public-key'),
  authenticatorAttachment: z.optional(authenticatorAttachmentSchema),
  clientExtensionResults: clientExtensionResultsSchema.default({}),
  response: z.object({
    clientDataJSON: verbatimStringSchema,
    authenticatorData: verbatimStringSchema,
    signature: verbatimStringSchema,
    userHandle: z.optional(verbatimStringSchema),
  }),
})
export type PasskeyAuthenticationResponse = z.output<typeof passkeyAuthenticationResponseSchema>

export function parsePasskeyAuthenticationResponse(raw: string): PasskeyAuthenticationResponse | null {
  try {
    const result = passkeyAuthenticationResponseSchema.safeParse(JSON.parse(raw))
    return result.success ? result.data : null
  } catch {
    return null
  }
}

export const accountPasskeyRegisterFinishInput = z.object({
  response: passkeyRegistrationResponseSchema,
  deviceName: z.string().trim().max(100).optional(),
  challenge: z.string().trim().min(1),
})
export type AccountPasskeyRegisterFinishInput = z.output<typeof accountPasskeyRegisterFinishInput>

export const accountPasskeyDeleteInput = z.object({ credentialId: z.string().trim().min(1) })
export type AccountPasskeyDeleteInput = z.output<typeof accountPasskeyDeleteInput>
