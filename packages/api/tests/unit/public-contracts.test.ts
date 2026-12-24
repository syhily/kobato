import { resourceOutputSchema } from '@kobato/api/contracts/primitives'
import { deviceEnvBeaconOutputSchema, deviceEnvBeaconSchema } from '@kobato/api/contracts/public/analytics'
import {
  avatarFindInputSchema,
  avatarFindOutputSchema,
  avatarImageInputSchema,
  avatarImageOutputSchema,
} from '@kobato/api/contracts/public/avatar'
import { brandingAssetInputSchema, brandingAssetOutputSchema } from '@kobato/api/contracts/public/branding'
import {
  commentEditInputSchema,
  commentGetRawOutputSchema,
  commentIdInputSchema,
  commentListInputSchema,
  commentListOutputSchema,
  commentMyCommentsInputSchema,
  commentPreviewInputSchema,
  commentPreviewOutputSchema,
  commentReplySchema,
  commentRevokeTokenInputSchema,
  commentRevokeTokenOutputSchema,
  commentRidSchema,
  commentUpdateOwnInputSchema,
  myCommentsOutputSchema,
  ownCommentMutationDto,
  replyCommentOutputSchema,
} from '@kobato/api/contracts/public/comments'
import {
  contentArchivesInputSchema,
  contentArchivesOutputSchema,
  contentBootstrapInputSchema,
  contentBootstrapOutputSchema,
  contentCategoriesListInputSchema,
  contentCategoriesListOutputSchema,
  contentCommentsByKeyInputSchema,
  contentCommentsByKeyOutputSchema,
  contentHomeInputSchema,
  contentHomeOutputSchema,
  contentPageBySlugInputSchema,
  contentPageBySlugOutputSchema,
  contentPostBySlugInputSchema,
  contentPostBySlugOutputSchema,
  contentPostsListInputSchema,
  contentPostsListOutputSchema,
  contentSearchInputSchema,
  contentSearchOutputSchema,
  isContentRedirectSignal,
} from '@kobato/api/contracts/public/content'
import { feedOutputSchema, feedScopeInputSchema } from '@kobato/api/contracts/public/feeds'
import { embeddedFontInputSchema, embeddedFontOutputSchema } from '@kobato/api/contracts/public/fonts'
import { applyFriendSchema, friendsApplyOutputSchema } from '@kobato/api/contracts/public/friends'
import { githubAvatarOutputSchema, githubReleaseOutputSchema } from '@kobato/api/contracts/public/github'
import {
  calendarImageInputSchema,
  calendarImageOutputSchema,
  imageResolveThumbhashInputSchema,
  imageResolveThumbhashOutputSchema,
  ogImageInputSchema,
  ogImageOutputSchema,
} from '@kobato/api/contracts/public/images'
import {
  likeDecreaseInput,
  likeDecreaseOutput,
  likeIncreaseInput,
  likeIncreaseOutput,
  likeValidateInput,
  likeValidateOutput,
} from '@kobato/api/contracts/public/likes'
import { musicGetInputSchema, musicGetOutputSchema } from '@kobato/api/contracts/public/music'
import {
  newsletterConfirmSchema,
  newsletterOkOutputSchema,
  newsletterSubscribeSchema,
  newsletterUnsubscribeSchema,
} from '@kobato/api/contracts/public/newsletter'
import {
  listNotificationsInput,
  listNotificationsOutput,
  markNotificationsReadInput,
  markNotificationsUnreadInput,
  notificationThreadInput,
  notificationThreadOutput,
  replyNotificationInput,
  replyNotificationOutput,
  unreadCountOutput,
} from '@kobato/api/contracts/public/notifications'
import {
  publicRumStatusInputSchema,
  publicRumStatusOutputSchema,
  rumIntakeInputSchema,
  rumIntakeOutputSchema,
} from '@kobato/api/contracts/public/observability'
import { sitemapInputSchema, sitemapOutputSchema } from '@kobato/api/contracts/public/sitemap'
import { storageObjectInputSchema, storageObjectOutputSchema } from '@kobato/api/contracts/public/storage'
import {
  webmentionPublicListOutputSchema,
  webmentionPublicListSchema,
  webmentionReceiveInputSchema,
  webmentionReceiveOutputSchema,
} from '@kobato/api/contracts/public/webmentions'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { getKobatoMeta } from '@kobato/api/rpc/define-procedure'
import { publicAnalyticsContract } from '@kobato/api/rpc/public/analytics'
import { avatarContract } from '@kobato/api/rpc/public/avatar'
import { brandingContract } from '@kobato/api/rpc/public/branding'
import { commentsContract } from '@kobato/api/rpc/public/comments'
import { contentContract } from '@kobato/api/rpc/public/content'
import { feedsContract } from '@kobato/api/rpc/public/feeds'
import { fontsContract } from '@kobato/api/rpc/public/fonts'
import { friendsContract } from '@kobato/api/rpc/public/friends'
import { githubContract } from '@kobato/api/rpc/public/github'
import { imagesContract } from '@kobato/api/rpc/public/images'
import { likesContract } from '@kobato/api/rpc/public/likes'
import { musicContract } from '@kobato/api/rpc/public/music'
import { newsletterContract } from '@kobato/api/rpc/public/newsletter'
import { notificationsContract } from '@kobato/api/rpc/public/notifications'
import { publicObservabilityContract } from '@kobato/api/rpc/public/observability'
import { sitemapContract } from '@kobato/api/rpc/public/sitemap'
import { storageContract } from '@kobato/api/rpc/public/storage'
import { webmentionsContract } from '@kobato/api/rpc/public/webmentions'
import { ProcedureContract } from '@orpc/contract'
import { describe, expect, it } from 'vitest'

