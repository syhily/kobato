import type { AppLocale } from '@kobato/api/floor/i18n/locales'

import { zodIssueParams, zodMessageIdErrorMap } from '@kobato/api/contracts/zod-message-ids'
import { SUPPORTED_LOCALES } from '@kobato/api/floor/i18n/locales'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { describe, expect, it } from 'vitest'
import z from 'zod'

import { isUiMessageId } from '../../../../src/infra/http/errors'
import { createServerTranslator } from '../../../../src/infra/i18n'

const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/
const FULL_WIDTH_PUNCTUATION = '，。：「」（）；、！？'
const ICU_DATE_TIME = /\d{4}年\d{1,2}月\d{1,2}日|\d{1,2}:\d{2}/g

const missingNameSchema = z.object({ name: z.string().trim() })
const coercedNumberSchema = z.coerce.number()
const integerSchema = z.int()
const stringHolderSchema = z.object({ x: z.string().trim() })
const symbolSchema = z.symbol()
const longTitleSchema = z.string().trim().max(120)
const emptyTitleSchema = z.string().trim().min(1)
const longListSchema = z.array(z.string().trim()).max(2)
const yearSchema = z.number().min(1970)
const positiveSchema = z.number().positive()
const threeCharacterSchema = z.string().trim().length(3)
const emailSchema = z.email()
const urlSchema = z.url()
const digestSchema = z.hash('sha256')
const digitsSchema = z.string().trim().regex(/^\d+$/)
const prefixedSchema = z.string().trim().startsWith('ab')
const lowercaseSchema = z.string().trim().check(z.lowercase())
const optionSchema = z.enum(['a', 'b'])
const literalSchema = z.literal('x')
const strictThingSchema = z.strictObject({ a: z.string().trim() })
const fifthSchema = z.number().multipleOf(5)
const thirdOfBigSchema = z.bigint().multipleOf(3n)
const numberOrBooleanSchema = z.union([z.number(), z.boolean()])
const exclusiveSchema = z.xor([z.string().trim().regex(/^a/), z.string().trim().regex(/^ab/)])
const taggedSchema = z.discriminatedUnion('t', [z.object({ t: z.literal('a') }), z.object({ t: z.literal('b') })])
const numericRecordSchema = z.record(z.number(), z.string().trim())
const sizedSetSchema = z.set(z.string().trim()).max(1)
const sizedMapSchema = z.map(z.string().trim(), z.string().trim()).min(3)

type ZodRawIssue = z.core.$ZodRawIssue

function realIssues(schema: z.ZodType, input: unknown): z.core.$ZodIssue[] {
  const parsed = schema.safeParse(input)
  if (parsed.success) {
    throw new Error('expected the schema to reject the input')
  }
  return parsed.error.issues
}

function craftedIssue(issue: Record<string, unknown>): z.core.$ZodIssue {
  const raw = { path: ['field'], ...issue }
  const messageKey = zodMessageIdErrorMap(unsafeCast<ZodRawIssue>(raw))
  return unsafeCast<z.core.$ZodIssue>({ ...raw, message: messageKey })
}

function render(issue: z.core.$ZodIssue, locale: AppLocale): string {
  if (!isUiMessageId(issue.message)) {
    throw new Error(`expected a message id on the issue — is installZodMessageIds() running? got: ${issue.message}`)
  }
  return createServerTranslator(locale).format(issue.message, zodIssueParams(issue))
}

function stampText(locale: AppLocale, stamp: number): string {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(stamp))
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(new Date(stamp))
  return `${date} ${time}`
}

function expectCleanSpacing(text: string, locale: AppLocale, where: string): void {
  expect(text, `untrimmed: ${where}`).toBe(text.trim())
  expect(text, `double space: ${where}`).not.toMatch(/ {2}/)
  expect(text, `unresolved brace: ${where}`).not.toMatch(/[{}]/)
  expect(text, `space beside full-width punctuation: ${where}`).not.toMatch(
    new RegExp(`\\s[${FULL_WIDTH_PUNCTUATION}]|[${FULL_WIDTH_PUNCTUATION}]\\s`),
  )
  if (locale !== 'en-US') {
    const prose = text.replace(ICU_DATE_TIME, ' ')
    expect(prose, `Han and Latin glued together: ${where}`).not.toMatch(
      new RegExp(`${HAN.source}[A-Za-z0-9]|[A-Za-z0-9]${HAN.source}`),
    )
  }
}

