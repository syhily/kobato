import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { DEFAULT_AVATAR_SIZE } from '@kobato/api/floor/assets/avatar'
import { GRAVATAR_MIRROR_URLS, isAllowedMirrorUrl } from '@kobato/api/floor/assets/gravatar'
import { encodedEmail } from '@kobato/api/floor/auth/security'
import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { brandingVersionSuffix } from '@kobato/api/floor/settings/presentation'
import { idFromString } from '@kobato/api/floor/utils/id'
import { joinUrl } from '@kobato/api/floor/utils/urls'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { findEmailById } from '@kobato/db/sqlite/operations/identity/user'
import { AVATAR_STATUS, get, set, through } from '@kobato/server/infra/cache/registry'
import { compressImage, imageWidth } from '@kobato/server/infra/image/compress'
import { getLogger } from '@kobato/server/infra/logger'
import { safeFetch } from '@kobato/server/infra/safe-fetch'
import { Buffer } from 'node:buffer'
import z from 'zod'

const avatarEntrySchema = z.object({
  status: z.union([z.literal(0), z.literal(1)]),
  buffer: z.instanceof(Buffer).nullable(),
})

const githubAvatarDataUrlSchema = verbatimStringSchema.trim()

const MAX_REDIRECT_HOPS = 5
const FETCH_TIMEOUT_MS = 30_000

const MIN_AVATAR_SIZE = 16
const MAX_AVATAR_SIZE = 512

const AVATAR_SIZE_BUCKETS = [32, 64, 128, 256] as const

function bucketAvatarSize(size: number): number {
  for (const bucket of AVATAR_SIZE_BUCKETS) {
    if (size <= bucket) {
      return bucket
    }
  }
  return AVATAR_SIZE_BUCKETS[AVATAR_SIZE_BUCKETS.length - 1]
}

export const DEFAULT_AVATAR_SIZE_BUCKET = bucketAvatarSize(DEFAULT_AVATAR_SIZE)

export function resolveAvatarSize(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_AVATAR_SIZE_BUCKET
  }
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) {
    return DEFAULT_AVATAR_SIZE_BUCKET
  }
  return bucketAvatarSize(Math.min(MAX_AVATAR_SIZE, Math.max(MIN_AVATAR_SIZE, Math.trunc(parsed))))
}

export function defaultAvatarPath(settings?: BlogSettingsBundle | null): string {
  const suffix = brandingVersionSuffix(settings?.assets?.branding?.defaultAvatar)
  return `/images/default-avatar.png${suffix}`
}

export function defaultAvatarUrl(settings: BlogSettingsBundle | null | undefined): string {
  return joinUrl(requireBlogSettingsSection('siteIdentity', settings).website, defaultAvatarPath(settings))
}

function fetchErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'fetch failed'
}

interface SafeFetchOptions {
  headers?: Record<string, string>
  allowRedirect?: boolean
}

const MAX_AVATAR_BYTES = 2 * 1024 * 1024

async function safeFetchAvatar(
  label: 'avatar' | 'avatar.qq' | 'avatar.github',
  initialLink: string,
  options: SafeFetchOptions & { settings?: BlogSettingsBundle | null } = {},
): Promise<ArrayBuffer | null> {
  const { headers, allowRedirect = true, settings } = options
  const result = await safeFetch(initialLink, {
    timeoutMs: FETCH_TIMEOUT_MS,
    maxRedirects: allowRedirect ? MAX_REDIRECT_HOPS : 0,
    maxBytes: MAX_AVATAR_BYTES,
    headers,
    operation: 'comments.avatar',
    shouldFollowRedirect: (nextUrl) => nextUrl.toString() !== defaultAvatarUrl(settings),
  })
  if (result.ok) {
    return result.body
  }
  if (result.reason === 'fetch-failed' || result.reason === 'timeout') {
    getLogger(label).warn('avatar fetch failed', { error: fetchErrorMessage(result.error) })
  } else if (result.reason === 'blocked-host' || result.reason === 'bad-protocol') {
    getLogger(label).warn('avatar redirect target rejected by ssrf guard')
  }
  return null
}

export async function fetchAvatarImage(
  hash: string,
  size: number,
  settings: BlogSettingsBundle | null,
): Promise<Buffer | null> {
  const siteIdentity = requireBlogSettingsSection('siteIdentity', settings)
  const comments = requireBlogSettingsSection('comments', settings)
  if (!isAllowedMirrorUrl(comments.comments.avatar.mirror)) {
    getLogger('avatar').warn('avatar mirror url rejected by ssrf guard')
    return null
  }
  const defaultLink = defaultAvatarUrl(settings)
  const initialLink = joinUrl(comments.comments.avatar.mirror, `${hash}?s=${size}&d=${encodeURIComponent(defaultLink)}`)
  const headers: Record<string, string> = {
    Accept: 'image/png',
    Referer: siteIdentity.website,
  }

  const body = await safeFetchAvatar('avatar', initialLink, { headers, allowRedirect: true, settings })
  if (body === null) {
    return null
  }
  const buffer = Buffer.from(body)
  const width = await imageWidth(buffer)
  if (width === undefined || width < size) {
    return null
  }
  return compressImage(buffer)
}

