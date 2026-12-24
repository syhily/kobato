import { apiContract } from '@kobato/api/contract'
import { publicContract } from '@kobato/api/public-contract'
import { getKobatoMeta, httpMethodOfProcedure } from '@kobato/api/rpc/define-procedure'
import { describe, expect, it } from 'vitest'

const PUBLIC_ROUTE_MANIFEST: Record<string, string> = {
  'content.bootstrap': 'GET /content.bootstrap',
  'content.home': 'GET /content.home',
  'content.posts.list': 'GET /content.posts.list',
  'content.posts.bySlug': 'GET /content.posts.bySlug',
  'content.pages.bySlug': 'GET /content.pages.bySlug',
  'content.comments.byKey': 'GET /content.comments.byKey',
  'content.search': 'GET /content.search',
  'content.categories.list': 'GET /content.categories.list',
  'content.archives': 'GET /content.archives',
  'comments.replyComment': 'POST /comments.replyComment',
  'comments.loadComments': 'GET /comments.loadComments',
  'comments.getRaw': 'GET /comments.getRaw',
  'comments.edit': 'POST /comments.edit',
  'comments.preview': 'POST /comments.preview',
  'comments.updateOwn': 'POST /comments.updateOwn',
  'comments.requestDeleteOwn': 'POST /comments.requestDeleteOwn',
  'comments.cancelDeleteOwn': 'POST /comments.cancelDeleteOwn',
  'comments.revokeToken': 'POST /comments.revokeToken',
  'comments.myComments': 'GET /comments.myComments',
  'likes.increase': 'POST /likes.increase',
  'likes.decrease': 'POST /likes.decrease',
  'likes.validate': 'GET /likes.validate',
  'friends.submit': 'POST /friends.submit',
  'notifications.list': 'GET /notifications.list',
  'notifications.unreadCount': 'GET /notifications.unreadCount',
  'notifications.markRead': 'POST /notifications.markRead',
  'notifications.markUnread': 'POST /notifications.markUnread',
  'notifications.thread': 'GET /notifications.thread',
  'notifications.reply': 'POST /notifications.reply',
  'newsletter.subscribe': 'POST /newsletter.subscribe',
  'newsletter.confirm': 'POST /newsletter.confirm',
  'newsletter.unsubscribe': 'POST /newsletter.unsubscribe',
  'webmentions.list': 'GET /webmentions.list',
  'avatar.find': 'GET /avatar.find',
  'github.avatar': 'GET /github.avatar',
  'github.release': 'GET /github.release',
  'images.resolveThumbhash': 'GET /images.resolveThumbhash',
  'music.get': 'GET /music.get',
  'analytics.recordDeviceEnv': 'POST /analytics.recordDeviceEnv',
  'observability.rumStatus': 'GET /observability.rumStatus',
  'observability.rumIntake': 'POST /observability.rumIntake',
  'webmentions.receive': 'POST /webmentions.receive',
  'feeds.rss': 'GET /feeds.rss',
  'feeds.atom': 'GET /feeds.atom',
  'sitemap.xml': 'GET /sitemap.xml',
  'images.og': 'GET /images.og',
  'images.calendar': 'GET /images.calendar',
  'avatar.image': 'GET /avatar.image',
  'branding.asset': 'GET /branding.asset',
  'fonts.embedded': 'GET /fonts.embedded',
  'storage.object': 'GET /storage.object',
}

const PUBLIC_POST_PROCEDURES: readonly string[] = [
  'comments.replyComment',
  'comments.edit',
  'comments.preview',
  'comments.updateOwn',
  'comments.requestDeleteOwn',
  'comments.cancelDeleteOwn',
  'comments.revokeToken',
  'likes.increase',
  'likes.decrease',
  'friends.submit',
  'notifications.markRead',
  'notifications.markUnread',
  'notifications.reply',
  'newsletter.subscribe',
  'newsletter.confirm',
  'newsletter.unsubscribe',
  'analytics.recordDeviceEnv',
  'webmentions.receive',
  'observability.rumIntake',
]

