import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { ServerTranslator } from '@kobato/server/infra/i18n'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

import { SUPPORTED_LOCALES } from '@kobato/api/floor/i18n/locales'
import { uiMessagesEnUS } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { rateLimitBucketMessages } from '@kobato/api/floor/settings/rate-limit-bucket'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import {
  DomainError,
  descriptorFor,
  descriptorWireError,
  domainErrorFromWire,
  formatWarningDescriptors,
  isKnownError,
  isUiMessageId,
  messageDescriptor,
  rawMessageDescriptor,
  toWireError,
  type DomainErrorIssue,
  type DomainErrorWire,
  zodIssueText,
  zodIssuesToWire,
} from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { COMMON_ERROR_STATUSES, ORPCError, ValidationError } from '@orpc/server'
import { HTTPException } from 'hono/http-exception'
import { describe, expect, it } from 'vitest'
import z from 'zod'

const RAW_MESSAGE_KEY = 'error.api.rawMessage'

const DOMAIN_CODES = [
  ['BAD_REQUEST', 400],
  ['UNAUTHORIZED', 401],
  ['FORBIDDEN', 403],
  ['NOT_FOUND', 404],
  ['CONFLICT', 409],
  ['TOO_MANY_REQUESTS', 429],
  ['INTERNAL_SERVER_ERROR', 500],
] as const

function translator(locale: AppLocale): ServerTranslator {
  return createServerTranslator(locale)
}

const signInWindowSchema = z.object({
  signIn: z.object({ windowSeconds: z.coerce.number().min(60, rateLimitBucketMessages.windowMin) }),
})
const nameSchema = z.object({ name: z.string().trim() })
const nameAndCountSchema = z.object({ a: z.string().trim(), b: z.number() })
const scopeSchema = z.object({ scope: z.enum(['workspace', 'public']) })
const trimmedStringSchema = z.string().trim()
const numericIdSchema = z.string().trim().regex(/^\d+$/, 'numeric id required')

function windowMinZodIssue(): z.core.$ZodIssue {
  const parsed = signInWindowSchema.safeParse({ signIn: { windowSeconds: 59 } })
  expect(parsed.success).toBe(false)
  return testFixture<z.core.$ZodIssue>(parsed.error!.issues[0])
}

function zodIssueOf(schema: z.ZodType, input: unknown): z.core.$ZodIssue {
  const parsed = schema.safeParse(input)
  expect(parsed.success).toBe(false)
  return testFixture<z.core.$ZodIssue>(parsed.error!.issues[0])
}

function zodIssuesOf(schema: z.ZodType, input: unknown): z.core.$ZodIssue[] {
  const parsed = schema.safeParse(input)
  expect(parsed.success).toBe(false)
  return testFixture<z.core.$ZodIssue[]>(parsed.error!.issues)
}

describe('server/infra/http/errors — code ⇄ status derivation', () => {
  it('maps every domain code to its HTTP status through toWireError', () => {
    for (const [code, status] of DOMAIN_CODES) {
      const wire = toWireError(new DomainError(code), translator('en-US'))
      expect(wire.status).toBe(status)
      expect(wire.code).toBe(code)
    }
  })

  it('maps every status in COMMON_ERROR_STATUSES to its own code', () => {
    for (const [code, status] of Object.entries(COMMON_ERROR_STATUSES)) {
      expect(codeForStatusOf(status)).toBe(code)
    }
  })

  it('follows the default rule for statuses outside the table (>=500 internal, else bad request)', () => {
    expect(codeForStatusOf(418)).toBe('BAD_REQUEST')
    expect(codeForStatusOf(200)).toBe('BAD_REQUEST')
    expect(codeForStatusOf(599)).toBe('INTERNAL_SERVER_ERROR')
  })

  function codeForStatusOf(status: number): string {
    return toWireError(
      new HTTPException(testFixture<ContentfulStatusCode>(status), { message: 'x' }),
      translator('en-US'),
    ).code
  }
})

