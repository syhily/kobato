import { zodDefaultIssueMessage } from '@kobato/api/contracts/primitives'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { describe, expect, it } from 'vitest'
import z from 'zod'

const missingNameSchema = z.object({ name: z.string().trim() })
const coercedNumberSchema = z.coerce.number()
const integerSchema = z.int()
const optionSchema = z.enum(['a', 'b'])
const singleOptionSchema = z.enum(['a'], { error: 'admin.settings.general.localeInvalid' })
const literalSchema = z.literal('x')
const longTitleSchema = z.string().trim().max(5)
const nonPositiveSchema = z.number().positive()
const threeCharacterSchema = z.string().trim().length(3)
const emailSchema = z.email()
const digitsSchema = z.string().trim().regex(/^\d+$/, 'numeric id required')
const plainDigitsSchema = z.string().trim().regex(/^\d+$/)
const prefixedSchema = z.string().trim().startsWith('ab')
const fifthSchema = z.number().multipleOf(5)
const strictThingSchema = z.strictObject({ a: z.string().trim() })
const taggedSchema = z.discriminatedUnion('t', [z.object({ t: z.literal('a') }), z.object({ t: z.literal('b') })])
const numberOrBooleanSchema = z.union([z.number(), z.boolean()])
const numericRecordSchema = z.record(z.number(), z.string().trim())
const bigintMaximumSchema = z.bigint().max(10n)
const shortTitleSchema = z.string().trim().max(1)
const uncoolSchema = z
  .string()
  .trim()
  .refine(() => false, { error: 'must be cool' })

type ZodRawIssue = z.core.$ZodRawIssue

function firstIssue(schema: z.ZodType, input: unknown): z.core.$ZodIssue {
  const parsed = schema.safeParse(input)
  if (parsed.success) {
    throw new Error('expected the schema to reject the input')
  }
  return unsafeCast<z.core.$ZodIssue>(parsed.error.issues[0])
}

