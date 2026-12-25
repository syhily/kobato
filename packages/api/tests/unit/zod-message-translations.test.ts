import type { AppLocale } from '@kobato/api/floor/i18n/locales'

import { zodIssueParams, zodMessageIdErrorMap } from '@kobato/api/contracts/zod-message-ids'
import { SUPPORTED_LOCALES } from '@kobato/api/floor/i18n/locales'
import { makeTranslator } from '@kobato/api/tests/utils/i18n'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { describe, expect, it } from 'vitest'
import z from 'zod'

type Names = readonly [enUS: string, zhCN: string, zhHK: string, zhTW: string]

type Probe = readonly [schema: z.ZodType, input: unknown]

const COLUMN: Record<AppLocale, number> = { 'en-US': 0, 'zh-CN': 1, 'zh-HK': 2, 'zh-TW': 3 }

const invalidText = 'not a valid value'

const emailFormat = z.email()
const urlFormat = z.url()
const emojiFormat = z.emoji()
const uuidFormat = z.uuid()
const guidFormat = z.guid()
const nanoidFormat = z.nanoid()
const cuid2Format = z.cuid2()
const ulidFormat = z.ulid()
const xidFormat = z.xid()
const ksuidFormat = z.ksuid()
const datetimeFormat = z.iso.datetime()
const dateFormat = z.iso.date()
const timeFormat = z.iso.time()
const durationFormat = z.iso.duration()
const ipv4Format = z.ipv4()
const ipv6Format = z.ipv6()
const cidrv4Format = z.cidrv4()
const cidrv6Format = z.cidrv6()
const base64Format = z.base64()
const base64urlFormat = z.base64url()
const e164Format = z.e164()
const jwtFormat = z.jwt()
const macFormat = z.mac()
const hexFormat = z.hex()
const hostnameFormat = z.hostname()
const creditCardFormat = z.creditCard()
const currencyCodeFormat = z.currencyCode()
const ibanFormat = z.iban()
const digestFormat = z.hash('sha256')
const templateLiteralFormat = z.templateLiteral(['kobato-', z.number()])

const FORMAT_PROBES: readonly Probe[] = [
  [emailFormat, invalidText],
  [urlFormat, invalidText],
  [emojiFormat, invalidText],
  [uuidFormat, invalidText],
  [guidFormat, invalidText],
  [nanoidFormat, invalidText],
  [cuid2Format, invalidText],
  [ulidFormat, invalidText],
  [xidFormat, invalidText],
  [ksuidFormat, invalidText],
  [datetimeFormat, invalidText],
  [dateFormat, invalidText],
  [timeFormat, invalidText],
  [durationFormat, invalidText],
  [ipv4Format, invalidText],
  [ipv6Format, invalidText],
  [cidrv4Format, invalidText],
  [cidrv6Format, invalidText],
  [base64Format, invalidText],
  [base64urlFormat, invalidText],
  [e164Format, invalidText],
  [jwtFormat, invalidText],
  [macFormat, invalidText],
  [hexFormat, invalidText],
  [hostnameFormat, invalidText],
  [creditCardFormat, invalidText],
  [currencyCodeFormat, invalidText],
  [ibanFormat, invalidText],
  [digestFormat, invalidText],
  [templateLiteralFormat, invalidText],
]

const UNRAISABLE: ReadonlySet<string> = new Set(['cuid', 'json_string'])