describe('server/infra/http/errors — isKnownError', () => {
  it('recognizes every error kind toWireError handles and rejects the rest', () => {
    expect(isKnownError(new DomainError('NOT_FOUND'))).toBe(true)
    expect(isKnownError(new DomainError('FORBIDDEN', descriptorFor('error.api.forbidden')))).toBe(true)
    expect(isKnownError(new HTTPException(503, { message: 'x' }))).toBe(true)
    expect(isKnownError(zodErrorOf())).toBe(true)
    const issue = windowMinZodIssue()
    expect(
      isKnownError(
        new ORPCError('BAD_REQUEST', {
          cause: new ValidationError({ message: 'invalid', issues: [issue], invalidData: null }),
        }),
      ),
    ).toBe(true)
    expect(isKnownError(new ORPCError('NOT_FOUND', { message: 'no descriptor cause' }))).toBe(false)
    expect(isKnownError(new Error('boom'))).toBe(false)
  })

  function zodErrorOf(): z.ZodError {
    try {
      nameSchema.parse({})
    } catch (error) {
      return testFixture<z.ZodError>(error)
    }
    throw new Error('expected a ZodError')
  }
})

describe('server/infra/http/errors — default descriptors', () => {
  it('pins every code default to the English baseline catalog', () => {
    for (const [code] of DOMAIN_CODES) {
      const err = new DomainError(code)
      expect(isUiMessageId(err.descriptor.messageKey)).toBe(true)
      expect(err.descriptor.fallbackMessage).toBe(uiMessagesEnUS[err.descriptor.messageKey])
      expect(err.descriptor.fallbackMessage).not.toBe('')
      expect(err.message).toBe(err.descriptor.fallbackMessage)
    }
  })

  it('uses the English default descriptor when none is provided', () => {
    const err = new DomainError('NOT_FOUND')
    expect(err.message).toBe('Resource not found.')
    expect(err.descriptor).toEqual({ messageKey: 'error.api.notFound', fallbackMessage: 'Resource not found.' })
  })
})

describe('server/infra/http/errors — DomainError', () => {
  it('takes a descriptor as the message, keeping the English fallback for logs', () => {
    const descriptor: ErrorMessageDescriptor = {
      messageKey: 'admin.settings.errors.invalid',
      fallbackMessage: 'The settings data is invalid',
    }
    const err = new DomainError('BAD_REQUEST', descriptor)
    expect(err.message).toBe('The settings data is invalid')
    expect(err.descriptor).toBe(descriptor)
  })

  it('carries raw and descriptor issues alike', () => {
    const issues: DomainErrorIssue[] = [
      { message: 'invalid', path: ['a'] },
      {
        messageKey: RAW_MESSAGE_KEY,
        params: { message: 'structured' },
        fallbackMessage: 'structured',
        path: ['b'],
      },
    ]
    const err = new DomainError('BAD_REQUEST', undefined, issues)
    expect(err.issues).toEqual(issues)
  })

  it('exposes DomainError as the name and carries the retryable flag', () => {
    const err = new DomainError('INTERNAL_SERVER_ERROR', undefined, undefined, { retryable: true })
    expect(err.name).toBe('DomainError')
    expect(err.retryable).toBe(true)
  })
})

describe('server/infra/http/errors — DomainError', () => {
  it('stores status, descriptor, issues and headers', () => {
    const descriptor = rawMessageDescriptor('conflict')
    const err = new DomainError('CONFLICT', descriptor, [{ message: 'dup' }], { headers: { 'X-Foo': 'bar' } })
    expect(err.status).toBe(409)
    expect(err.message).toBe('conflict')
    expect(err.descriptor).toBe(descriptor)
    expect(err.issues).toEqual([{ message: 'dup' }])
    expect(err.headers).toEqual({ 'X-Foo': 'bar' })
    expect(err.name).toBe('DomainError')
  })
})