type ContractProcedure = Parameters<typeof httpMethodOfProcedure>[0]

function isContractProcedure(value: unknown): value is ContractProcedure {
  return typeof value === 'object' && value !== null && '~orpc' in value
}

function flatten(value: unknown, prefix = '', out: Map<string, ContractProcedure> = new Map()) {
  if (isContractProcedure(value)) {
    out.set(prefix, value)
    return out
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix === '' ? key : `${prefix}.${key}`, out)
    }
  }
  return out
}

describe('public API contract seam', () => {
  const publicProcedures = flatten(publicContract)

  it('exposes exactly the eighteen public domains', () => {
    expect(Object.keys(publicContract)).toEqual([
      'content',
      'comments',
      'likes',
      'friends',
      'notifications',
      'newsletter',
      'webmentions',
      'avatar',
      'github',
      'images',
      'music',
      'branding',
      'fonts',
      'storage',
      'analytics',
      'observability',
      'feeds',
      'sitemap',
    ])
  })

  it('pins every canonical RPC procedure key and HTTP method on the real /rpc/public tree', () => {
    expect([...publicProcedures.keys()].sort()).toEqual(Object.keys(PUBLIC_ROUTE_MANIFEST).sort())
    for (const [key, procedure] of publicProcedures) {
      const httpMethod = httpMethodOfProcedure(procedure)
      expect(httpMethod, key).toBe(PUBLIC_ROUTE_MANIFEST[key].split(' ')[0])
    }
  })

  it('derives transport paths from the contract tree keys alone', () => {
    const canonicalPaths = [...publicProcedures.keys()].sort().map((key) => `/rpc/public/${key.replaceAll('.', '/')}`)
    expect(canonicalPaths).toEqual(
      Object.keys(PUBLIC_ROUTE_MANIFEST)
        .sort()
        .map((key) => `/rpc/public/${key.replaceAll('.', '/')}`),
    )
  })

  it('keeps public mutations to the comment writes, likes, friend apply, the notification writes, newsletter, the anonymous device beacon, and the two inbound protocols', () => {
    const posts = [...publicProcedures]
      .filter(([, procedure]) => httpMethodOfProcedure(procedure) === 'POST')
      .map(([key]) => key)
    expect(posts.sort()).toEqual([...PUBLIC_POST_PROCEDURES].sort())
  })

  it('keeps the comment token reads on GET', () => {
    expect(httpMethodOfProcedure(publicProcedures.get('comments.myComments')!)).toBe('GET')
    expect(httpMethodOfProcedure(publicProcedures.get('comments.getRaw')!)).toBe('GET')
  })

  it('never mixes account or admin procedures into the public tree', () => {
    expect(apiContract.public).toBe(publicContract)

    const publicKeys = new Set(publicProcedures.keys())
    expect([...publicKeys].some((key) => key.startsWith('admin') || key.startsWith('auth.'))).toBe(false)
    for (const key of publicKeys) {
      expect(key.startsWith('/')).toBe(false)
    }
  })

  it('answers the Webmention receive and the RUM intake as contract procedures, and marks neither an anonymous public read', () => {
    expect(publicProcedures.has('webmentions.receive')).toBe(true)
    expect(publicProcedures.has('observability.rumIntake')).toBe(true)
    for (const key of ['webmentions.receive', 'observability.rumIntake']) {
      const meta = getKobatoMeta(publicProcedures.get(key)!)
      expect(meta?.publicRead, key).toBeUndefined()
      expect(meta?.csrfExempt, key).toBe(true)
    }
    expect([...publicProcedures.keys()].filter((key) => key.startsWith('webmentions.')).sort()).toEqual([
      'webmentions.list',
      'webmentions.receive',
    ])
  })
})