const FORMAT_NAMES: readonly (readonly [format: string, names: Names])[] = [
  ['email', ['email address', '邮箱地址', '電郵地址', '電子郵件地址']],
  ['url', ['URL', ' URL', ' URL', ' URL']],
  ['emoji', ['emoji', '表情符号', '表情符號', '表情符號']],
  ['uuid', ['UUID', ' UUID', ' UUID', ' UUID']],
  ['guid', ['GUID', ' GUID', ' GUID', ' GUID']],
  ['nanoid', ['nanoid', ' nanoid', ' nanoid', ' nanoid']],
  ['cuid', ['cuid', ' cuid', ' cuid', ' cuid']],
  ['cuid2', ['cuid2', ' cuid2', ' cuid2', ' cuid2']],
  ['ulid', ['ULID', ' ULID', ' ULID', ' ULID']],
  ['xid', ['XID', ' XID', ' XID', ' XID']],
  ['ksuid', ['KSUID', ' KSUID', ' KSUID', ' KSUID']],
  ['datetime', ['ISO datetime', ' ISO 日期时间', ' ISO 日期時間', ' ISO 日期時間']],
  ['date', ['ISO date', ' ISO 日期', ' ISO 日期', ' ISO 日期']],
  ['time', ['ISO time', ' ISO 时间', ' ISO 時間', ' ISO 時間']],
  ['duration', ['ISO duration', ' ISO 时长', ' ISO 時長', ' ISO 時長']],
  ['ipv4', ['IPv4 address', ' IPv4 地址', ' IPv4 位址', ' IPv4 位址']],
  ['ipv6', ['IPv6 address', ' IPv6 地址', ' IPv6 位址', ' IPv6 位址']],
  ['cidrv4', ['IPv4 range', ' IPv4 网段', ' IPv4 網段', ' IPv4 網段']],
  ['cidrv6', ['IPv6 range', ' IPv6 网段', ' IPv6 網段', ' IPv6 網段']],
  ['base64', ['base64-encoded string', ' base64 编码字符串', ' base64 編碼字串', ' base64 編碼字串']],
  ['base64url', ['base64url-encoded string', ' base64url 编码字符串', ' base64url 編碼字串', ' base64url 編碼字串']],
  ['json_string', ['JSON string', ' JSON 字符串', ' JSON 字串', ' JSON 字串']],
  ['e164', ['E.164 number', ' E.164 电话号码', ' E.164 電話號碼', ' E.164 電話號碼']],
  ['currency_code', ['currency code', '货币代码', '貨幣代碼', '貨幣代碼']],
  ['credit_card', ['credit card number', '信用卡号', '信用卡號碼', '信用卡號碼']],
  ['iban', ['IBAN', ' IBAN', ' IBAN', ' IBAN']],
  ['jwt', ['JWT', ' JWT', ' JWT', ' JWT']],
  ['mac', ['MAC address', ' MAC 地址', ' MAC 位址', ' MAC 位址']],
  ['template_literal', ['input', '输入', '輸入', '輸入']],
  ['hex', ['hexadecimal string', '十六进制字符串', '十六進位字串', '十六進位字串']],
  ['hostname', ['hostname', '主机名', '主機名稱', '主機名稱']],
  ['hash', ['hash', '哈希值', '雜湊值', '雜湊值']],
]

const stringSchema = z.string().trim()
const numberSchema = z.number()
const arraySchema = z.array(stringSchema)
const tupleSchema = z.tuple([stringSchema])
const objectSchema = z.object({})
const recordSchema = z.record(stringSchema, stringSchema)
const mapSchema = z.map(stringSchema, stringSchema)
const setSchema = z.set(stringSchema)

const TYPE_PROBES: readonly Probe[] = [
  [stringSchema, 1],
  [numberSchema, 'x'],
  [z.int(), 1.5],
  [z.bigint(), 1],
  [z.boolean(), 1],
  [z.symbol(), 1],
  [z.undefined(), 1],
  [z.null(), 1],
  [z.nan(), 1],
  [z.void(), 1],
  [z.never(), 1],
  [z.date(), 1],
  [arraySchema, 1],
  [tupleSchema, 1],
  [objectSchema, 1],
  [recordSchema, 1],
  [mapSchema, 1],
  [setSchema, 1],
  [z.file(), 1],
  [z.function(), 1],
]

const TYPE_NAMES: readonly (readonly [type: string, names: Names])[] = [
  ['string', ['a string', '字符串', '字串', '字串']],
  ['number', ['a number', '数字', '數字', '數字']],
  ['int', ['an integer', '整数', '整數', '整數']],
  ['bigint', ['a bigint', '大整数', '大整數', '大整數']],
  ['boolean', ['a boolean', '布尔值', '布林值', '布林值']],
  ['symbol', ['a symbol', '符号', ' Symbol', ' Symbol']],
  ['undefined', ['undefined', '未定义', '未定義', '未定義']],
  ['null', ['null', '空值', '空值', '空值']],
  ['nan', ['NaN', ' NaN', ' NaN', ' NaN']],
  ['void', ['void', ' void 类型', ' void 類型', ' void 類型']],
  ['never', ['never', ' never 类型', ' never 類型', ' never 類型']],
  ['date', ['a date', '日期', '日期', '日期']],
  ['array', ['an array', '数组', '陣列', '陣列']],
  ['tuple', ['a tuple', '元组', '元組', '元組']],
  ['object', ['an object', '对象', '物件', '物件']],
  ['record', ['a record', '记录', '記錄', '記錄']],
  ['map', ['a map', '映射', '映射', '映射']],
  ['set', ['a set', '集合', '集合', '集合']],
  ['file', ['a file', '文件', '檔案', '檔案']],
  ['function', ['a function', '函数', '函數', '函式']],
  ['promise', ['a promise', ' Promise', ' Promise', ' Promise']],
]