describe('server/infra/http/errors — DomainErrorWire', () => {
  it('rehydrates a structured-cloned descriptor error (worker boundary)', () => {
    const source = new DomainError(
      'BAD_REQUEST',
      { messageKey: 'admin.settings.errors.invalid', fallbackMessage: 'The settings data is invalid' },
      [
        {
          messageKey: 'admin.settings.rateLimit.error.windowMin',
          params: { min: 60 },
          fallbackMessage: 'The time window must be at least 60 seconds',
          code: 'too_small',
          path: ['signIn', 'windowSeconds'],
        },
      ],
      { retryable: true },
    )
    const wire = structuredClone<DomainErrorWire>({
      name: source.name,
      code: source.code,
      message: source.message,
      descriptor: source.descriptor,
      issues: source.issues,
    })

    const revived = domainErrorFromWire(wire)
    expect(revived).toBeInstanceOf(DomainError)
    expect(revived?.message).toBe('The settings data is invalid')
    expect(revived?.descriptor).toEqual(source.descriptor)
    expect(revived?.issues).toEqual(source.issues)
  })

  it('rehydrates a legacy raw-message wire through the passthrough descriptor', () => {
    const revived = domainErrorFromWire({ name: 'DomainError', code: 'NOT_FOUND', message: '资源不存在。' })
    expect(revived?.message).toBe('资源不存在。')
    expect(revived?.descriptor).toEqual({
      messageKey: RAW_MESSAGE_KEY,
      params: { message: '资源不存在。' },
      fallbackMessage: '资源不存在。',
    })

    expect(domainErrorFromWire({ name: 'TypeError', message: 'boom' })).toBeNull()
    expect(domainErrorFromWire({ name: 'DomainError', code: 'NOPE', message: 'boom' })).toBeNull()
  })

  it('preserves retryable across the internal worker-thread boundary while keeping it off HTTP wire', () => {
    const revived = domainErrorFromWire({
      name: 'DomainError',
      code: 'INTERNAL_SERVER_ERROR',
      message: 'flaky',
      retryable: true,
    })
    expect(revived?.retryable).toBe(true)
    const wire = toWireError(revived!, translator('en-US'))
    expect('retryable' in wire).toBe(false)
  })

  it('preserves retryable across the internal worker-thread boundary while keeping it off HTTP wire', () => {
    const revived = domainErrorFromWire({
      name: 'DomainError',
      code: 'INTERNAL_SERVER_ERROR',
      message: 'flaky',
      retryable: true,
    })
    expect(revived?.retryable).toBe(true)
    const wire = toWireError(revived!, translator('en-US'))
    expect('retryable' in wire).toBe(false)
  })
})

describe('server/infra/http/errors — message ids', () => {
  it('recognizes catalog ids and rejects other strings', () => {
    expect(isUiMessageId('error.api.notFound')).toBe(true)
    expect(isUiMessageId('admin.settings.rateLimit.error.windowMin')).toBe(true)
    expect(isUiMessageId('missing.key')).toBe(false)
    expect(isUiMessageId('资源不存在。')).toBe(false)
  })

  it('wraps legacy raw text in the passthrough key', () => {
    expect(rawMessageDescriptor('设置数据无效')).toEqual({
      messageKey: RAW_MESSAGE_KEY,
      params: { message: '设置数据无效' },
      fallbackMessage: '设置数据无效',
    })
  })

  it('renders the English fallback eagerly, params included', () => {
    expect(descriptorFor('admin.settings.rateLimit.error.windowMin', { min: 60 })).toEqual({
      messageKey: 'admin.settings.rateLimit.error.windowMin',
      params: { min: 60 },
      fallbackMessage: 'The time window must be at least 60 seconds',
    })
    expect(descriptorFor('error.api.notFound').fallbackMessage).toBe(uiMessagesEnUS['error.api.notFound'])
  })

  it('distinguishes catalog ids from prose in an untyped message', () => {
    expect(messageDescriptor('error.api.conflict').messageKey).toBe('error.api.conflict')
    expect(messageDescriptor('Something technical happened')).toEqual(
      rawMessageDescriptor('Something technical happened'),
    )
  })
})