const CONTRACT_SPECS: Record<string, { contract: Record<string, unknown>; routes: Record<string, SpecNode> }> = {
  analytics: {
    contract: unsafeCast<Record<string, unknown>>(publicAnalyticsContract),
    routes: {
      recordDeviceEnv: {
        method: 'POST',
        input: deviceEnvBeaconSchema,
        output: deviceEnvBeaconOutputSchema,
      },
    },
  },
  observability: {
    contract: unsafeCast<Record<string, unknown>>(publicObservabilityContract),
    routes: {
      rumStatus: {
        method: 'GET',
        input: publicRumStatusInputSchema,
        output: publicRumStatusOutputSchema,
      },
      rumIntake: {
        method: 'POST',
        input: rumIntakeInputSchema,
        output: rumIntakeOutputSchema,
      },
    },
  },
  avatar: {
    contract: unsafeCast<Record<string, unknown>>(avatarContract),
    routes: {
      find: { method: 'GET', input: avatarFindInputSchema, output: avatarFindOutputSchema },
      image: { method: 'GET', input: avatarImageInputSchema, output: avatarImageOutputSchema },
    },
  },
  likes: {
    contract: unsafeCast<Record<string, unknown>>(likesContract),
    routes: {
      increase: { method: 'POST', input: likeIncreaseInput, output: likeIncreaseOutput },
      decrease: { method: 'POST', input: likeDecreaseInput, output: likeDecreaseOutput },
      validate: { method: 'GET', input: likeValidateInput, output: likeValidateOutput },
    },
  },
  friends: {
    contract: unsafeCast<Record<string, unknown>>(friendsContract),
    routes: {
      submit: { method: 'POST', input: applyFriendSchema, output: friendsApplyOutputSchema },
    },
  },
  notifications: {
    contract: unsafeCast<Record<string, unknown>>(notificationsContract),
    routes: {
      list: {
        method: 'GET',
        input: listNotificationsInput,
        output: listNotificationsOutput,
      },
      unreadCount: { method: 'GET', output: unreadCountOutput },
      markRead: {
        method: 'POST',
        input: markNotificationsReadInput,
        output: unreadCountOutput,
      },
      markUnread: {
        method: 'POST',
        input: markNotificationsUnreadInput,
        output: unreadCountOutput,
      },
      thread: {
        method: 'GET',
        input: notificationThreadInput,
        output: notificationThreadOutput,
      },
      reply: {
        method: 'POST',
        input: replyNotificationInput,
        output: replyNotificationOutput,
      },
    },
  },
  newsletter: {
    contract: unsafeCast<Record<string, unknown>>(newsletterContract),
    routes: {
      subscribe: {
        method: 'POST',
        input: newsletterSubscribeSchema,
        output: newsletterOkOutputSchema,
      },
      confirm: {
        method: 'POST',
        input: newsletterConfirmSchema,
        output: newsletterOkOutputSchema,
      },
      unsubscribe: {
        method: 'POST',
        input: newsletterUnsubscribeSchema,
        output: newsletterOkOutputSchema,
      },
    },
  },
  github: {
    contract: unsafeCast<Record<string, unknown>>(githubContract),
    routes: {
      avatar: { method: 'GET', output: githubAvatarOutputSchema },
      release: { method: 'GET', output: githubReleaseOutputSchema },
    },
  },
  images: {
    contract: unsafeCast<Record<string, unknown>>(imagesContract),
    routes: {
      resolveThumbhash: {
        method: 'GET',
        input: imageResolveThumbhashInputSchema,
        output: imageResolveThumbhashOutputSchema,
      },
      og: { method: 'GET', input: ogImageInputSchema, output: ogImageOutputSchema },
      calendar: {
        method: 'GET',
        input: calendarImageInputSchema,
        output: calendarImageOutputSchema,
      },
    },
  },
  branding: {
    contract: unsafeCast<Record<string, unknown>>(brandingContract),
    routes: {
      asset: {
        method: 'GET',
        input: brandingAssetInputSchema,
        output: brandingAssetOutputSchema,
      },
    },
  },
  fonts: {
    contract: unsafeCast<Record<string, unknown>>(fontsContract),
    routes: {
      embedded: {
        method: 'GET',
        input: embeddedFontInputSchema,
        output: embeddedFontOutputSchema,
      },
    },
  },
  storage: {
    contract: unsafeCast<Record<string, unknown>>(storageContract),
    routes: {
      object: {
        method: 'GET',
        input: storageObjectInputSchema,
        output: storageObjectOutputSchema,
      },
    },
  },
  music: {
    contract: unsafeCast<Record<string, unknown>>(musicContract),
    routes: {
      get: { method: 'GET', input: musicGetInputSchema, output: musicGetOutputSchema },
    },
  },
  feeds: {
    contract: unsafeCast<Record<string, unknown>>(feedsContract),
    routes: {
      rss: { method: 'GET', input: feedScopeInputSchema, output: feedOutputSchema },
      atom: { method: 'GET', input: feedScopeInputSchema, output: feedOutputSchema },
    },
  },
  sitemap: {
    contract: unsafeCast<Record<string, unknown>>(sitemapContract),
    routes: {
      xml: { method: 'GET', input: sitemapInputSchema, output: sitemapOutputSchema },
    },
  },
  webmentions: {
    contract: unsafeCast<Record<string, unknown>>(webmentionsContract),
    routes: {
      list: {
        method: 'GET',
        input: webmentionPublicListSchema,
        output: webmentionPublicListOutputSchema,
      },
      receive: {
        method: 'POST',
        input: webmentionReceiveInputSchema,
        output: webmentionReceiveOutputSchema,
      },
    },
  },
  comments: {
    contract: commentsContract,
    routes: {
      replyComment: {
        method: 'POST',
        input: commentReplySchema,
        output: replyCommentOutputSchema,
      },
      loadComments: {
        method: 'GET',
        input: commentListInputSchema,
        output: commentListOutputSchema,
      },
      getRaw: {
        method: 'GET',
        input: commentRidSchema,
        output: commentGetRawOutputSchema,
      },
      edit: {
        method: 'POST',
        input: commentEditInputSchema,
        output: ownCommentMutationDto,
      },
      preview: {
        method: 'POST',
        input: commentPreviewInputSchema,
        output: commentPreviewOutputSchema,
      },
      updateOwn: {
        method: 'POST',
        input: commentUpdateOwnInputSchema,
        output: ownCommentMutationDto,
      },
      requestDeleteOwn: {
        method: 'POST',
        input: commentIdInputSchema,
        output: ownCommentMutationDto,
      },
      cancelDeleteOwn: {
        method: 'POST',
        input: commentIdInputSchema,
        output: ownCommentMutationDto,
      },
      revokeToken: {
        method: 'POST',
        input: commentRevokeTokenInputSchema,
        output: commentRevokeTokenOutputSchema,
      },
      myComments: {
        method: 'GET',
        input: commentMyCommentsInputSchema,
        output: myCommentsOutputSchema,
      },
    },
  },
  content: {
    contract: contentContract,
    routes: {
      bootstrap: {
        method: 'GET',
        input: contentBootstrapInputSchema,
        output: contentBootstrapOutputSchema,
      },
      home: { method: 'GET', input: contentHomeInputSchema, output: contentHomeOutputSchema },
      posts: {
        routes: {
          list: {
            method: 'GET',
            input: contentPostsListInputSchema,
            output: contentPostsListOutputSchema,
          },
          bySlug: {
            method: 'GET',
            input: contentPostBySlugInputSchema,
            output: contentPostBySlugOutputSchema,
          },
        },
      },
      pages: {
        routes: {
          bySlug: {
            method: 'GET',
            input: contentPageBySlugInputSchema,
            output: contentPageBySlugOutputSchema,
          },
        },
      },
      comments: {
        routes: {
          byKey: {
            method: 'GET',
            input: contentCommentsByKeyInputSchema,
            output: contentCommentsByKeyOutputSchema,
          },
        },
      },
      search: {
        method: 'GET',
        input: contentSearchInputSchema,
        output: contentSearchOutputSchema,
      },
      categories: {
        routes: {
          list: {
            method: 'GET',
            input: contentCategoriesListInputSchema,
            output: contentCategoriesListOutputSchema,
          },
        },
      },
      archives: {
        method: 'GET',
        input: contentArchivesInputSchema,
        output: contentArchivesOutputSchema,
      },
    },
  },
}