const RECEIVED_PROBES: readonly (readonly [type: string, probe: Probe])[] = [
  ['string', [numberSchema, 'x']],
  ['number', [stringSchema, 1.5]],
  ['bigint', [stringSchema, 1n]],
  ['boolean', [stringSchema, true]],
  ['symbol', [stringSchema, Symbol('x')]],
  ['nan', [stringSchema, Number.NaN]],
  ['date', [stringSchema, new Date(0)]],
  ['array', [stringSchema, [1]]],
  ['object', [stringSchema, {}]],
  ['map', [stringSchema, new Map()]],
  ['set', [stringSchema, new Set()]],
  ['file', [stringSchema, new File(['x'], 'a.txt')]],
  ['function', [stringSchema, () => undefined]],
  ['promise', [stringSchema, Promise.resolve(1)]],
]

type ZodRawIssue = z.core.$ZodRawIssue

const PER_PARSE = { error: zodMessageIdErrorMap }

function realIssues(schema: z.ZodType, input: unknown): z.core.$ZodIssue[] {
  const parsed = schema.safeParse(input, PER_PARSE)
  if (parsed.success) {
    throw new Error('expected the schema to reject the input')
  }
  return parsed.error.issues
}

function craftedIssue(issue: Record<string, unknown>): z.core.$ZodIssue {
  const raw = { path: [], ...issue }
  const messageKey = zodMessageIdErrorMap(testFixture<ZodRawIssue>(raw))
  return testFixture<z.core.$ZodIssue>({ ...raw, message: messageKey })
}

function render(issue: z.core.$ZodIssue, locale: AppLocale): string {
  return makeTranslator(locale)(issue.message, zodIssueParams(issue))
}

function invalidFormatText(locale: AppLocale, name: string): string {
  if (locale === 'en-US') {
    return `Invalid ${name}`
  }
  return `${locale === 'zh-CN' ? '无效的' : '無效的'}${name}`
}

function expectedText(locale: AppLocale, name: string): string {
  if (locale === 'en-US') {
    return `Invalid input: expected ${name}, received a number`
  }
  if (locale === 'zh-CN') {
    return `输入无效：应为${name}，实际为数字`
  }
  return `輸入無效：應為${name}，實際為數字`
}

function receivedText(locale: AppLocale, expected: string, name: string): string {
  if (locale === 'en-US') {
    return `Invalid input: expected ${expected}, received ${name}`
  }
  if (locale === 'zh-CN') {
    return `输入无效：应为${expected}，实际为${name}`
  }
  return `輸入無效：應為${expected}，實際為${name}`
}

function sorted(values: readonly string[]): string[] {
  return [...values].sort()
}

describe('validation.zod.* — the translated inventory', () => {
  it('names every string format the installed Zod can raise, in every locale', () => {
    const raised = FORMAT_PROBES.map(([schema, input]) => {
      const issue = realIssues(schema, input)[0]
      expect(issue?.code).toBe('invalid_format')
      return testFixture<{ format: string }>(issue).format.replace(/^sha256_hex$/, 'hash')
    })

    expect(sorted(raised)).toEqual(
      sorted(FORMAT_NAMES.map(([format]) => format).filter((format) => !UNRAISABLE.has(format))),
    )
    for (const [format, names] of FORMAT_NAMES) {
      for (const locale of SUPPORTED_LOCALES) {
        const issue = craftedIssue({ code: 'invalid_format', format })
        expect(render(issue, locale), `${format} (${locale})`).toBe(invalidFormatText(locale, names[COLUMN[locale]]))
      }
    }
  })

  it('names every type the installed Zod can expect, in every locale', () => {
    const raised = TYPE_PROBES.map(([schema, input]) => testFixture<{ expected: string }>(realIssues(schema, input)[0]))

    expect(sorted(raised.map((issue) => issue.expected))).toEqual(
      sorted(TYPE_NAMES.map(([type]) => type).filter((type) => type !== 'promise')),
    )
    for (const [type, names] of TYPE_NAMES) {
      for (const locale of SUPPORTED_LOCALES) {
        const issue = craftedIssue({ code: 'invalid_type', expected: type, input: 1 })
        expect(render(issue, locale), `expected ${type} (${locale})`).toBe(expectedText(locale, names[COLUMN[locale]]))
      }
    }
  })

  it('names every type a value can arrive as, in every locale', () => {
    for (const [type, names] of TYPE_NAMES) {
      const probe = RECEIVED_PROBES.find(([name]) => name === type)
      if (probe === undefined) {
        continue
      }
      const issue = realIssues(probe[1][0], probe[1][1])[0]

      expect(issue.message, `received ${type}`).toBe('validation.zod.invalidType')
      expect(zodIssueParams(issue), `received ${type}`).toMatchObject({ received: type, receivedName: type })
      const rejecting =
        type === 'string' ? ['a number', '数字', '數字', '數字'] : ['a string', '字符串', '字串', '字串']
      for (const locale of SUPPORTED_LOCALES) {
        const rendered = render(issue, locale)
        expect(rendered, `received ${type} (${locale})`).toBe(
          receivedText(locale, rejecting[COLUMN[locale]], names[COLUMN[locale]]),
        )
      }
    }
  })
})
