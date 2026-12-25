import type { SetupUploadCreateInput } from '@kobato/api/contracts/account/setup'

import { accountContract } from '@kobato/api/contract'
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
import {
  commentIdInputSchema,
  commentUpdateOwnInputSchema,
  ownCommentMutationDto,
} from '@kobato/api/contracts/public/comments'
import { accountAuthContract } from '@kobato/api/rpc/account/auth'
import { commentsAuthedContract } from '@kobato/api/rpc/account/comments'
import { accountNotificationsContract } from '@kobato/api/rpc/account/notifications'
import { passkeyContract } from '@kobato/api/rpc/account/passkey'
import { accountSelfContract } from '@kobato/api/rpc/account/self'
import { accountSetupContract } from '@kobato/api/rpc/account/setup'
import { httpMethodOfProcedure } from '@kobato/api/rpc/define-procedure'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { type AnyProcedureContract, ProcedureContract } from '@orpc/contract'
import { describe, expect, expectTypeOf, it } from 'vitest'

interface RouteSpec {
  method: 'GET' | 'POST'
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
    contract: testFixture<Record<string, unknown>>(accountSelfContract),
    routes: {
      profile: { method: 'GET', output: accountProfileOutputSchema },
      sessions: { method: 'GET', output: accountSessionsOutputSchema },
      updateProfile: {
        method: 'POST',
        input: accountUpdateProfileInput,
        output: accountUpdateProfileOutputSchema,
      },
      updatePassword: {
        method: 'POST',
        input: accountUpdatePasswordInput,
        output: successDto,
      },
      revokeSession: {
        method: 'POST',
        input: accountRevokeSessionInput,
        output: accountRevokeSessionOutputSchema,
      },
      passkeyList: { method: 'GET', output: accountPasskeyListOutputSchema },
      passkeyRegisterBegin: {
        method: 'POST',
        input: accountPasskeyRegisterBeginInput,
        output: accountPasskeyRegisterBeginOutputSchema,
      },
      passkeyRegisterFinish: {
        method: 'POST',
        input: accountPasskeyRegisterFinishInput,
        output: successDto,
      },
      passkeyDelete: {
        method: 'POST',
        input: accountPasskeyDeleteInput,
        output: successDto,
      },
      setLoginMethod: {
        method: 'POST',
        input: accountSetLoginMethodInput,
        output: successDto,
      },
    },
  },
  'comments/authed': {
    contract: testFixture<Record<string, unknown>>(commentsAuthedContract),
    routes: {
      loadMine: {
        method: 'GET',
        input: commentLoadMineInputSchema,
        output: commentLoadMineOutputSchema,
      },
      searchMineEntities: {
        method: 'GET',
        input: commentSearchMineEntitiesInputSchema,
        output: commentSearchMineEntitiesOutputSchema,
      },
      myCounts: { method: 'GET', output: commentsMyCountsOutputSchema },
      resolveEntity: {
        method: 'GET',
        input: commentsResolveEntityInputSchema,
        output: commentsResolveEntityOutputSchema,
      },
      updateOwn: {
        method: 'POST',
        input: commentUpdateOwnInputSchema,
        output: ownCommentMutationDto,
      },
      requestDeleteOwn: { method: 'POST', input: commentIdInputSchema, output: ownCommentMutationDto },
      cancelDeleteOwn: { method: 'POST', input: commentIdInputSchema, output: ownCommentMutationDto },
    },
  },
  passkey: {
    contract: testFixture<Record<string, unknown>>(passkeyContract),
    routes: {
      authBegin: {
        method: 'POST',
        input: passkeyAuthBeginInputSchema,
        output: passkeyAuthBeginOutputSchema,
      },
      authFinish: {
        method: 'POST',
        input: passkeyAuthFinishInput,
        output: authFlowOutputSchema,
      },
    },
  },
  auth: {
    contract: testFixture<Record<string, unknown>>(accountAuthContract),
    routes: {
      status: { method: 'GET', input: authStatusInput, output: authStatusOutputSchema },
      identify: {
        method: 'POST',
        input: authIdentifyInput,
        output: authIdentifyOutputSchema,
      },
      login: { method: 'POST', input: authLoginInput, output: authFlowOutputSchema },
      logout: { method: 'POST', input: authLogoutInput, output: authFlowOutputSchema },
      magicLink: {
        method: 'POST',
        input: authMagicLinkInput,
        output: authFlowOutputSchema,
      },
      otpVerify: {
        method: 'POST',
        input: authOtpVerifyInput,
        output: authFlowOutputSchema,
      },
      otpResend: {
        method: 'POST',
        input: authOtpResendInput,
        output: authFlowOutputSchema,
      },
      otpCancel: {
        method: 'POST',
        input: authOtpCancelInput,
        output: authFlowOutputSchema,
      },
      passwordResetRequest: {
        method: 'POST',
        input: authPasswordResetRequestInput,
        output: authFlowOutputSchema,
      },
      passwordReset: {
        method: 'POST',
        input: authPasswordResetInput,
        output: authFlowOutputSchema,
      },
    },
  },
  setup: {
    contract: testFixture<Record<string, unknown>>(accountSetupContract),
    routes: {
      status: { method: 'GET', input: setupStatusInput, output: setupStatusOutputSchema },
      verifyToken: {
        method: 'POST',
        input: setupVerifyTokenInput,
        output: setupVerifyTokenOutputSchema,
      },
      install: { method: 'POST', input: setupInstallInput, output: authFlowOutputSchema },
      restore: { method: 'POST', input: setupRestoreInput, output: setupRestoreOutputSchema },
      uploads: {
        routes: {
          create: {
            method: 'POST',
            input: setupUploadCreateInput,
            output: uploadTicketOutputSchema,
          },
          append: {
            method: 'POST',
            input: uploadAppendInputSchema,
            output: uploadAppendOutputSchema,
          },
          status: {
            method: 'POST',
            input: uploadStatusInputSchema,
            output: uploadStatusOutputSchema,
          },
          terminate: {
            method: 'POST',
            input: uploadTerminateInputSchema,
            output: voidOutput,
          },
        },
      },
    },
  },
}

