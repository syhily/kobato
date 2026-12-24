import { type AnyProcedureContract, ProcedureContract } from '@orpc/contract'
import { describe, expect, it } from 'vitest'

import { resourceOutputSchema } from '../../src/contracts/primitives'
import { deviceEnvBeaconOutputSchema, deviceEnvBeaconSchema } from '../../src/contracts/public/analytics'
import {
  avatarFindInputSchema,
  avatarFindOutputSchema,
  avatarImageInputSchema,
  avatarImageOutputSchema,
} from '../../src/contracts/public/avatar'
import { brandingAssetInputSchema, brandingAssetOutputSchema } from '../../src/contracts/public/branding'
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
} from '../../src/contracts/public/comments'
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
} from '../../src/contracts/public/content'
import { feedOutputSchema, feedScopeInputSchema } from '../../src/contracts/public/feeds'
import { embeddedFontInputSchema, embeddedFontOutputSchema } from '../../src/contracts/public/fonts'
import { applyFriendSchema, friendsApplyOutputSchema } from '../../src/contracts/public/friends'
import { githubAvatarOutputSchema, githubReleaseOutputSchema } from '../../src/contracts/public/github'
import {
  calendarImageInputSchema,
  calendarImageOutputSchema,
  imageResolveThumbhashInputSchema,
  imageResolveThumbhashOutputSchema,
  ogImageInputSchema,
  ogImageOutputSchema,
} from '../../src/contracts/public/images'
import {
  likeDecreaseInput,
  likeDecreaseOutput,
  likeIncreaseInput,
  likeIncreaseOutput,
  likeValidateInput,
  likeValidateOutput,
} from '../../src/contracts/public/likes'
import { musicGetInputSchema, musicGetOutputSchema } from '../../src/contracts/public/music'
import {
  newsletterConfirmSchema,
  newsletterOkOutputSchema,
  newsletterSubscribeSchema,
  newsletterUnsubscribeSchema,
} from '../../src/contracts/public/newsletter'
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
} from '../../src/contracts/public/notifications'
import {
  publicRumStatusInputSchema,
  publicRumStatusOutputSchema,
  rumIntakeInputSchema,
  rumIntakeOutputSchema,
} from '../../src/contracts/public/observability'
import { sitemapInputSchema, sitemapOutputSchema } from '../../src/contracts/public/sitemap'
import { storageObjectInputSchema, storageObjectOutputSchema } from '../../src/contracts/public/storage'
import {
  webmentionPublicListOutputSchema,
  webmentionPublicListSchema,
  webmentionReceiveInputSchema,
  webmentionReceiveOutputSchema,
} from '../../src/contracts/public/webmentions'
import { unsafeCast } from '../../src/floor/utils/unsafe-cast'
import { getKobatoMeta } from '../../src/rpc/define-procedure'
import { publicAnalyticsContract } from '../../src/rpc/public/analytics'
import { avatarContract } from '../../src/rpc/public/avatar'
import { brandingContract } from '../../src/rpc/public/branding'
import {
  commentsContract,
  commentsOwnContract,
  commentsPublicContract,
  commentsTokenContract,
} from '../../src/rpc/public/comments'
import {
  contentBootstrapContract,
  contentCommentsContract,
  contentContract,
  contentDetailContract,
  contentListingsContract,
} from '../../src/rpc/public/content'
import { feedsContract } from '../../src/rpc/public/feeds'
import { fontsContract } from '../../src/rpc/public/fonts'
import { friendsContract } from '../../src/rpc/public/friends'
import { githubContract } from '../../src/rpc/public/github'
import { imagesContract } from '../../src/rpc/public/images'
import { likesContract } from '../../src/rpc/public/likes'
import { musicContract } from '../../src/rpc/public/music'
import { newsletterContract } from '../../src/rpc/public/newsletter'
import { notificationsContract } from '../../src/rpc/public/notifications'
import { publicObservabilityContract } from '../../src/rpc/public/observability'
import { sitemapContract } from '../../src/rpc/public/sitemap'
import { storageContract } from '../../src/rpc/public/storage'
import { webmentionsContract } from '../../src/rpc/public/webmentions'

interface RouteSpec {
  method: 'GET' | 'POST'
  input?: unknown
  output: unknown
}

interface ContractSpec {
  contract: Record<string, unknown>
  routes: Record<string, RouteSpec>
}