const MIRROR_PROBE_TIMEOUT_MS = 5_000

const MIRROR_PROBE_HASH = 'd41d8cd98f00b204e9800998ecf8427e'

export interface AvatarMirrorProbe {
  url: string
  reachable: boolean
  latencyMs: number
}

async function probeAvatarMirror(url: string): Promise<AvatarMirrorProbe> {
  const started = performance.now()
  const result = await safeFetch(`${url}/${MIRROR_PROBE_HASH}?s=32&d=404`, {
    timeoutMs: MIRROR_PROBE_TIMEOUT_MS,
    maxRedirects: 2,
    maxBytes: 16 * 1024,
    operation: 'comments.avatar.probe',
  })
  const latencyMs = Math.max(1, Math.round(performance.now() - started))
  return { url, reachable: result.ok || result.reason === 'http-error', latencyMs }
}

export async function probeAvatarMirrors(): Promise<AvatarMirrorProbe[]> {
  return Promise.all(GRAVATAR_MIRROR_URLS.map((url) => probeAvatarMirror(url)))
}

const QQ_EMAIL_RE = /^\d+@qq\.com$/i

export function isQQEmail(email: string): boolean {
  return QQ_EMAIL_RE.test(email.trim())
}

export function getQQAvatarUrl(email: string, size: number): string | null {
  const match = /^(\d+)@qq\.com$/.exec(email.trim().toLowerCase())
  if (!match) {
    return null
  }
  const spec = size > 100 ? 5 : 4
  return `https://q.qlogo.cn/headimg_dl?dst_uin=${match[1]}&spec=${spec}`
}

export async function fetchQQAvatarImage(email: string, size: number): Promise<Buffer | null> {
  const url = getQQAvatarUrl(email, size)
  if (url === null) {
    return null
  }

  const body = await safeFetchAvatar('avatar.qq', url, {
    headers: { Accept: 'image/png,image/jpeg,image/webp,*/*' },
    allowRedirect: false,
  })
  if (body === null) {
    return null
  }
  return compressImage(Buffer.from(body))
}

const GITHUB_SEARCH_URL = 'https://api.github.com/search/users'
const GITHUB_AVATAR_BASE_URL = 'https://avatars.githubusercontent.com/u'
const GITHUB_SEARCH_MAX_BYTES = 64 * 1024

const githubSearchSchema = z.object({
  items: z.tuple([z.object({ id: z.int().positive() })], z.object({ id: z.int().positive() })),
})

function parseGithubUserId(body: ArrayBuffer): number | null {
  try {
    const result = githubSearchSchema.safeParse(JSON.parse(Buffer.from(body).toString('utf8')))
    return result.success ? result.data.items[0]!.id : null
  } catch {
    return null
  }
}

export async function fetchGithubAvatarImage(
  email: string,
  size: number,
  settings: BlogSettingsBundle | null,
): Promise<Buffer | null> {
  const token = requireBlogSettingsSection('comments', settings).comments.githubToken
  if (!token) {
    return null
  }

  const search = await safeFetch(`${GITHUB_SEARCH_URL}?q=${encodeURIComponent(email.trim().toLowerCase())}+in:email`, {
    timeoutMs: FETCH_TIMEOUT_MS,
    maxRedirects: 0,
    maxBytes: GITHUB_SEARCH_MAX_BYTES,
    operation: 'comments.avatar.github',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'kobato',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  })
  if (!search.ok) {
    if (search.reason === 'fetch-failed' || search.reason === 'timeout') {
      getLogger('avatar.github').warn('github avatar lookup failed', { error: fetchErrorMessage(search.error) })
    }
    return null
  }
  const id = parseGithubUserId(search.body)
  if (id === null) {
    return null
  }

  const body = await safeFetchAvatar('avatar.github', `${GITHUB_AVATAR_BASE_URL}/${id}?s=${size}`, {
    headers: { Accept: 'image/png', 'User-Agent': 'kobato' },
  })
  if (body === null) {
    return null
  }
  return compressImage(Buffer.from(body))
}

