import { APP_REPOSITORY } from '@kobato/server/infra/app-identity'
import process from 'node:process'
import z from 'zod'

export const UPDATE_FEED_ENV = 'KOBATO_UPDATE_FEED'

const FEED_TIMEOUT_MS = 30_000

const releaseFeedSchema = z.object({
  tagName: z.string().trim().min(1),
  htmlUrl: z.string().trim().min(1),
  name: z.string().trim().default(''),
  publishedAt: z.string().trim().default(''),
  assetsBaseUrl: z.url(),
})

export type ReleaseFeed = z.output<typeof releaseFeedSchema>

export function releaseAssetsBaseUrl(tagName: string): string {
  return `${APP_REPOSITORY}/releases/download/${tagName}`
}

export function updateFeedUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const url = env[UPDATE_FEED_ENV]
  return url === undefined || url === '' ? null : url
}

export type ReleaseFeedErrorKind = 'unreachable' | 'http' | 'invalid'

export class ReleaseFeedError extends Error {
  readonly kind: ReleaseFeedErrorKind
  constructor(kind: ReleaseFeedErrorKind, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ReleaseFeedError'
    this.kind = kind
  }
}

export async function fetchReleaseFeed(url: string): Promise<ReleaseFeed> {
  let res: Response
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(FEED_TIMEOUT_MS) })
  } catch (error) {
    throw new ReleaseFeedError(
      'unreachable',
      `update feed ${url} is unreachable: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    )
  }
  if (!res.ok) {
    throw new ReleaseFeedError('http', `update feed ${url} answered HTTP ${res.status}`)
  }
  const parsed = releaseFeedSchema.safeParse(await res.json().catch(() => null))
  if (!parsed.success) {
    throw new ReleaseFeedError('invalid', `update feed ${url} is not a release feed document`)
  }
  return parsed.data
}