function procedures(router: Record<string, unknown>): Record<string, AnyProcedureContract> {
  return testFixture<Record<string, AnyProcedureContract>>(router)
}

function* procedureEntriesOf(
  contract: Record<string, unknown>,
  routes: Record<string, RouteEntry>,
  prefix = '',
): Generator<[string, RouteSpec, unknown]> {
  for (const [key, entry] of Object.entries(routes)) {
    if ('routes' in entry) {
      yield* procedureEntriesOf(testFixture<Record<string, unknown>>(contract[key]), entry.routes, `${prefix}${key}.`)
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
      expect(
        httpMethodOfProcedure(testFixture<{ '~orpc': { meta: import('@orpc/contract').Meta } }>(procedure)),
        `${name} method`,
      ).toBe(route.method)
    }
  })

  it.each(Object.entries(CONTRACT_SPECS))('%s composes the contracts schemas by reference', (_name, spec) => {
    for (const [name, route, procedure] of procedureEntriesOf(spec.contract, spec.routes)) {
      const proc = testFixture<{ '~orpc': { inputSchemas?: unknown[]; outputSchemas?: unknown[] } }>(procedure)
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
      'notifications',
      'passkey',
    ])
    expect(accountContract.profile).toBe(accountSelfContract.profile)
    expect(accountContract.auth).toBe(accountAuthContract)
    expect(accountContract.setup).toBe(accountSetupContract)
    expect(accountContract.comments).toBe(commentsAuthedContract)
    expect(accountContract.notifications).toBe(accountNotificationsContract)
    expect(accountContract.passkey).toBe(passkeyContract)
  })

  it('carries authentication, install, self, passkey, notifications, and my-comments reads', () => {
    expect(Object.keys(commentsAuthedContract)).toEqual([
      'loadMine',
      'searchMineEntities',
      'myCounts',
      'resolveEntity',
      'updateOwn',
      'requestDeleteOwn',
      'cancelDeleteOwn',
    ])
    expect('likes' in accountContract).toBe(false)
    expect('friends' in accountContract).toBe(false)
    expect('notifications' in accountContract).toBe(true)
    expect('newsletter' in accountContract).toBe(false)
  })
})

describe('account.setup.uploads routes and payload', () => {
  it('mounts the four tus procedures under /setup/uploads', () => {
    const uploads = procedures(testFixture<Record<string, unknown>>(accountSetupContract.uploads))
    for (const upload of Object.values(uploads)) {
      expect(httpMethodOfProcedure(upload)).toBe('POST')
    }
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