describe('server/infra/http/errors — Zod issues', () => {
  it('maps a typed custom message + bound into descriptor, code and path', () => {
    expect(zodIssuesToWire([windowMinZodIssue()])[0]).toEqual({
      messageKey: 'admin.settings.rateLimit.error.windowMin',
      params: { min: 60 },
      fallbackMessage: 'The time window must be at least 60 seconds',
      message: 'The time window must be at least 60 seconds',
      code: 'too_small',
      path: ['signIn', 'windowSeconds'],
    })
  })

  it('resolves the issue message in every request locale, keeping the English fallback', () => {
    const expected: Record<AppLocale, string> = {
      'en-US': 'The time window must be at least 60 seconds',
      'zh-CN': '时间窗口不能小于 60 秒',
      'zh-TW': '時間視窗不能小於 60 秒',
      'zh-HK': '時間視窗不能小於 60 秒',
    }

    for (const locale of SUPPORTED_LOCALES) {
      const wire = zodIssuesToWire([windowMinZodIssue()], translator(locale))[0]
      expect(wire.message).toBe(expected[locale])
      expect(wire.fallbackMessage).toBe(expected['en-US'])
      expect(wire.messageKey).toBe('admin.settings.rateLimit.error.windowMin')
      expect(wire.message).not.toBe(wire.messageKey)
      expect(wire.message).not.toContain('admin.settings.')
    }
  })

  it('renders a Zod default issue as its English text, interpolation included', () => {
    expect(zodIssueText(zodIssueOf(nameSchema, { name: 1 }))).toBe(
      'Invalid input: expected a string, received a number',
    )
    expect(zodIssueText(zodIssueOf(nameSchema, {}))).toBe('This field is required.')
  })

  it('derives a typed message for a Zod default issue', () => {
    expect(zodIssuesToWire([zodIssueOf(nameSchema, { name: 1 })])[0]).toEqual({
      messageKey: 'validation.zod.invalidType',
      params: { expected: 'string', expectedName: 'string', received: 'number', receivedName: 'number' },
      fallbackMessage: 'Invalid input: expected a string, received a number',
      message: 'Invalid input: expected a string, received a number',
      code: 'invalid_type',
      path: ['name'],
    })
  })

  it('keeps an author-supplied raw Zod message as an English passthrough', () => {
    const wire = zodIssuesToWire([zodIssueOf(numericIdSchema, 'abc')])[0]
    expect(wire).toMatchObject({
      messageKey: RAW_MESSAGE_KEY,
      params: { message: 'numeric id required' },
      fallbackMessage: 'numeric id required',
      message: 'numeric id required',
    })
  })

  it('merges bounds with a custom params bag, keeping only primitive wire values', () => {
    const issue = testFixture<z.core.$ZodIssue>({
      code: 'custom',
      message: 'admin.settings.assets.error.s3FieldRequired',
      path: [],
      minimum: 5,
      params: {
        label: 'Bucket',
        enabled: true,
        nullable: null,
        nested: { ignored: true },
        list: ['ignored'],
      },
    })

    const wire = zodIssuesToWire([issue])[0]
    expect(wire.params).toEqual({ min: 5, label: 'Bucket', enabled: true, nullable: null })
    expect(wire.fallbackMessage).toContain('Bucket')
  })

  it('maps every issue of a multi-issue failure and omits a root path', () => {
    const wires = zodIssuesToWire(zodIssuesOf(nameAndCountSchema, { a: 1, b: 'x' }))
    expect(wires.map((issue) => issue.path)).toEqual([['a'], ['b']])

    expect(zodIssuesToWire([zodIssueOf(trimmedStringSchema, 1)])[0].path).toBeUndefined()
  })
})

