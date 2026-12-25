import { deviceEnvBeaconOutputSchema, deviceEnvBeaconSchema } from '@kobato/api/contracts/public/analytics'
import { avatarFindInputSchema, avatarFindOutputSchema } from '@kobato/api/contracts/public/avatar'
import {
  commentEditInputSchema,
  commentListInputSchema,
  commentListOutputSchema,
  commentMyCommentsInputSchema,
  commentPreviewInputSchema,
  commentPreviewOutputSchema,
  commentReplySchema,
  commentRevokeTokenInputSchema,
  commentRevokeTokenOutputSchema,
  commentRidSchema,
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
} from '@kobato/api/contracts/public/content'
import { applyFriendSchema, friendsApplyOutputSchema } from '@kobato/api/contracts/public/friends'
import { githubAvatarOutputSchema, githubReleaseOutputSchema } from '@kobato/api/contracts/public/github'
import {
  imageResolveThumbhashInputSchema,
  imageResolveThumbhashOutputSchema,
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
  publicRumStatusInputSchema,
  publicRumStatusOutputSchema,
  rumIntakeInputSchema,
  rumIntakeOutputSchema,
} from '@kobato/api/contracts/public/observability'
import {
  webmentionPublicListOutputSchema,
  webmentionPublicListSchema,
  webmentionReceiveInputSchema,
  webmentionReceiveOutputSchema,
} from '@kobato/api/contracts/public/webmentions'
import { isContentRedirectSignal } from '@kobato/api/floor/catalog/content-signals'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { getKobatoMeta } from '@kobato/api/rpc/define-procedure'
import { publicAnalyticsContract } from '@kobato/api/rpc/public/analytics'
import { avatarContract } from '@kobato/api/rpc/public/avatar'
import { commentsContract } from '@kobato/api/rpc/public/comments'
import { contentContract } from '@kobato/api/rpc/public/content'
import { friendsContract } from '@kobato/api/rpc/public/friends'
import { githubContract } from '@kobato/api/rpc/public/github'
import { imagesContract } from '@kobato/api/rpc/public/images'
import { likesContract } from '@kobato/api/rpc/public/likes'
import { musicContract } from '@kobato/api/rpc/public/music'
import { newsletterContract } from '@kobato/api/rpc/public/newsletter'
import { publicObservabilityContract } from '@kobato/api/rpc/public/observability'
import { webmentionsContract } from '@kobato/api/rpc/public/webmentions'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { ProcedureContract } from '@orpc/contract'
import { describe, expect, it } from 'vitest'

const CONTRACT_SPECS: Record<string, { contract: Record<string, unknown>; routes: Record<string, SpecNode> }> = {
  analytics: {
    contract: testFixture<Record<string, unknown>>(publicAnalyticsContract),
    routes: {
      recordDeviceEnv: {
        method: 'POST',
        input: deviceEnvBeaconSchema,
        output: deviceEnvBeaconOutputSchema,
      },
    },
  },
  observability: {
    contract: testFixture<Record<string, unknown>>(publicObservabilityContract),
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
    contract: testFixture<Record<string, unknown>>(avatarContract),
    routes: {
      find: { method: 'GET', input: avatarFindInputSchema, output: avatarFindOutputSchema },
    },
  },
  likes: {
    contract: testFixture<Record<string, unknown>>(likesContract),
    routes: {
      increase: { method: 'POST', input: likeIncreaseInput, output: likeIncreaseOutput },
      decrease: { method: 'POST', input: likeDecreaseInput, output: likeDecreaseOutput },
      validate: { method: 'GET', input: likeValidateInput, output: likeValidateOutput },
    },
  },
  friends: {
    contract: testFixture<Record<string, unknown>>(friendsContract),
    routes: {
      submit: { method: 'POST', input: applyFriendSchema, output: friendsApplyOutputSchema },
    },
  },
  newsletter: {
    contract: testFixture<Record<string, unknown>>(newsletterContract),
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
    contract: testFixture<Record<string, unknown>>(githubContract),
    routes: {
      avatar: { method: 'GET', output: githubAvatarOutputSchema },
      release: { method: 'GET', output: githubReleaseOutputSchema },
    },
  },
  images: {
    contract: testFixture<Record<string, unknown>>(imagesContract),
    routes: {
      resolveThumbhash: {
        method: 'GET',
        input: imageResolveThumbhashInputSchema,
        output: imageResolveThumbhashOutputSchema,
      },
    },
  },
  music: {
    contract: testFixture<Record<string, unknown>>(musicContract),
    routes: {
      get: { method: 'GET', input: musicGetInputSchema, output: musicGetOutputSchema },
    },
  },
  webmentions: {
    contract: testFixture<Record<string, unknown>>(webmentionsContract),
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
      const proc = testFixture<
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
  it('exposes commentsContract as one flat 6-procedure table', () => {
    expect(Object.keys(commentsContract)).toEqual([
      'replyComment',
      'loadComments',
      'edit',
      'preview',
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
})
