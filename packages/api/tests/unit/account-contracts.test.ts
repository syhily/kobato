import type { SetupUploadCreateInput } from '@kobato/api/contracts/account/setup'

import { accountContract } from '@kobato/api/account-contract'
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
  passkeyAuthFinishInput,
} from '@kobato/api/contracts/account/auth'
import {
  commentsMyCountsOutputSchema,
  commentsResolveEntityInputSchema,
  commentsResolveEntityOutputSchema,
  commentLoadMineInputSchema,
  commentLoadMineOutputSchema,
  commentSearchMineEntitiesInputSchema,
  commentSearchMineEntitiesOutputSchema,
} from '@kobato/api/contracts/account/comments'
import {
  accountPasskeyDeleteInput,
  accountPasskeyListOutputSchema,
  accountPasskeyRegisterBeginInput,
  accountPasskeyRegisterBeginOutputSchema,
  accountPasskeyRegisterFinishInput,
  passkeyAuthBeginInputSchema,
  passkeyAuthBeginOutputSchema,
} from '@kobato/api/contracts/account/passkey'
import {
  accountProfileOutputSchema,
  accountRevokeSessionInput,
  accountRevokeSessionOutputSchema,
  accountSessionsOutputSchema,
  accountSetLoginMethodInput,
  accountUpdatePasswordInput,
  accountUpdateProfileInput,
  accountUpdateProfileOutputSchema,
} from '@kobato/api/contracts/account/self'
import {
  setupInstallInput,
  setupRestoreInput,
  setupRestoreOutputSchema,
  setupStatusInput,
  setupStatusOutputSchema,
  setupUploadCreateInput,
  setupUploadKinds,
  setupVerifyTokenInput,
  setupVerifyTokenOutputSchema,
} from '@kobato/api/contracts/account/setup'
import {
  successDto,
  uploadAppendInputSchema,
  uploadAppendOutputSchema,
  uploadStatusInputSchema,
  uploadStatusOutputSchema,
  uploadTerminateInputSchema,
  uploadTicketOutputSchema,
  voidOutput,
} from '@kobato/api/contracts/primitives'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { accountAuthContract } from '@kobato/api/rpc/account/auth'
import { commentsAuthedContract } from '@kobato/api/rpc/account/comments'
import { passkeyContract } from '@kobato/api/rpc/account/passkey'
import { accountSelfContract } from '@kobato/api/rpc/account/self'
import { accountSetupContract } from '@kobato/api/rpc/account/setup'
import { type AnyProcedureContract, ProcedureContract } from '@orpc/contract'
import { describe, expect, expectTypeOf, it } from 'vitest'

interface RouteSpec {
  method: 'GET' | 'POST'
  path: string
  input?: unknown
  output: unknown
}

type RouteEntry = RouteSpec | { routes: Record<string, RouteEntry> }

interface ContractSpec {
  contract: Record<string, unknown>
  routes: Record<string, RouteEntry>
}