describe('server/infra/http/errors — formatWarningDescriptors', () => {
  it('joins the translated warnings and returns undefined for an empty list', () => {
    const warnings = [descriptorFor('error.api.notFound'), descriptorFor('error.api.conflict')]
    expect(formatWarningDescriptors(warnings, translator('en-US'))).toBe(
      'Resource not found. The operation conflicts with the current state.',
    )
    expect(formatWarningDescriptors([], translator('en-US'))).toBeUndefined()
  })
})

describe('server/infra/http/errors — descriptorWireError', () => {
  it('builds the wire envelope for a bare descriptor without issues or headers', () => {
    const wire = descriptorWireError(
      503,
      'SERVICE_UNAVAILABLE',
      descriptorFor('error.api.timeout'),
      translator('zh-CN'),
    )
    expect(wire).toEqual({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: '请求超时，请稍后再试。',
      descriptor: {
        messageKey: 'error.api.timeout',
        fallbackMessage: 'The request timed out. Please try again.',
      },
    })
    expect(Object.keys(wire).sort()).toEqual(['code', 'descriptor', 'message', 'status'])
  })
})

describe('server/infra/http/errors — toWireError: DomainError', () => {
  it('localizes the default descriptor in all four locales', () => {
    const expected: Record<AppLocale, string> = {
      'en-US': 'Resource not found.',
      'zh-CN': '资源不存在。',
      'zh-TW': '資源不存在。',
      'zh-HK': '資源不存在。',
    }
    for (const [locale, message] of Object.entries(expected)) {
      const wire = toWireError(new DomainError('NOT_FOUND'), translator(testFixture<AppLocale>(locale)))
      expect(wire.status).toBe(404)
      expect(wire.code).toBe('NOT_FOUND')
      expect(wire.message).toBe(message)
      expect(wire.descriptor).toEqual({ messageKey: 'error.api.notFound', fallbackMessage: 'Resource not found.' })
      expect(wire.issues).toBeUndefined()
      expect(wire.headers).toBeUndefined()
    }
  })

  it('passes a raw descriptor through with its status, code and message', () => {
    const wire = toWireError(new DomainError('BAD_REQUEST', rawMessageDescriptor('bad patch')), translator('en-US'))
    expect(wire).toEqual({
      status: 400,
      code: 'BAD_REQUEST',
      message: 'bad patch',
      descriptor: { messageKey: RAW_MESSAGE_KEY, params: { message: 'bad patch' }, fallbackMessage: 'bad patch' },
    })
    expect(Object.keys(wire).sort()).toEqual(['code', 'descriptor', 'message', 'status'])
  })

  it('carries the retryable flag without putting it on the wire', () => {
    const wire = toWireError(
      new DomainError('BAD_REQUEST', rawMessageDescriptor('flaky'), undefined, { retryable: true }),
      translator('en-US'),
    )
    expect(wire.status).toBe(400)
    expect(wire.message).toBe('flaky')
  })

  it('summarizes localized issues with the locale separator and paths', () => {
    const error = new DomainError(
      'BAD_REQUEST',
      { messageKey: 'admin.settings.errors.invalid', fallbackMessage: 'The settings data is invalid' },
      [
        {
          messageKey: 'admin.settings.rateLimit.error.windowMin',
          params: { min: 60 },
          fallbackMessage: 'The time window must be at least 60 seconds',
          path: ['signIn', 'windowSeconds'],
        },
        {
          messageKey: 'admin.settings.rateLimit.error.attemptsMax',
          params: { max: 1000 },
          fallbackMessage: 'The maximum attempts must not exceed 1000',
          path: ['signIn', 'maxAttempts'],
        },
        { messageKey: RAW_MESSAGE_KEY, params: { message: 'orphan' }, fallbackMessage: 'orphan' },
      ],
    )

    const en = toWireError(error, translator('en-US'))
    expect(en.message).toBe(
      'The settings data is invalid: signIn.windowSeconds: The time window must be at least 60 seconds; ' +
        'signIn.maxAttempts: The maximum attempts must not exceed 1000; orphan',
    )

    const zhTW = toWireError(error, translator('zh-TW'))
    expect(zhTW.message).toBe(
      '設定資料無效：signIn.windowSeconds：時間視窗不能小於 60 秒；signIn.maxAttempts：最大嘗試次數不能超過 1000；orphan',
    )
  })

  it('keeps descriptor issues structured and adds the request-locale message', () => {
    const expected: Record<AppLocale, string> = {
      'en-US': 'The maximum attempts must not exceed 1000',
      'zh-CN': '最大尝试次数不能超过 1000',
      'zh-TW': '最大嘗試次數不能超過 1000',
      'zh-HK': '最大嘗試次數不能超過 1000',
    }
    const issue: DomainErrorIssue = {
      messageKey: 'admin.settings.rateLimit.error.attemptsMax',
      params: { max: 1000 },
      fallbackMessage: 'The maximum attempts must not exceed 1000',
      code: 'too_big',
      path: ['like', 'maxAttempts'],
    }

    const en = toWireError(
      new DomainError('BAD_REQUEST', descriptorFor('error.api.invalidInput'), [issue]),
      translator('en-US'),
    )
    expect(en.issues?.[0]).toEqual({
      messageKey: 'admin.settings.rateLimit.error.attemptsMax',
      params: { max: 1000 },
      fallbackMessage: 'The maximum attempts must not exceed 1000',
      message: 'The maximum attempts must not exceed 1000',
      code: 'too_big',
      path: ['like', 'maxAttempts'],
    })

    for (const [locale, message] of Object.entries(expected)) {
      const wire = toWireError(
        new DomainError('BAD_REQUEST', descriptorFor('error.api.invalidInput'), [issue]),
        translator(testFixture<AppLocale>(locale)),
      )
      const wireIssue = wire.issues![0]
      expect(wireIssue.message).toBe(message)
      expect(wireIssue.messageKey).toBe('admin.settings.rateLimit.error.attemptsMax')
      expect(wireIssue.params).toEqual({ max: 1000 })
      expect(wireIssue.fallbackMessage).toBe(expected['en-US'])
    }
  })

  it('falls back to the issue fallback message for a retired catalog key', () => {
    const retired = testFixture<DomainErrorIssue>({
      messageKey: 'retired.catalog.key',
      fallbackMessage: 'Retired English copy.',
      path: ['field'],
    })
    const wire = toWireError(
      new DomainError('BAD_REQUEST', descriptorFor('error.api.invalidInput'), [retired]),
      translator('zh-CN'),
    )
    expect(wire.issues?.[0]).toMatchObject({
      messageKey: 'retired.catalog.key',
      fallbackMessage: 'Retired English copy.',
      message: 'Retired English copy.',
      path: ['field'],
    })
  })

  it('carries only the descriptor data when no issues exist', () => {
    const wire = toWireError(new DomainError('INTERNAL_SERVER_ERROR'), translator('en-US'))
    expect(wire.descriptor).toEqual({ messageKey: 'error.api.internal', fallbackMessage: 'Internal server error' })
    expect(wire.issues).toBeUndefined()
  })
})