const CASES: [string, () => z.core.$ZodIssue, Record<AppLocale, string>][] = [
  [
    'a missing string',
    () => realIssues(missingNameSchema, {})[0]!,
    {
      'en-US': 'This field is required.',
      'zh-CN': '请填写此项。',
      'zh-HK': '請填寫此項。',
      'zh-TW': '請填寫此欄位。',
    },
  ],
  [
    'a coerced number that is not one',
    () => realIssues(coercedNumberSchema, 'abc')[0]!,
    {
      'en-US': 'Invalid input: expected a number, received NaN',
      'zh-CN': '输入无效：应为数字，实际为 NaN',
      'zh-HK': '輸入無效：應為數字，實際為 NaN',
      'zh-TW': '輸入無效：應為數字，實際為 NaN',
    },
  ],
  [
    'a non-integer',
    () => realIssues(integerSchema, 1.5)[0]!,
    {
      'en-US': 'Invalid input: expected an integer, received a number',
      'zh-CN': '输入无效：应为整数，实际为数字',
      'zh-HK': '輸入無效：應為整數，實際為數字',
      'zh-TW': '輸入無效：應為整數，實際為數字',
    },
  ],
  [
    'an object that received a string',
    () => realIssues(stringHolderSchema, 'nope')[0]!,
    {
      'en-US': 'Invalid input: expected an object, received a string',
      'zh-CN': '输入无效：应为对象，实际为字符串',
      'zh-HK': '輸入無效：應為物件，實際為字串',
      'zh-TW': '輸入無效：應為物件，實際為字串',
    },
  ],
  [
    'a string field that received a date',
    () => realIssues(missingNameSchema, { name: new Date(0) })[0]!,
    {
      'en-US': 'Invalid input: expected a string, received a date',
      'zh-CN': '输入无效：应为字符串，实际为日期',
      'zh-HK': '輸入無效：應為字串，實際為日期',
      'zh-TW': '輸入無效：應為字串，實際為日期',
    },
  ],
  [
    'a symbol field',
    () => realIssues(symbolSchema, 1)[0]!,
    {
      'en-US': 'Invalid input: expected a symbol, received a number',
      'zh-CN': '输入无效：应为符号，实际为数字',
      'zh-HK': '輸入無效：應為 Symbol，實際為數字',
      'zh-TW': '輸入無效：應為 Symbol，實際為數字',
    },
  ],
  [
    'a class name passes through',
    () => craftedIssue({ code: 'invalid_type', expected: 'Blob', input: 1 }),
    {
      'en-US': 'Invalid input: expected Blob, received a number',
      'zh-CN': '输入无效：应为 Blob，实际为数字',
      'zh-HK': '輸入無效：應為 Blob，實際為數字',
      'zh-TW': '輸入無效：應為 Blob，實際為數字',
    },
  ],
  [
    'an integer field that received infinity',
    () => realIssues(integerSchema, Infinity)[0]!,
    {
      'en-US': 'Invalid input: expected a number, received Infinity',
      'zh-CN': '输入无效：应为数字，实际为 Infinity',
      'zh-HK': '輸入無效：應為數字，實際為 Infinity',
      'zh-TW': '輸入無效：應為數字，實際為 Infinity',
    },
  ],
  [
    'a string over its maximum',
    () => realIssues(longTitleSchema, 'x'.repeat(121))[0]!,
    {
      'en-US': 'A string must have at most 120 characters',
      'zh-CN': '字符串长度最多 120 个字符',
      'zh-HK': '字串長度最多 120 個字元',
      'zh-TW': '字串長度最多 120 個字元',
    },
  ],
  [
    'a string under its minimum',
    () => realIssues(emptyTitleSchema, '')[0]!,
    {
      'en-US': 'A string must have at least 1 character',
      'zh-CN': '字符串长度至少 1 个字符',
      'zh-HK': '字串長度至少 1 個字元',
      'zh-TW': '字串長度至少 1 個字元',
    },
  ],
  [
    'an array over its maximum',
    () => realIssues(longListSchema, ['a', 'b', 'c'])[0]!,
    {
      'en-US': 'An array must have at most 2 items',
      'zh-CN': '数组最多 2 项',
      'zh-HK': '陣列最多 2 項',
      'zh-TW': '陣列最多 2 項',
    },
  ],
  [
    'a set over its size',
    () => realIssues(sizedSetSchema, new Set(['a', 'b']))[0]!,
    {
      'en-US': 'A set must have at most 1 item',
      'zh-CN': '集合最多 1 项',
      'zh-HK': '集合最多 1 項',
      'zh-TW': '集合最多 1 項',
    },
  ],
  [
    'a map under its size',
    () => realIssues(sizedMapSchema, new Map([['a', 'b']]))[0]!,
    {
      'en-US': 'A map must have at least 3 entries',
      'zh-CN': '映射至少 3 个条目',
      'zh-HK': '映射至少 3 個項目',
      'zh-TW': '映射至少 3 個項目',
    },
  ],
  [
    'a file over its size',
    () => craftedIssue({ code: 'too_big', origin: 'file', inclusive: true, maximum: 10 }),
    {
      'en-US': 'A file must have at most 10 bytes',
      'zh-CN': '文件大小最多 10 字节',
      'zh-HK': '檔案大小最多 10 位元組',
      'zh-TW': '檔案大小最多 10 位元組',
    },
  ],
  [
    'a number under its minimum',
    () => realIssues(yearSchema, 1969)[0]!,
    {
      'en-US': 'A number must be at least 1970',
      'zh-CN': '数字不能小于 1970',
      'zh-HK': '數字不能小於 1970',
      'zh-TW': '數字不能小於 1970',
    },
  ],
  [
    'a number that must be strictly positive',
    () => realIssues(positiveSchema, 0)[0]!,
    {
      'en-US': 'A number must be greater than 0',
      'zh-CN': '数字必须大于 0',
      'zh-HK': '數字必須大於 0',
      'zh-TW': '數字必須大於 0',
    },
  ],
  [
    'a string of an exact length',
    () => realIssues(threeCharacterSchema, 'ab')[0]!,
    {
      'en-US': 'A string must have exactly 3 characters',
      'zh-CN': '字符串长度必须恰好等于 3 个字符',
      'zh-HK': '字串長度必須剛好等於 3 個字元',
      'zh-TW': '字串長度必須剛好等於 3 個字元',
    },
  ],
  [
    'a bigint bound takes the number wording',
    () => craftedIssue({ code: 'too_small', origin: 'bigint', inclusive: true, minimum: 10n }),
    {
      'en-US': 'A number must be at least 10',
      'zh-CN': '数字不能小于 10',
      'zh-HK': '數字不能小於 10',
      'zh-TW': '數字不能小於 10',
    },
  ],
  [
    'a bound on an unlisted origin takes the generic branch',
    () => craftedIssue({ code: 'too_big', origin: 'unknown', inclusive: true, maximum: 3 }),
    {
      'en-US': 'The value must be at most 3',
      'zh-CN': '该值不能大于 3',
      'zh-HK': '該值不能大於 3',
      'zh-TW': '該值不能大於 3',
    },
  ],
  [
    'an email',
    () => realIssues(emailSchema, 'nope')[0]!,
    {
      'en-US': 'Invalid email address',
      'zh-CN': '无效的邮箱地址',
      'zh-HK': '無效的電郵地址',
      'zh-TW': '無效的電子郵件地址',
    },
  ],
  [
    'a URL',
    () => realIssues(urlSchema, 'nope')[0]!,
    {
      'en-US': 'Invalid URL',
      'zh-CN': '无效的 URL',
      'zh-HK': '無效的 URL',
      'zh-TW': '無效的 URL',
    },
  ],
  [
    'a digest',
    () => realIssues(digestSchema, 'nope')[0]!,
    {
      'en-US': 'Invalid hash',
      'zh-CN': '无效的哈希值',
      'zh-HK': '無效的雜湊值',
      'zh-TW': '無效的雜湊值',
    },
  ],
  [
    'a custom format passes through',
    () => craftedIssue({ code: 'invalid_format', format: 'kobato_id' }),
    {
      'en-US': 'Invalid kobato_id',
      'zh-CN': '无效的 kobato_id',
      'zh-HK': '無效的 kobato_id',
      'zh-TW': '無效的 kobato_id',
    },
  ],
  [
    'a regex',
    () => realIssues(digitsSchema, 'abc')[0]!,
    {
      'en-US': 'Invalid string: must match pattern /^\\d+$/',
      'zh-CN': '字符串无效：必须匹配模式 /^\\d+$/',
      'zh-HK': '字串無效：必須符合模式 /^\\d+$/',
      'zh-TW': '字串無效：必須符合模式 /^\\d+$/',
    },
  ],
  [
    'a required prefix',
    () => realIssues(prefixedSchema, 'zz')[0]!,
    {
      'en-US': 'Invalid string: must start with "ab"',
      'zh-CN': '字符串无效：必须以「ab」开头',
      'zh-HK': '字串無效：必須以「ab」開頭',
      'zh-TW': '字串無效：必須以「ab」開頭',
    },
  ],
  [
    'a lowercase check',
    () => realIssues(lowercaseSchema, 'ABC')[0]!,
    {
      'en-US': 'Invalid string: must be lowercase',
      'zh-CN': '字符串无效：必须为小写',
      'zh-HK': '字串無效：必須為小寫',
      'zh-TW': '字串無效：必須為小寫',
    },
  ],
  [
    'an enum option',
    () => realIssues(optionSchema, 'c')[0]!,
    {
      'en-US': 'Invalid option: expected one of "a"|"b"',
      'zh-CN': '选项无效：应为 "a"|"b" 之一',
      'zh-HK': '選項無效：應為 "a"|"b" 之一',
      'zh-TW': '選項無效：應為 "a"|"b" 之一',
    },
  ],
  [
    'a literal',
    () => realIssues(literalSchema, 'y')[0]!,
    {
      'en-US': 'Invalid input: expected "x"',
      'zh-CN': '输入无效：应为 "x"',
      'zh-HK': '輸入無效：應為 "x"',
      'zh-TW': '輸入無效：應為 "x"',
    },
  ],
  [
    'two unrecognized keys',
    () => realIssues(strictThingSchema, { a: 'x', b: 1, c: 2 })[0]!,
    {
      'en-US': 'Unrecognized keys: "b", "c"',
      'zh-CN': '无法识别的字段："b", "c"',
      'zh-HK': '無法辨識的欄位："b", "c"',
      'zh-TW': '無法辨識的欄位："b", "c"',
    },
  ],
  [
    'one unrecognized key',
    () => realIssues(strictThingSchema, { a: 'x', b: 1 })[0]!,
    {
      'en-US': 'Unrecognized key: "b"',
      'zh-CN': '无法识别的字段："b"',
      'zh-HK': '無法辨識的欄位："b"',
      'zh-TW': '無法辨識的欄位："b"',
    },
  ],
  [
    'a number off the step',
    () => realIssues(fifthSchema, 7)[0]!,
    {
      'en-US': 'Invalid number: must be a multiple of 5',
      'zh-CN': '数字无效：必须是 5 的倍数',
      'zh-HK': '數字無效：必須是 5 的倍數',
      'zh-TW': '數字無效：必須是 5 的倍數',
    },
  ],
  [
    'a bigint off a bigint step',
    () => realIssues(thirdOfBigSchema, 10n)[0]!,
    {
      'en-US': 'Invalid number: must be a multiple of 3',
      'zh-CN': '数字无效：必须是 3 的倍数',
      'zh-HK': '數字無效：必須是 3 的倍數',
      'zh-TW': '數字無效：必須是 3 的倍數',
    },
  ],
  [
    'an exclusive union that matched twice',
    () => realIssues(exclusiveSchema, 'abc')[0]!,
    {
      'en-US': 'Invalid input: more than one option matched',
      'zh-CN': '输入无效：匹配了多个选项',
      'zh-HK': '輸入無效：符合多個選項',
      'zh-TW': '輸入無效：符合多個選項',
    },
  ],
  [
    'a union with no match',
    () => realIssues(numberOrBooleanSchema, 'x')[0]!,
    {
      'en-US': 'Invalid input data.',
      'zh-CN': '输入数据无效。',
      'zh-HK': '輸入資料無效。',
      'zh-TW': '輸入資料無效。',
    },
  ],
  [
    'a discriminated-union tag',
    () => realIssues(taggedSchema, { t: 'zzz' })[0]!,
    {
      'en-US': "Invalid discriminator value. Expected 'a' | 'b'",
      'zh-CN': "判别字段的值无效，应为 'a' | 'b'",
      'zh-HK': "辨別欄位的值無效，應為 'a' | 'b'",
      'zh-TW': "辨別欄位的值無效，應為 'a' | 'b'",
    },
  ],
  [
    'a record key',
    () => realIssues(numericRecordSchema, { one: 'x' })[0]!,
    {
      'en-US': 'Invalid key in record',
      'zh-CN': '记录中存在无效的键',
      'zh-HK': '記錄中存在無效的鍵',
      'zh-TW': '記錄中存在無效的鍵',
    },
  ],
  [
    'a map value',
    () => craftedIssue({ code: 'invalid_element', origin: 'map' }),
    {
      'en-US': 'Invalid value in map',
      'zh-CN': '映射中存在无效的值',
      'zh-HK': '映射中存在無效的值',
      'zh-TW': '映射中存在無效的值',
    },
  ],
  [
    'a set value',
    () => craftedIssue({ code: 'invalid_element', origin: 'set' }),
    {
      'en-US': 'Invalid value in set',
      'zh-CN': '集合中存在无效的值',
      'zh-HK': '集合中存在無效的值',
      'zh-TW': '集合中存在無效的值',
    },
  ],
]