const CONTRACT_SPECS: Record<string, ContractSpec> = {
  'account/self': {
    contract: unsafeCast<Record<string, unknown>>(accountSelfContract),
    routes: {
      profile: { method: 'GET', path: '/account/profile', output: accountProfileOutputSchema },
      sessions: { method: 'GET', path: '/account/sessions', output: accountSessionsOutputSchema },
      updateProfile: {
        method: 'POST',
        path: '/account/update-profile',
        input: accountUpdateProfileInput,
        output: accountUpdateProfileOutputSchema,
      },
      updatePassword: {
        method: 'POST',
        path: '/account/update-password',
        input: accountUpdatePasswordInput,
        output: successDto,
      },
      revokeSession: {
        method: 'POST',
        path: '/account/revoke-session',
        input: accountRevokeSessionInput,
        output: accountRevokeSessionOutputSchema,
      },
      passkeyList: { method: 'GET', path: '/account/passkeys', output: accountPasskeyListOutputSchema },
      passkeyRegisterBegin: {
        method: 'POST',
        path: '/account/passkeys/register-begin',
        input: accountPasskeyRegisterBeginInput,
        output: accountPasskeyRegisterBeginOutputSchema,
      },
      passkeyRegisterFinish: {
        method: 'POST',
        path: '/account/passkeys/register-finish',
        input: accountPasskeyRegisterFinishInput,
        output: successDto,
      },
      passkeyDelete: {
        method: 'POST',
        path: '/account/passkeys/delete',
        input: accountPasskeyDeleteInput,
        output: successDto,
      },
      setLoginMethod: {
        method: 'POST',
        path: '/account/login-method',
        input: accountSetLoginMethodInput,
        output: successDto,
      },
    },
  },
  'comments/authed': {
    contract: unsafeCast<Record<string, unknown>>(commentsAuthedContract),
    routes: {
      loadMine: {
        method: 'GET',
        path: '/comments/load-mine',
        input: commentLoadMineInputSchema,
        output: commentLoadMineOutputSchema,
      },
      searchMineEntities: {
        method: 'GET',
        path: '/comments/search-mine-entities',
        input: commentSearchMineEntitiesInputSchema,
        output: commentSearchMineEntitiesOutputSchema,
      },
      myCounts: { method: 'GET', path: '/comments/my-counts', output: commentsMyCountsOutputSchema },
      resolveEntity: {
        method: 'GET',
        path: '/comments/resolve-entity',
        input: commentsResolveEntityInputSchema,
        output: commentsResolveEntityOutputSchema,
      },
    },
  },
  passkey: {
    contract: unsafeCast<Record<string, unknown>>(passkeyContract),
    routes: {
      authBegin: {
        method: 'POST',
        path: '/passkey/auth-begin',
        input: passkeyAuthBeginInputSchema,
        output: passkeyAuthBeginOutputSchema,
      },
      authFinish: {
        method: 'POST',
        path: '/passkey/auth-finish',
        input: passkeyAuthFinishInput,
        output: authFlowOutputSchema,
      },
    },
  },
  auth: {
    contract: unsafeCast<Record<string, unknown>>(accountAuthContract),
    routes: {
      status: { method: 'GET', path: '/auth/status', input: authStatusInput, output: authStatusOutputSchema },
      identify: {
        method: 'POST',
        path: '/auth/identify',
        input: authIdentifyInput,
        output: authIdentifyOutputSchema,
      },
      login: { method: 'POST', path: '/auth/login', input: authLoginInput, output: authFlowOutputSchema },
      logout: { method: 'POST', path: '/auth/logout', input: authLogoutInput, output: authFlowOutputSchema },
      magicLink: {
        method: 'POST',
        path: '/auth/magic-link',
        input: authMagicLinkInput,
        output: authFlowOutputSchema,
      },
      otpVerify: {
        method: 'POST',
        path: '/auth/otp/verify',
        input: authOtpVerifyInput,
        output: authFlowOutputSchema,
      },
      otpResend: {
        method: 'POST',
        path: '/auth/otp/resend',
        input: authOtpResendInput,
        output: authFlowOutputSchema,
      },
      otpCancel: {
        method: 'POST',
        path: '/auth/otp/cancel',
        input: authOtpCancelInput,
        output: authFlowOutputSchema,
      },
      passwordResetRequest: {
        method: 'POST',
        path: '/auth/password-reset/request',
        input: authPasswordResetRequestInput,
        output: authFlowOutputSchema,
      },
      passwordReset: {
        method: 'POST',
        path: '/auth/password-reset',
        input: authPasswordResetInput,
        output: authFlowOutputSchema,
      },
    },
  },
  setup: {
    contract: unsafeCast<Record<string, unknown>>(accountSetupContract),
    routes: {
      status: { method: 'GET', path: '/setup/status', input: setupStatusInput, output: setupStatusOutputSchema },
      verifyToken: {
        method: 'POST',
        path: '/setup/verify-token',
        input: setupVerifyTokenInput,
        output: setupVerifyTokenOutputSchema,
      },
      install: { method: 'POST', path: '/setup/install', input: setupInstallInput, output: authFlowOutputSchema },
      restore: { method: 'POST', path: '/setup/restore', input: setupRestoreInput, output: setupRestoreOutputSchema },
      uploads: {
        routes: {
          create: {
            method: 'POST',
            path: '/setup/uploads/create',
            input: setupUploadCreateInput,
            output: uploadTicketOutputSchema,
          },
          append: {
            method: 'POST',
            path: '/setup/uploads/append',
            input: uploadAppendInputSchema,
            output: uploadAppendOutputSchema,
          },
          status: {
            method: 'POST',
            path: '/setup/uploads/status',
            input: uploadStatusInputSchema,
            output: uploadStatusOutputSchema,
          },
          terminate: {
            method: 'POST',
            path: '/setup/uploads/terminate',
            input: uploadTerminateInputSchema,
            output: voidOutput,
          },
        },
      },
    },
  },
}

function procedures(router: Record<string, unknown>): Record<string, AnyProcedureContract> {
  return unsafeCast<Record<string, AnyProcedureContract>>(router)
}