describe('server/infra/http/errors — toWireError: DomainError', () => {
  it('keeps the status, derives the code from the status, maps issues and the headers', () => {
    const headers = { 'Retry-After': '30' }
    const wire = toWireError(
      new DomainError(
        'TOO_MANY_REQUESTS',
        descriptorFor('error.api.invalidInput'),
        [{ message: 'dup', code: 'custom' }],
        { headers: headers },
      ),
      translator('en-US'),
    )
    expect(wire.status).toBe(429)
    expect(wire.code).toBe('TOO_MANY_REQUESTS')
    expect(wire.message).toBe('Invalid input data: dup')
    expect(wire.descriptor).toEqual({ messageKey: 'error.api.invalidInput', fallbackMessage: 'Invalid input data' })
    expect(wire.headers).toBe(headers)
    expect(wire.issues).toEqual([
      {
        messageKey: RAW_MESSAGE_KEY,
        params: { message: 'dup' },
        fallbackMessage: 'dup',
        message: 'dup',
        code: 'custom',
      },
    ])
  })

  it('summarizes a raw message with its raw issues in the request locale', () => {
    const wire = toWireError(
      new DomainError('TOO_MANY_REQUESTS', rawMessageDescriptor('slow down'), [{ message: 'dup' }]),
      translator('zh-CN'),
    )
    expect(wire.status).toBe(429)
    expect(wire.code).toBe('TOO_MANY_REQUESTS')
    expect(wire.message).toBe('slow down：dup')
    expect(wire.descriptor).toEqual({
      messageKey: RAW_MESSAGE_KEY,
      params: { message: 'slow down' },
      fallbackMessage: 'slow down',
    })
    expect(wire.issues?.[0]).toMatchObject({ messageKey: RAW_MESSAGE_KEY, fallbackMessage: 'dup', message: 'dup' })
  })

  it('leaves issues and headers undefined for a bare failure', () => {
    const wire = toWireError(
      new DomainError('SERVICE_UNAVAILABLE', rawMessageDescriptor('upload disabled')),
      translator('en-US'),
    )
    expect(wire.status).toBe(503)
    expect(wire.message).toBe('upload disabled')
    expect(wire.code).toBe('SERVICE_UNAVAILABLE')
    expect(wire.issues).toBeUndefined()
    expect(wire.headers).toBeUndefined()
  })
})