export async function fetchAvatarByChain(
  identity: { email: string | null; hash: string },
  size: number,
  settings: BlogSettingsBundle | null,
): Promise<Buffer | null> {
  const sources = requireBlogSettingsSection('comments', settings).comments.avatar.sources
  for (const source of sources) {
    let buffer: Buffer | null = null
    if (source === 'qq' && identity.email !== null) {
      buffer = await fetchQQAvatarImage(identity.email, size)
    } else if (source === 'github' && identity.email !== null) {
      buffer = await fetchGithubAvatarImage(identity.email, size, settings)
    } else if (source === 'gravatar') {
      buffer = await fetchAvatarImage(identity.hash, size, settings)
    }
    if (buffer !== null) {
      return buffer
    }
  }
  return null
}

export async function resolveAvatarForEmail(email: string, settings: BlogSettingsBundle | null): Promise<string> {
  const hash = await encodedEmail(email)
  const comments = requireBlogSettingsSection('comments', settings).comments
  const prewarmable = comments.avatar.sources.some(
    (source) => (source === 'qq' && isQQEmail(email)) || (source === 'github' && comments.githubToken),
  )
  if (prewarmable) {
    const cached = await get('avatar', { size: DEFAULT_AVATAR_SIZE_BUCKET, email: hash }, avatarEntrySchema)
    if (cached === null) {
      const buffer = await fetchAvatarByChain({ email, hash }, DEFAULT_AVATAR_SIZE_BUCKET, settings)
      await set(
        'avatar',
        { size: DEFAULT_AVATAR_SIZE_BUCKET, email: hash },
        buffer === null
          ? { status: AVATAR_STATUS.NO_AVATAR, buffer: null }
          : { status: AVATAR_STATUS.HAVE_AVATAR, buffer },
      )
    }
  }
  return hash
}

const NUMERIC_USER_ID_RE = /^\d+$/

function isNumericUserId(value: string): boolean {
  return NUMERIC_USER_ID_RE.test(value)
}

export async function resolveAvatarInfo(
  db: Database,
  rawHash: string,
): Promise<{ email: string | null; hash: string | null }> {
  if (isNumericUserId(rawHash)) {
    const email = await findEmailById(db, idFromString(rawHash))
    if (email === null) {
      return { email: null, hash: null }
    }
    return { email, hash: await encodedEmail(email) }
  }
  return { email: null, hash: rawHash }
}

export type ServedAvatar = { kind: 'png'; buffer: Buffer } | { kind: 'redirect' }

const EMAIL_HASH_RE = /^([a-f0-9]{32}|[a-f0-9]{64})$/i

export async function serveAvatar(
  db: Database,
  hash: string,
  size: number,
  settings: BlogSettingsBundle | null,
): Promise<ServedAvatar> {
  if (!isNumericUserId(hash) && !EMAIL_HASH_RE.test(hash)) {
    return { kind: 'redirect' }
  }
  const { email, hash: canonical } = await resolveAvatarInfo(db, hash)
  if (canonical === null) {
    return { kind: 'redirect' }
  }

  const cached = await get('avatar', { size, email: canonical }, avatarEntrySchema)
  if (cached !== null) {
    if (cached.status === AVATAR_STATUS.NO_AVATAR) {
      return { kind: 'redirect' }
    }
    if (cached.buffer !== null) {
      return { kind: 'png', buffer: cached.buffer }
    }
  }

  const buffer = await fetchAvatarByChain({ email, hash: canonical }, size, settings)
  if (buffer === null) {
    await set('avatar', { size, email: canonical }, { status: AVATAR_STATUS.NO_AVATAR, buffer: null })
    return { kind: 'redirect' }
  }
  await set('avatar', { size, email: canonical }, { status: AVATAR_STATUS.HAVE_AVATAR, buffer })
  return { kind: 'png', buffer }
}

const GITHUB_AVATAR_URL = 'https://avatars.githubusercontent.com/u/1761698?s=32'

const GITHUB_AVATAR_MAX_BYTES = 512 * 1024

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary)
}

export async function fetchGithubAvatarDataUrl(): Promise<string> {
  return through('githubAvatar', {}, githubAvatarDataUrlSchema, async () => {
    try {
      const res = await fetch(GITHUB_AVATAR_URL, { signal: AbortSignal.timeout(30_000) })
      if (!res.ok) {
        return ''
      }
      const declared = Number.parseInt(res.headers.get('content-length') ?? '', 10)
      if (Number.isFinite(declared) && declared > GITHUB_AVATAR_MAX_BYTES) {
        return ''
      }
      const buffer = await res.arrayBuffer()
      if (buffer.byteLength > GITHUB_AVATAR_MAX_BYTES) {
        return ''
      }
      const contentType = res.headers.get('content-type') ?? 'image/png'
      return `data:${contentType};base64,${arrayBufferToBase64(buffer)}`
    } catch {
      return ''
    }
  })
}