describe('zodDefaultIssueMessage', () => {
  it('maps every kind of Zod default message to its catalog key and params', () => {
    expect(zodDefaultIssueMessage(firstIssue(missingNameSchema, {}))).toEqual({
      messageKey: 'validation.zod.invalidType',
      params: { expected: 'string', expectedName: 'string', received: 'undefined', receivedName: 'undefined' },
    })
    expect(zodDefaultIssueMessage(firstIssue(coercedNumberSchema, 'abc'))).toEqual({
      messageKey: 'validation.zod.invalidType',
      params: { expected: 'number', expectedName: 'number', received: 'NaN', receivedName: 'NaN' },
    })
    expect(zodDefaultIssueMessage(firstIssue(integerSchema, 1.5))).toEqual({
      messageKey: 'validation.zod.invalidType',
      params: { expected: 'int', expectedName: 'int', received: 'number', receivedName: 'number' },
    })
    expect(zodDefaultIssueMessage(firstIssue(optionSchema, 'c'))).toEqual({
      messageKey: 'validation.zod.invalidOption',
      params: { values: '"a"|"b"' },
    })
    expect(zodDefaultIssueMessage(firstIssue(literalSchema, 'y'))).toEqual({
      messageKey: 'validation.zod.invalidLiteral',
      params: { value: '"x"' },
    })
    expect(zodDefaultIssueMessage(firstIssue(longTitleSchema, 'abcdef'))).toEqual({
      messageKey: 'validation.zod.tooBig',
      params: { origin: 'string', bound: 'inclusive', maximum: 5, maximumDigits: '5' },
    })
    expect(zodDefaultIssueMessage(firstIssue(nonPositiveSchema, 0))).toEqual({
      messageKey: 'validation.zod.tooSmall',
      params: { origin: 'number', bound: 'exclusive', minimum: 0, minimumDigits: '0' },
    })
    expect(zodDefaultIssueMessage(firstIssue(threeCharacterSchema, 'ab'))).toEqual({
      messageKey: 'validation.zod.tooSmall',
      params: { origin: 'string', bound: 'exact', minimum: 3, minimumDigits: '3' },
    })
    expect(zodDefaultIssueMessage(firstIssue(emailSchema, 'nope'))).toEqual({
      messageKey: 'validation.zod.invalidFormat',
      params: { format: 'email', formatName: 'email' },
    })
    expect(zodDefaultIssueMessage(firstIssue(plainDigitsSchema, 'abc'))).toEqual({
      messageKey: 'validation.zod.invalidPattern',
      params: { pattern: '/^\\d+$/' },
    })
    expect(zodDefaultIssueMessage(firstIssue(prefixedSchema, 'zz'))).toEqual({
      messageKey: 'validation.zod.invalidString',
      params: { rule: 'startsWith', value: 'ab' },
    })
    expect(zodDefaultIssueMessage(firstIssue(fifthSchema, 7))).toEqual({
      messageKey: 'validation.zod.notMultipleOf',
      params: { divisor: 5 },
    })
    expect(zodDefaultIssueMessage(firstIssue(strictThingSchema, { a: 'x', b: 1, c: 2 }))).toEqual({
      messageKey: 'validation.zod.unrecognizedKeys',
      params: { count: 2, keys: '"b", "c"' },
    })
    expect(zodDefaultIssueMessage(firstIssue(taggedSchema, { t: 'zzz' }))).toEqual({
      messageKey: 'validation.zod.invalidDiscriminator',
      params: { options: "'a' | 'b'" },
    })
    expect(zodDefaultIssueMessage(firstIssue(numberOrBooleanSchema, 'x'))).toEqual({
      messageKey: 'validation.form.invalidInput',
    })
  })

  it('derives the key and value messages of a record-like container', () => {
    expect(zodDefaultIssueMessage(firstIssue(numericRecordSchema, { one: 'x' }))).toEqual({
      messageKey: 'validation.zod.invalidKey',
      params: { origin: 'record' },
    })
    expect(
      zodDefaultIssueMessage({ code: 'invalid_element', origin: 'map', path: [], message: 'Invalid value in map' }),
    ).toEqual({ messageKey: 'validation.zod.invalidElement', params: { origin: 'map' } })
  })

  it('leaves an author-supplied message alone, whether a catalog id or raw copy', () => {
    expect(zodDefaultIssueMessage(firstIssue(singleOptionSchema, 'b'))).toBeNull()
    expect(zodDefaultIssueMessage(firstIssue(digitsSchema, 'abc'))).toBeNull()
    expect(zodDefaultIssueMessage(firstIssue(uncoolSchema, 'x'))).toBeNull()
  })

  it('recognizes an invalid_type default without the dropped input, but not a look-alike', () => {
    expect(
      zodDefaultIssueMessage({
        code: 'invalid_type',
        expected: 'string',
        message: 'Invalid input: expected string, received number',
      }),
    ).toEqual({
      messageKey: 'validation.zod.invalidType',
      params: { expected: 'string', expectedName: 'string', received: 'number', receivedName: 'number' },
    })
    expect(
      zodDefaultIssueMessage({
        code: 'invalid_type',
        expected: 'number',
        message: 'Invalid input: expected string, received number',
      }),
    ).toBeNull()
  })

  it('passes a bigint bound as a plural category beside its exact digits', () => {
    expect(zodDefaultIssueMessage(firstIssue(bigintMaximumSchema, 11n))).toEqual({
      messageKey: 'validation.zod.tooBig',
      params: { origin: 'bigint', bound: 'inclusive', maximum: 10, maximumDigits: '10' },
    })
  })

  it('answers the generic key for a message-less custom issue and null for a malformed issue', () => {
    expect(zodDefaultIssueMessage({ code: 'custom', path: [], message: 'Invalid input' })).toEqual({
      messageKey: 'validation.form.invalidInput',
    })
    expect(zodDefaultIssueMessage(null)).toBeNull()
    expect(zodDefaultIssueMessage({ code: 'invalid_value', message: 'Invalid option: expected one of "a"' })).toBeNull()
  })

  it('relies on Zod keeping its default English error map', () => {
    const issue = firstIssue(shortTitleSchema, 'ab')
    const rawIssue = unsafeCast<ZodRawIssue>(issue)
    const configuredLocaleError = z.core.config().localeError
    const configuredMessage = configuredLocaleError?.(rawIssue)
    const englishMessage = z.locales.en().localeError(rawIssue)

    expect(z.core.config().customError).toBeUndefined()
    expect(configuredMessage).toBe(englishMessage)
  })
})
