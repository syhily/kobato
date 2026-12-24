import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { APP_REPOSITORY } from '@kobato/server/infra/app-identity'
import { through } from '@kobato/server/infra/cache/registry'
import {
  ReleaseFeedError,
  fetchReleaseFeed,
  releaseAssetsBaseUrl,
  updateFeedUrl,
} from '@kobato/server/infra/distribution/update-feed'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import z from 'zod'

const latestReleaseSchema = z.object({
  tagName: z.string().trim().min(1),
  htmlUrl: z.string().trim().min(1),
  name: z.string().trim(),
  publishedAt: z.string().trim().min(1),
  assetsBaseUrl: z.string().trim().min(1),
})

export interface LatestRelease {
  tagName: string
  htmlUrl: string
  name: string
  publishedAt: string
  assetsBaseUrl: string
}

export function parseRepo(full: string): { owner: string; repo: string } | null {
  const m = /github\.com\/([^/]+)\/([^/]+)/.exec(full)
  if (!m) {
    return null
  }
  return { owner: m[1]!, repo: m[2]! }
}

function isGitHubRelease(
  value: unknown,
): value is { tag_name: string; html_url: string; name: string; published_at: string } {
  if (!isRecord(value)) {
    return false
  }
  return (
    typeof value.tag_name === 'string' &&
    typeof value.html_url === 'string' &&
    typeof value.name === 'string' &&
    typeof value.published_at === 'string'
  )
}

async function fetchGitHubLatest(): Promise<LatestRelease> {
  const parsed = parseRepo(APP_REPOSITORY)
  if (!parsed) {
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('update.error.repositoryInvalid'))
  }
  const { owner, repo } = parsed
  return through('githubRelease', { owner, repo, endpoint: 'releases/latest' }, latestReleaseSchema, async () => {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/latest`, {
      signal: AbortSignal.timeout(30_000),
    })
    if (!res.ok) {
      throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('update.error.releaseFetchFailed'))
    }
    const json: unknown = await res.json()
    if (!isGitHubRelease(json)) {
      throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('update.error.releaseInvalidResponse'))
    }
    return {
      tagName: json.tag_name,
      htmlUrl: json.html_url,
      name: json.name,
      publishedAt: json.published_at,
      assetsBaseUrl: releaseAssetsBaseUrl(json.tag_name),
    }
  })
}

async function fetchFeedLatest(url: string): Promise<LatestRelease> {
  try {
    const feed = await fetchReleaseFeed(url)
    return {
      tagName: feed.tagName,
      htmlUrl: feed.htmlUrl,
      name: feed.name,
      publishedAt: feed.publishedAt,
      assetsBaseUrl: feed.assetsBaseUrl,
    }
  } catch (error) {
    if (error instanceof ReleaseFeedError) {
      throw new DomainError(
        'INTERNAL_SERVER_ERROR',
        descriptorFor(error.kind === 'invalid' ? 'update.error.feedInvalid' : 'update.error.feedFetchFailed'),
      )
    }
    throw error
  }
}

export async function fetchLatestRelease(): Promise<LatestRelease> {
  const feedUrl = updateFeedUrl()
  return feedUrl === null ? fetchGitHubLatest() : fetchFeedLatest(feedUrl)
}
