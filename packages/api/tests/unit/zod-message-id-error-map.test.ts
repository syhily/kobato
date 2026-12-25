import { installZodMessageIds, isZodMessageId, zodMessageIdErrorMap } from '@kobato/api/contracts/zod-message-ids'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { describe, expect, it, vi } from 'vitest'
import z from 'zod'

const missingNameSchema = z.object({ name: z.string().trim() })
const coercedNumberSchema = z.coerce.number()
const integerSchema = z.int()
const boundedIntegerSchema = z.int().min(1)
const optionSchema = z.enum(['a', 'b'])
const literalSchema = z.literal('x')
const longTitleSchema = z.string().trim().max(5)
const nonPositiveSchema = z.number().positive()
const threeCharacterSchema = z.string().trim().length(3)
const emailSchema = z.email()
const plainDigitsSchema = z.string().trim().regex(/^\d+$/)
const prefixedSchema = z.string().trim().startsWith('ab')
const lowercaseSchema = z.string().trim().check(z.lowercase())
const digestSchema = z.hash('sha256')
const fifthSchema = z.number().multipleOf(5)
const thirdOfBigSchema = z.bigint().multipleOf(3n)
const bigintMaximumSchema = z.bigint().max(10n)
const strictThingSchema = z.strictObject({ a: z.string().trim() })
const taggedSchema = z.discriminatedUnion('t', [z.object({ t: z.literal('a') }), z.object({ t: z.literal('b') })])
const exclusiveSchema = z.xor([z.string().trim().regex(/^a/), z.string().trim().regex(/^ab/)])
const numberOrBooleanSchema = z.union([z.number(), z.boolean()])
const numericRecordSchema = z.record(z.number(), z.string().trim())
const sizedSetSchema = z.set(z.string().trim()).max(1)
const anyStringSchema = z.string().trim()
const typedIdSchema = z.string().trim().min(1, 'comments.error.idInvalid')
const digitsSchema = z.string().trim().regex(/^\d+$/, 'numeric id required')
const uncoolSchema = z
  .string()
  .trim()
  .refine(() => false, { error: 'must be cool' })

type ZodRawIssue = z.core.$ZodRawIssue

const PER_PARSE = { error: zodMessageIdErrorMap }

function firstIssue(schema: z.ZodType, input: unknown): z.core.$ZodIssue {
  const parsed = schema.safeParse(input, PER_PARSE)
  if (parsed.success) {
    throw new Error('expected the schema to reject the input')
  }
  return testFixture<z.core.$ZodIssue>(parsed.error.issues[0])
}