interface RouteSpec {
  method: 'GET' | 'POST'
  input?: unknown
  output: unknown
}

type SpecNode = RouteSpec | { routes: Record<string, SpecNode> }

function isSpecBranch(value: SpecNode): value is { routes: Record<string, SpecNode> } {
  return 'routes' in value
}

function flatSpecKeys(routes: Record<string, SpecNode>, prefix = ''): string[] {
  return Object.entries(routes).flatMap(([key, value]) =>
    isSpecBranch(value) ? flatSpecKeys(value.routes, `${prefix}${key}.`) : [`${prefix}${key}`],
  )
}

function flatSpecEntries(routes: Record<string, SpecNode>, prefix = ''): Array<[string, RouteSpec]> {
  const out: Array<[string, RouteSpec]> = []
  for (const [key, value] of Object.entries(routes)) {
    if (isSpecBranch(value)) {
      out.push(...flatSpecEntries(value.routes, `${prefix}${key}.`))
    } else {
      out.push([`${prefix}${key}`, value])
    }
  }
  return out
}

function leafAt(tree: unknown, keys: readonly string[]): unknown {
  let current: unknown = tree
  for (const k of keys) {
    if (!isRecord(current)) {
      throw new Error('expected nested contract')
    }
    current = current[k]
  }
  return current
}