describe('server/infra/http/errors — toWireError: HTTPException', () => {
  it('wraps a legacy message in the passthrough descriptor and derives the code', () => {
    const wire = toWireError(new HTTPException(401, { message: 'nope' }), translator('zh-CN'))
    expect(wire).toEqual({
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'nope',
      descriptor: { messageKey: RAW_MESSAGE_KEY, params: { message: 'nope' }, fallbackMessage: 'nope' },
    })
  })

  it('localizes a carried descriptor without issues', () => {
    const wire = toWireError(
      new DomainError('SERVICE_UNAVAILABLE', descriptorFor('error.api.timeout')),
      translator('zh-CN'),
    )
    expect(wire.status).toBe(503)
    expect(wire.code).toBe('SERVICE_UNAVAILABLE')
    expect(wire.message).toBe('请求超时，请稍后再试。')
    expect(wire.descriptor).toEqual({
      messageKey: 'error.api.timeout',
      fallbackMessage: 'The request timed out. Please try again.',
    })
    expect(wire.issues).toBeUndefined()
  })

  it('maps exception causes into structured issues and summarizes them', () => {
    const wire = toWireError(
      new HTTPException(400, { message: 'bad', cause: [{ message: 'invalid' }] }),
      translator('zh-CN'),
    )
    expect(wire.status).toBe(400)
    expect(wire.code).toBe('BAD_REQUEST')
    expect(wire.issues).toHaveLength(1)
    expect(wire.issues?.[0]).toMatchObject({
      messageKey: RAW_MESSAGE_KEY,
      params: { message: 'invalid' },
      fallbackMessage: 'invalid',
      message: 'invalid',
    })
    expect(wire.message).toBe('bad：invalid')
  })
})