const CONTRACT_SPECS: Record<string, ContractSpec> = {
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
  'comments/public': {
    contract: unsafeCast<Record<string, unknown>>(commentsPublicContract),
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
    },
  },
  'comments/own': {
    contract: unsafeCast<Record<string, unknown>>(commentsOwnContract),
    routes: {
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
    },
  },
  'comments/token': {
    contract: unsafeCast<Record<string, unknown>>(commentsTokenContract),
    routes: {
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
  'content/bootstrap': {
    contract: unsafeCast<Record<string, unknown>>(contentBootstrapContract),
    routes: {
      bootstrap: {
        method: 'GET',
        input: contentBootstrapInputSchema,
        output: contentBootstrapOutputSchema,
      },
    },
  },
  'content/listings': {
    contract: unsafeCast<Record<string, unknown>>(contentListingsContract),
    routes: {
      home: { method: 'GET', input: contentHomeInputSchema, output: contentHomeOutputSchema },
      postsList: {
        method: 'GET',
        input: contentPostsListInputSchema,
        output: contentPostsListOutputSchema,
      },
      search: {
        method: 'GET',
        input: contentSearchInputSchema,
        output: contentSearchOutputSchema,
      },
      categoriesList: {
        method: 'GET',
        input: contentCategoriesListInputSchema,
        output: contentCategoriesListOutputSchema,
      },
      archives: {
        method: 'GET',
        input: contentArchivesInputSchema,
        output: contentArchivesOutputSchema,
      },
    },
  },
  'content/detail': {
    contract: unsafeCast<Record<string, unknown>>(contentDetailContract),
    routes: {
      postBySlug: {
        method: 'GET',
        input: contentPostBySlugInputSchema,
        output: contentPostBySlugOutputSchema,
      },
      pageBySlug: {
        method: 'GET',
        input: contentPageBySlugInputSchema,
        output: contentPageBySlugOutputSchema,
      },
    },
  },
  'content/comments': {
    contract: unsafeCast<Record<string, unknown>>(contentCommentsContract),
    routes: {
      byKey: {
        method: 'GET',
        input: contentCommentsByKeyInputSchema,
        output: contentCommentsByKeyOutputSchema,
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
}

function procedures(router: Record<string, unknown>): Record<string, AnyProcedureContract> {
  return unsafeCast<Record<string, AnyProcedureContract>>(router)
}

describe('public contract shapes', () => {
  it.each(Object.entries(CONTRACT_SPECS))('%s exposes exactly its deployed procedures', (_name, spec) => {
    expect(Object.keys(spec.contract)).toEqual(Object.keys(spec.routes))
    for (const procedure of Object.values(spec.contract)) {
      expect(procedure instanceof ProcedureContract).toBe(true)
    }
  })

  it.each(Object.entries(CONTRACT_SPECS))('%s pins every http method', (_name, spec) => {
    const procs = procedures(spec.contract)
    for (const [key, route] of Object.entries(spec.routes)) {
      expect(getKobatoMeta(procs[key])?.httpMethod, `${key} method`).toBe(route.method)
    }
  })

  it.each(Object.entries(CONTRACT_SPECS))('%s composes the contracts schemas by reference', (_name, spec) => {
    const procs = procedures(spec.contract)
    for (const [key, route] of Object.entries(spec.routes)) {
      if (route.input !== undefined) {
        expect(procs[key]['~orpc'].inputSchemas?.[0], `${key} input`).toBe(route.input)
      } else {
        expect(procs[key]['~orpc'].inputSchemas?.[0], `${key} has no input schema`).toBeUndefined()
      }
      expect(procs[key]['~orpc'].outputSchemas?.[0], `${key} output`).toBe(route.output)
    }
  })
})

describe('composed public domain contracts', () => {
  it('commentsContract merges the anonymous, own-write, and token surfaces flat', () => {
    expect(Object.keys(commentsContract)).toEqual([
      ...Object.keys(commentsPublicContract),
      ...Object.keys(commentsOwnContract),
      ...Object.keys(commentsTokenContract),
    ])
    expect(commentsContract.replyComment).toBe(commentsPublicContract.replyComment)
    expect(commentsContract.updateOwn).toBe(commentsOwnContract.updateOwn)
    expect(commentsContract.myComments).toBe(commentsTokenContract.myComments)
  })

  it('contentContract mirrors the apiRouter.public.content nesting', () => {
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
    expect(contentContract.bootstrap).toBe(contentBootstrapContract.bootstrap)
    expect(contentContract.posts.list).toBe(contentListingsContract.postsList)
    expect(contentContract.posts.bySlug).toBe(contentDetailContract.postBySlug)
    expect(contentContract.pages.bySlug).toBe(contentDetailContract.pageBySlug)
    expect(contentContract.comments.byKey).toBe(contentCommentsContract.byKey)
    expect(contentContract.categories.list).toBe(contentListingsContract.categoriesList)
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