function* procedureEntriesOf(
  contract: Record<string, unknown>,
  routes: Record<string, RouteEntry>,
  prefix = '',
): Generator<[string, RouteSpec, unknown]> {
  for (const [key, entry] of Object.entries(routes)) {
    if ('routes' in entry) {
      yield* procedureEntriesOf(unsafeCast<Record<string, unknown>>(contract[key]), entry.routes, `${prefix}${key}.`)
    } else {
      yield [`${prefix}${key}`, entry, contract[key]]
    }
  }
}

describe('account contract shapes', () => {
  it.each(Object.entries(CONTRACT_SPECS))('%s exposes exactly its deployed procedures', (_name, spec) => {
    expect(Object.keys(spec.contract)).toEqual(Object.keys(spec.routes))
    for (const [, , procedure] of procedureEntriesOf(spec.contract, spec.routes)) {
      expect(procedure instanceof ProcedureContract).toBe(true)
    }
  })

  it.each(Object.entries(CONTRACT_SPECS))('%s pins every method and path', (_name, spec) => {
    for (const [name, route, procedure] of procedureEntriesOf(spec.contract, spec.routes)) {
      const proc = unsafeCast<{ '~orpc': { meta: { route: unknown } } }>(procedure)
      expect(proc['~orpc'].meta.route, `${name} route`).toEqual({ method: route.method, path: route.path })
    }
  })

  it.each(Object.entries(CONTRACT_SPECS))('%s composes the contracts schemas by reference', (_name, spec) => {
    for (const [name, route, procedure] of procedureEntriesOf(spec.contract, spec.routes)) {
      const proc = unsafeCast<{ '~orpc': { inputSchemas?: unknown[]; outputSchemas?: unknown[] } }>(procedure)
      if (route.input !== undefined) {
        expect(proc['~orpc'].inputSchemas?.[0], `${name} input`).toBe(route.input)
      } else {
        expect(proc['~orpc'].inputSchemas?.[0], `${name} has no input schema`).toBeUndefined()
      }
      expect(proc['~orpc'].outputSchemas?.[0], `${name} output`).toBe(route.output)
    }
  })
})

describe('accountContract composition', () => {
  it('spreads the self procedures at the account root and mounts the sub-trees', () => {
    expect(Object.keys(accountContract)).toEqual([
      ...Object.keys(accountSelfContract),
      'auth',
      'setup',
      'comments',
      'passkey',
    ])
    expect(accountContract.profile).toBe(accountSelfContract.profile)
    expect(accountContract.auth).toBe(accountAuthContract)
    expect(accountContract.setup).toBe(accountSetupContract)
    expect(accountContract.comments).toBe(commentsAuthedContract)
    expect(accountContract.passkey).toBe(passkeyContract)
  })

  it('carries only authentication, install, self, passkey, and the my-comments reads', () => {
    expect(Object.keys(commentsAuthedContract)).toEqual(['loadMine', 'searchMineEntities', 'myCounts', 'resolveEntity'])
    expect('likes' in accountContract).toBe(false)
    expect('friends' in accountContract).toBe(false)
    expect('notifications' in accountContract).toBe(false)
    expect('newsletter' in accountContract).toBe(false)
  })
})

describe('account.setup.uploads routes and payload', () => {
  it('mounts the four tus procedures under /setup/uploads', () => {
    const uploads = procedures(unsafeCast<Record<string, unknown>>(accountSetupContract.uploads))
    expect(uploads.create['~orpc'].meta.route).toEqual({ method: 'POST', path: '/setup/uploads/create' })
    expect(uploads.append['~orpc'].meta.route).toEqual({ method: 'POST', path: '/setup/uploads/append' })
    expect(uploads.status['~orpc'].meta.route).toEqual({ method: 'POST', path: '/setup/uploads/status' })
    expect(uploads.terminate['~orpc'].meta.route).toEqual({ method: 'POST', path: '/setup/uploads/terminate' })
  })

  it('narrows the setup create payload to the setupBackup kind', () => {
    expectTypeOf<SetupUploadCreateInput['kind']>().toEqualTypeOf<'setupBackup'>()
    expectTypeOf<SetupUploadCreateInput['file']>().toExtend<{
      fileName: string
      contentType: string
      byteLength: number
    }>()
  })
})