describe('validation.zod.* — the Zod default copy in every locale', () => {
  for (const locale of SUPPORTED_LOCALES) {
    it(`renders every Zod default message in ${locale}`, () => {
      for (const [label, issueOf, expected] of CASES) {
        const text = render(issueOf(), locale)
        expect(text, label).toBe(expected[locale])
        expectCleanSpacing(text, locale, `${label} (${locale})`)
      }
    })
  }

  it('renders a date bound as a localized date and time', () => {
    const stamp = Date.UTC(2024, 0, 1, 8, 30)
    const issues = [
      craftedIssue({ code: 'too_small', origin: 'date', inclusive: true, minimum: stamp }),
      craftedIssue({ code: 'too_big', origin: 'date', inclusive: false, maximum: stamp }),
    ]
    for (const issue of issues) {
      for (const locale of SUPPORTED_LOCALES) {
        const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(stamp))
        const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(new Date(stamp))
        const text = render(issue, locale)

        expect(text, `${issue.code} (${locale})`).toContain(date)
        expect(text, `${issue.code} (${locale})`).toContain(time)
        expectCleanSpacing(text, locale, `${issue.code} date (${locale})`)
      }
    }
    expect(render(issues[0]!, 'en-US')).toBe(`A date must be on or after ${stampText('en-US', stamp)}`)
    expect(render(issues[1]!, 'zh-CN')).toBe(`日期必须早于 ${stampText('zh-CN', stamp)}`)
  })

  it('keeps every bound branch grammatical and cleanly spaced', () => {
    const origins = ['string', 'array', 'set', 'map', 'file', 'number', 'bigint', 'date', 'unknown']
    const modes = [{ inclusive: true }, { inclusive: false }, { exact: true }]
    for (const origin of origins) {
      for (const mode of modes) {
        for (const bound of [1, 120, 1_048_576]) {
          const value = origin === 'bigint' ? BigInt(bound) : bound
          const issues = [
            craftedIssue({ code: 'too_big', origin, ...mode, maximum: value }),
            craftedIssue({ code: 'too_small', origin, ...mode, minimum: value }),
          ]
          for (const issue of issues) {
            for (const locale of SUPPORTED_LOCALES) {
              const where = `${issue.code} ${origin} ${JSON.stringify(mode)} ${bound} (${locale})`
              const text = render(issue, locale)
              if (origin !== 'date') {
                expect(text, `bound missing: ${where}`).toContain(String(bound))
              }
              expectCleanSpacing(text, locale, where)
              if (locale === 'en-US') {
                expect(text, `plural: ${where}`).not.toMatch(/\b1 (?:characters|items|entries|bytes)\b/)
              }
            }
          }
        }
      }
    }
  })
})