function leafKeys(tree: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) => {
    if (value instanceof ProcedureContract) {
      return [`${prefix}${key}`]
    }
    if (!isRecord(value)) {
      throw new Error('expected contract node')
    }
    return leafKeys(value, `${prefix}${key}.`)
  })
}

describe('public contract shapes', () => {
  it.each(Object.entries(CONTRACT_SPECS))('%s exposes exactly its deployed procedure keys', (_name, spec) => {
    const contractKeys = leafKeys(isRecord(spec.contract) ? spec.contract : {})
    expect(contractKeys).toEqual(flatSpecKeys(spec.routes))
  })

  it.each(Object.entries(CONTRACT_SPECS))('%s pins every http method and schema reference', (_name, spec) => {
    for (const [key, route] of flatSpecEntries(spec.routes)) {
      const proc = unsafeCast<
        Parameters<typeof getKobatoMeta>[0] & {
          '~orpc': { meta: import('@orpc/contract').Meta; inputSchemas?: unknown[]; outputSchemas?: unknown[] }
        }
      >(leafAt(spec.contract, key.split('.')))
      expect(getKobatoMeta(proc)?.httpMethod, `${key} method`).toBe(route.method)
      expect(proc['~orpc'].inputSchemas?.[0], `${key} input`).toBe(route.input)
      expect(proc['~orpc'].outputSchemas?.[0], `${key} output`).toBe(route.output)
    }
  })
})