describe('account contracts schema sanity (spot checks)', () => {
  it('keeps the update-password policy wired into the account input', () => {
    expect(accountUpdatePasswordInput.safeParse({ oldPassword: 'x', newPassword: 'short' }).success).toBe(false)
    expect(accountUpdatePasswordInput.safeParse({ oldPassword: 'x', newPassword: 'CorrectHorse1' }).success).toBe(true)
  })

  it('auth inputs accept unvalidated strings so the domain services keep owning form error copy', () => {
    expect(authLoginInput.safeParse({ email: '', password: '' }).success).toBe(true)
    expect(authStatusInput.safeParse({}).success).toBe(true)
    expect(
      authStatusInput.safeParse({ redirectTo: null, action: 'resetpassword', token: 't', error: null }).success,
    ).toBe(true)
    expect(authPasswordResetInput.safeParse({ token: '', password: '' }).success).toBe(true)
    expect(authPasswordResetInput.parse({ token: 't', password: 'p' }).purpose).toBe('password-reset')
  })

  it('auth outputs are discriminated unions without any cookie payload', () => {
    expect(authFlowOutputSchema.safeParse({ type: 'redirect', to: '/admin' }).success).toBe(true)
    expect(
      authFlowOutputSchema.safeParse({
        type: 'error',
        message: 'nope',
        descriptor: { messageKey: 'error.api.rawMessage', fallbackMessage: 'nope' },
      }).success,
    ).toBe(true)
    expect(authFlowOutputSchema.parse({ type: 'redirect', to: '/admin', setCookie: '__session=x' })).toEqual({
      type: 'redirect',
      to: '/admin',
    })
    expect(authStatusOutputSchema.safeParse({ kind: 'redirect', to: '/' }).success).toBe(true)
    expect(
      authStatusOutputSchema.safeParse({
        kind: 'view',
        redirectTo: '/',
        action: 'login',
        tokenError: null,
        resetToken: null,
        magicToken: null,
        authError: null,
        csrfToken: null,
      }).success,
    ).toBe(true)
    expect(authStatusOutputSchema.safeParse({ kind: 'view', action: 'login' }).success).toBe(false)
  })

  it('setup inputs stay permissive so signUpAdminSchema owns the install error copy', () => {
    expect(
      setupInstallInput.safeParse({ title: '', name: '', email: 'not-an-email', password: '', locale: 'fr-FR' })
        .success,
    ).toBe(true)
    expect(setupInstallInput.safeParse({ title: '', name: '', email: '', password: '' }).success).toBe(true)
    expect(setupVerifyTokenInput.safeParse({ token: '' }).success).toBe(true)
    expect(setupVerifyTokenOutputSchema.safeParse({ kind: 'verified' }).success).toBe(true)
    expect(
      setupVerifyTokenOutputSchema.safeParse({
        kind: 'error',
        message: 'slow down',
        descriptor: { messageKey: 'auth.setup.error.rateLimited', fallbackMessage: 'slow down' },
        status: 429,
      }).success,
    ).toBe(true)
    expect(setupVerifyTokenOutputSchema.safeParse({ kind: 'error', message: 'x', status: 500 }).success).toBe(false)
    expect(setupStatusOutputSchema.safeParse({ setupTokenVerified: false, csrfToken: null }).success).toBe(true)
  })

  it('accepts only the setupBackup kind with valid file facts for the setup upload create', () => {
    expect(setupUploadKinds.safeParse('setupBackup').success).toBe(true)
    expect(setupUploadKinds.safeParse('backup').success).toBe(false)
    const file = { fileName: 'site-backup.zip', contentType: 'application/zip', byteLength: 1024 }
    expect(setupUploadCreateInput.safeParse({ kind: 'setupBackup', file }).success).toBe(true)
    expect(setupUploadCreateInput.safeParse({ kind: 'backup', file }).success).toBe(false)
    expect(setupUploadCreateInput.safeParse({ kind: 'setupBackup', file: { ...file, byteLength: -1 } }).success).toBe(
      false,
    )
    expect(setupUploadCreateInput.safeParse({ kind: 'setupBackup', file: { ...file, byteLength: 1.5 } }).success).toBe(
      false,
    )
    expect(
      setupUploadCreateInput.safeParse({ kind: 'setupBackup', file: { ...file, fileName: 'a'.repeat(256) } }).success,
    ).toBe(false)
  })

  it('takes a UUID uploadId plus an optional passphrase for the setup restore', () => {
    const uploadId = '550e8400-e29b-41d4-a716-446655440000'
    expect(setupRestoreInput.safeParse({ uploadId }).success).toBe(true)
    expect(setupRestoreInput.safeParse({ uploadId, password: 'open-sesame' }).success).toBe(true)
    expect(setupRestoreInput.safeParse({ uploadId, password: '' }).success).toBe(true)
    expect(setupRestoreInput.safeParse({ uploadId: 'not-a-uuid' }).success).toBe(false)
    expect(setupRestoreInput.safeParse({ file: new Blob(['x']) }).success).toBe(false)
    expect(setupRestoreInput.safeParse({ uploadId, password: 'x'.repeat(513) }).success).toBe(false)
  })
})