describe('zodMessageIdErrorMap', () => {
  it('answers a catalog key for every kind of Zod default issue and records the interpolation values', () => {
    expect(firstIssue(coercedNumberSchema, 'abc')).toMatchObject({
      message: 'validation.zod.invalidType',
      code: 'invalid_type',
      params: { expected: 'number', expectedName: 'number', received: 'NaN', receivedName: 'NaN' },
    })
    expect(firstIssue(integerSchema, 1.5)).toMatchObject({
      message: 'validation.zod.invalidType',
      params: { expected: 'int', expectedName: 'int', received: 'number', receivedName: 'number' },
    })
    expect(firstIssue(optionSchema, 'c')).toMatchObject({
      message: 'validation.zod.invalidOption',
      params: { values: '"a"|"b"' },
    })
    expect(firstIssue(literalSchema, 'y')).toMatchObject({
      message: 'validation.zod.invalidLiteral',
      params: { value: '"x"' },
    })
    expect(firstIssue(longTitleSchema, 'abcdef')).toMatchObject({
      message: 'validation.zod.tooBig',
      params: { origin: 'string', bound: 'inclusive', maximum: 5, maximumDigits: '5' },
    })
    expect(firstIssue(nonPositiveSchema, 0)).toMatchObject({
      message: 'validation.zod.tooSmall',
      params: { origin: 'number', bound: 'exclusive', minimum: 0, minimumDigits: '0' },
    })
    expect(firstIssue(threeCharacterSchema, 'ab')).toMatchObject({
      message: 'validation.zod.tooSmall',
      params: { origin: 'string', bound: 'exact', minimum: 3, minimumDigits: '3' },
    })
    expect(firstIssue(sizedSetSchema, new Set(['a', 'b']))).toMatchObject({
      message: 'validation.zod.tooBig',
      params: { origin: 'set', bound: 'inclusive', maximum: 1, maximumDigits: '1' },
    })
    const dated: Record<string, unknown> = {
      code: 'too_small',
      origin: 'date',
      inclusive: true,
      minimum: Date.UTC(2024, 0, 1),
    }
    expect(zodMessageIdErrorMap(testFixture<ZodRawIssue>(dated))).toBe('validation.zod.tooSmall')
    expect(dated.params).toEqual({
      origin: 'date',
      bound: 'inclusive',
      minimum: Date.UTC(2024, 0, 1),
      minimumDigits: String(Date.UTC(2024, 0, 1)),
    })
    expect(firstIssue(emailSchema, 'nope')).toMatchObject({
      message: 'validation.zod.invalidFormat',
      params: { format: 'email', formatName: 'email' },
    })
    expect(firstIssue(digestSchema, 'nope')).toMatchObject({
      message: 'validation.zod.invalidFormat',
      params: { format: 'hash', formatName: 'sha256_hex' },
    })
    expect(firstIssue(plainDigitsSchema, 'abc')).toMatchObject({
      message: 'validation.zod.invalidPattern',
      params: { pattern: '/^\\d+$/' },
    })
    expect(firstIssue(prefixedSchema, 'zz')).toMatchObject({
      message: 'validation.zod.invalidString',
      params: { rule: 'startsWith', value: 'ab' },
    })
    expect(firstIssue(lowercaseSchema, 'ABC')).toMatchObject({
      message: 'validation.zod.invalidString',
      params: { rule: 'lowercase' },
    })
    expect(firstIssue(fifthSchema, 7)).toMatchObject({
      message: 'validation.zod.notMultipleOf',
      params: { divisor: 5 },
    })
    expect(firstIssue(thirdOfBigSchema, 10n)).toMatchObject({
      message: 'validation.zod.notMultipleOf',
      params: { divisor: '3' },
    })
    expect(firstIssue(strictThingSchema, { a: 'x', b: 1, c: 2 })).toMatchObject({
      message: 'validation.zod.unrecognizedKeys',
      params: { count: 2, keys: '"b", "c"' },
    })
    expect(firstIssue(taggedSchema, { t: 'zzz' })).toMatchObject({
      message: 'validation.zod.invalidDiscriminator',
      params: { options: "'a' | 'b'" },
    })
    expect(firstIssue(exclusiveSchema, 'abc').message).toBe('validation.zod.multipleMatches')
    expect(firstIssue(numberOrBooleanSchema, 'x').message).toBe('validation.form.invalidInput')
    expect(firstIssue(numericRecordSchema, { one: 'x' })).toMatchObject({
      message: 'validation.zod.invalidKey',
      params: { origin: 'record', originName: 'record' },
    })
  })

  it('answers the required copy whenever a value is missing', () => {
    expect(firstIssue(missingNameSchema, {})).toMatchObject({ message: 'validation.form.required', path: ['name'] })
    expect(firstIssue(anyStringSchema, undefined).message).toBe('validation.form.required')
    expect(firstIssue(anyStringSchema, null).message).toBe('validation.form.required')
  })

  it('names a received value by its stable type and words int and bigint bounds as numbers', () => {
    expect(firstIssue(anyStringSchema, new Date(0))).toMatchObject({
      params: { received: 'date', receivedName: 'date' },
    })
    expect(firstIssue(anyStringSchema, new Map())).toMatchObject({ params: { received: 'map' } })
    expect(firstIssue(anyStringSchema, new Set())).toMatchObject({ params: { received: 'set' } })
    expect(firstIssue(anyStringSchema, new File(['x'], 'a.txt'))).toMatchObject({ params: { received: 'file' } })
    expect(firstIssue(anyStringSchema, Promise.resolve(1))).toMatchObject({ params: { received: 'promise' } })
    expect(firstIssue(anyStringSchema, Number.NaN)).toMatchObject({ params: { received: 'nan', receivedName: 'nan' } })
    expect(firstIssue(integerSchema, Infinity)).toMatchObject({
      params: { expected: 'number', received: 'Infinity', receivedName: 'Infinity' },
    })
    expect(firstIssue(boundedIntegerSchema, 0)).toMatchObject({
      message: 'validation.zod.tooSmall',
      params: { origin: 'number', bound: 'inclusive', minimum: 1, minimumDigits: '1' },
    })
    expect(firstIssue(bigintMaximumSchema, 11n)).toMatchObject({
      message: 'validation.zod.tooBig',
      params: { origin: 'number', bound: 'inclusive', maximum: 10, maximumDigits: '10' },
    })
  })

  it('marks every id it answers, so a caller can tell Zod default copy from authored copy', () => {
    expect(isZodMessageId('validation.zod.invalidType')).toBe(true)
    expect(isZodMessageId('validation.form.required')).toBe(true)
    expect(isZodMessageId('comments.error.idInvalid')).toBe(false)
  })

  it('is consulted only for issues that carry no author-supplied message', () => {
    const map = vi.fn(zodMessageIdErrorMap)

    expect(typedIdSchema.safeParse('', { error: map }).error?.issues[0]?.message).toBe('comments.error.idInvalid')
    expect(digitsSchema.safeParse('abc', { error: map }).error?.issues[0]?.message).toBe('numeric id required')
    expect(uncoolSchema.safeParse('x', { error: map }).error?.issues[0]?.message).toBe('must be cool')
    expect(map).not.toHaveBeenCalled()
  })

  it('keeps the params an author already recorded on the issue', () => {
    const raw: Record<string, unknown> = { code: 'custom', input: 1, path: [], params: { foo: 'bar' } }

    expect(zodMessageIdErrorMap(testFixture<ZodRawIssue>(raw))).toBe('validation.form.invalidInput')
    expect(raw.params).toEqual({ foo: 'bar' })
  })

  it('covers every parse in the process once installed', () => {
    installZodMessageIds()
    try {
      expect(coercedNumberSchema.safeParse('abc').error?.issues[0]?.message).toBe('validation.zod.invalidType')
    } finally {
      z.config({ customError: undefined })
    }

    expect(coercedNumberSchema.safeParse('abc').error?.issues[0]?.message).toBe(
      'Invalid input: expected number, received NaN',
    )
  })
})