describe('server/infra/http/errors — toWireError: ZodError', () => {
  it('answers 400 with the invalid-input descriptor and the localized issue summary', () => {
    const parsed = nameSchema.safeParse({})
    expect(parsed.success).toBe(false)
    const wire = toWireError(parsed.error!, translator('zh-CN'))
    expect(wire.status).toBe(400)
    expect(wire.code).toBe('BAD_REQUEST')
    expect(wire.message).toBe('输入数据无效：name：请填写此项。')
    expect(wire.descriptor).toEqual({ messageKey: 'error.api.invalidInput', fallbackMessage: 'Invalid input data' })
    expect(wire.issues?.[0]).toMatchObject({
      messageKey: 'validation.form.required',
      fallbackMessage: 'This field is required.',
      message: '请填写此项。',
      code: 'invalid_type',
      path: ['name'],
    })
  })

  it('localizes typed zod issue messages in all four locales', () => {
    const expected: Record<AppLocale, string> = {
      'en-US': 'The time window must be at least 60 seconds',
      'zh-CN': '时间窗口不能小于 60 秒',
      'zh-TW': '時間視窗不能小於 60 秒',
      'zh-HK': '時間視窗不能小於 60 秒',
    }
    const issue = windowMinZodIssue()
    const domainIssue: DomainErrorIssue = {
      messageKey: 'admin.settings.rateLimit.error.windowMin',
      params: { min: 60 },
      fallbackMessage: 'The time window must be at least 60 seconds',
      code: issue.code,
      path: issue.path.map(String),
    }
    for (const locale of SUPPORTED_LOCALES) {
      const wire = toWireError(
        new DomainError('BAD_REQUEST', descriptorFor('error.api.invalidInput'), [domainIssue]),
        translator(locale),
      )
      expect(wire.issues?.[0]?.message).toBe(expected[locale])
    }
  })
})

describe('server/infra/http/errors — toWireError: oRPC validation errors', () => {
  it('answers 400 with the zod issues carried by the oRPC validation error', () => {
    const issue = windowMinZodIssue()
    const orpcError = new ORPCError('BAD_REQUEST', {
      message: 'input invalid',
      cause: new ValidationError({ message: 'input invalid', issues: [issue], invalidData: null }),
      data: { issues: [{ message: issue.message, path: issue.path }] },
    })
    const wire = toWireError(orpcError, translator('zh-CN'))
    expect(wire.status).toBe(400)
    expect(wire.code).toBe('BAD_REQUEST')
    expect(wire.message).toBe('输入数据无效：signIn.windowSeconds：时间窗口不能小于 60 秒')
    expect(wire.descriptor).toEqual({ messageKey: 'error.api.invalidInput', fallbackMessage: 'Invalid input data' })
    expect(wire.issues?.[0]).toMatchObject({
      messageKey: 'admin.settings.rateLimit.error.windowMin',
      message: '时间窗口不能小于 60 秒',
      path: ['signIn', 'windowSeconds'],
    })
  })

  it('interpolates a Zod default issue although oRPC reduces the public one to message and path', () => {
    const issue = zodIssueOf(scopeSchema, { scope: 'bogus' })
    const orpcError = new ORPCError('BAD_REQUEST', {
      message: 'Input validation failed',
      cause: new ValidationError({
        message: 'Input validation failed',
        issues: [issue],
        invalidData: { scope: 'bogus' },
      }),
      data: { issues: [{ message: issue.message, path: issue.path }] },
    })
    const wire = toWireError(orpcError, translator('zh-CN'))

    expect(wire.message).toBe('输入数据无效：scope：选项无效：应为 "workspace"|"public" 之一')
    expect(wire.issues?.[0]).toMatchObject({
      messageKey: 'validation.zod.invalidOption',
      params: { values: '"workspace"|"public"' },
      fallbackMessage: 'Invalid option: expected one of "workspace"|"public"',
      message: '选项无效：应为 "workspace"|"public" 之一',
      code: 'invalid_value',
      path: ['scope'],
    })
  })
})

describe('server/infra/http/errors — toWireError: unknown errors', () => {
  it('answers 500 with the catalog internal copy in every locale', () => {
    const expected: Record<AppLocale, string> = {
      'en-US': 'Internal server error',
      'zh-CN': '服务器内部错误',
      'zh-TW': '伺服器內部錯誤',
      'zh-HK': '伺服器內部錯誤',
    }
    for (const locale of SUPPORTED_LOCALES) {
      const wire = toWireError(new Error('boom'), translator(locale))
      expect(wire).toEqual({
        status: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: expected[locale],
        descriptor: { messageKey: 'error.api.internal', fallbackMessage: 'Internal server error' },
      })
    }
  })
})