describe('composed public domain contracts', () => {
  it('exposes commentsContract as one flat 10-procedure table', () => {
    expect(Object.keys(commentsContract)).toEqual([
      'replyComment',
      'loadComments',
      'getRaw',
      'edit',
      'preview',
      'updateOwn',
      'requestDeleteOwn',
      'cancelDeleteOwn',
      'revokeToken',
      'myComments',
    ])
  })

  it('exposes contentContract with the nested content route tree', () => {
    expect(Object.keys(contentContract)).toEqual([
      'bootstrap',
      'home',
      'posts',
      'pages',
      'comments',
      'search',
      'categories',
      'archives',
    ])
  })
})

describe('public contracts schema sanity (spot checks)', () => {
  it('keeps the rid-regex shared by get-raw and edit', async () => {
    await expect(commentRidSchema.parseAsync({ rid: '42' })).resolves.toEqual({ rid: '42' })
    expect(commentRidSchema.safeParse({ rid: 'abc' }).success).toBe(false)
  })

  it('keeps the comment list input strict about the numeric offset', () => {
    expect(commentListInputSchema.safeParse({ page_key: '/p', offset: 3 }).success).toBe(true)
    expect(commentListInputSchema.safeParse({ page_key: '/p', offset: '3' }).success).toBe(false)
  })

  it('keeps the music player id grammar', () => {
    expect(musicGetInputSchema.safeParse({ id: 'a1b2c3d4e5f6g7h8' }).success).toBe(true)
    expect(musicGetInputSchema.safeParse({ id: 'UPPER' }).success).toBe(false)
  })

  it('isContentRedirectSignal accepts exactly the redirect signal shape', () => {
    expect(isContentRedirectSignal({ kind: 'redirect', to: '/', status: 302 })).toBe(true)
    expect(isContentRedirectSignal({ kind: 'redirect', to: '/posts/x', status: 301 })).toBe(true)
    expect(isContentRedirectSignal({ kind: 'not-modified', etag: 'W/"x"' })).toBe(false)
    expect(isContentRedirectSignal({ kind: 'redirect', to: '/', status: 303 })).toBe(false)
    expect(isContentRedirectSignal({ pageNum: 1, totalPage: 2 })).toBe(false)
    expect(isContentRedirectSignal(null)).toBe(false)
  })

  it('keeps the feed scope input to category, tag, and ifNoneMatch', () => {
    expect(feedScopeInputSchema.safeParse({}).success).toBe(true)
    expect(feedScopeInputSchema.safeParse({ category: 'tech' }).success).toBe(true)
    expect(feedScopeInputSchema.safeParse({ tag: 'ai', ifNoneMatch: 'W/"x"' }).success).toBe(true)
    expect(feedScopeInputSchema.safeParse({ category: 'a', tag: 'b' }).success).toBe(true)
    expect(feedScopeInputSchema.parse({ scope: 'tech', category: 'tech' })).toEqual({ category: 'tech' })
    expect(feedOutputSchema).toBe(resourceOutputSchema)
    expect(sitemapOutputSchema).toBe(resourceOutputSchema)
  })

  it('resourceOutputSchema answers exactly the ok / not-modified cases', () => {
    expect(
      resourceOutputSchema.safeParse({
        kind: 'ok',
        body: '<rss/>',
        etag: '"abc"',
        contentType: 'application/xml; charset=utf-8',
        cacheControl: 'public, no-cache',
        contentLanguage: 'zh-CN',
      }).success,
    ).toBe(true)
    expect(
      resourceOutputSchema.safeParse({
        kind: 'not-modified',
        etag: '"abc"',
        contentType: 'application/xml; charset=utf-8',
        cacheControl: 'public, no-cache',
        contentLanguage: null,
      }).success,
    ).toBe(true)
    expect(resourceOutputSchema.safeParse({ kind: 'redirect', to: '/' }).success).toBe(false)
    expect(resourceOutputSchema.safeParse({ kind: 'ok', body: '<rss/>' }).success).toBe(false)
  })
})
