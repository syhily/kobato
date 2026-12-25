import type { BlogSettingsBundle, CustomQuote, DailyQuoteSource } from '@kobato/api/floor/settings/types'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { getLogger } from '@kobato/server/infra/logger'
import { runtimeSettings } from '@kobato/server/infra/runtime'
import { safeFetch } from '@kobato/server/infra/safe-fetch'
import { LOCAL_QUOTES } from '@kobato/server/render/calendar/local-quotes'
import { format } from 'date-fns'
import z from 'zod'

const log = getLogger('calendar')

const FETCH_OPTIONS = { timeoutMs: 5_000, maxBytes: 64_000 } as const

export interface DailyQuote {
  content: string
  author: string
}

export function pickForDate(bank: readonly DailyQuote[], date: Date): DailyQuote {
  const key = format(date, 'yyyy-MM-dd')
  let hash = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return bank[(hash >>> 0) % bank.length]
}

const shanbayQuoteSchema = z
  .object({ translation: verbatimStringSchema, author: verbatimStringSchema })
  .transform(({ translation, author }) => ({ content: translation, author }))

const optionalAuthorNameSchema = z.nullish(verbatimStringSchema)
const oneQuoteListSchema = z
  .array(z.object({ forward: verbatimStringSchema, words_info: optionalAuthorNameSchema }))
  .min(1)
const oneQuoteSchema = z
  .object({ data: z.object({ content_list: oneQuoteListSchema }) })
  .transform(({ data }) => ({ content: data.content_list[0].forward, author: data.content_list[0].words_info ?? '' }))

const hitokotoQuoteSchema = z
  .object({ hitokoto: verbatimStringSchema, from: optionalAuthorNameSchema })
  .transform(({ hitokoto, from }) => ({ content: hitokoto, author: from ?? '' }))

function parseQuote<T>(body: ArrayBuffer, schema: z.ZodType<T>): T {
  const json: unknown = JSON.parse(new TextDecoder().decode(body))
  const result = schema.safeParse(json)
  if (!result.success) {
    throw new Error('bad-payload')
  }
  return result.data
}

async function fetchShanbay(date: Date): Promise<DailyQuote> {
  const url = `https://apiv3.shanbay.com/weapps/dailyquote/quote?date=${format(date, 'yyyy-MM-dd')}`
  const res = await safeFetch(url, { ...FETCH_OPTIONS, operation: 'calendar.quote.shanbay' })
  if (!res.ok) {
    throw new Error(res.reason)
  }
  return parseQuote(res.body, shanbayQuoteSchema)
}

async function fetchOne(): Promise<DailyQuote> {
  const res = await safeFetch('http://v3.wufazhuce.com:8000/api/channel/one/0/0', {
    ...FETCH_OPTIONS,
    allowNonStandardPort: true,
    operation: 'calendar.quote.wufazhuce',
  })
  if (!res.ok) {
    throw new Error(res.reason)
  }
  return parseQuote(res.body, oneQuoteSchema)
}

async function fetchHitokoto(): Promise<DailyQuote> {
  const res = await safeFetch('https://v1.hitokoto.cn/', { ...FETCH_OPTIONS, operation: 'calendar.quote.hitokoto' })
  if (!res.ok) {
    throw new Error(res.reason)
  }
  return parseQuote(res.body, hitokotoQuoteSchema)
}

const REMOTE_PROVIDERS: Record<Exclude<DailyQuoteSource, 'custom' | 'local'>, (date: Date) => Promise<DailyQuote>> = {
  shanbay: fetchShanbay,
  one: fetchOne,
  hitokoto: fetchHitokoto,
}

export async function getDailyQuote(date: Date, settings?: BlogSettingsBundle | null): Promise<DailyQuote> {
  const { dailyQuote } = requireBlogSettingsSection('sidebar', settings ?? runtimeSettings().bundle()).sidebar
  if (dailyQuote.source === 'local') {
    return pickForDate(LOCAL_QUOTES, date)
  }
  if (dailyQuote.source === 'custom') {
    const bank: readonly CustomQuote[] = dailyQuote.customQuotes
    return pickForDate(bank.length >= 10 ? bank : LOCAL_QUOTES, date)
  }
  const source = dailyQuote.source
  try {
    return await REMOTE_PROVIDERS[source](date)
  } catch (err) {
    log.warn('Daily quote fetch failed; falling back to the built-in quote library', {
      provider: source,
      reason: err instanceof Error ? err.message : String(err),
    })
    return pickForDate(LOCAL_QUOTES, date)
  }
}
