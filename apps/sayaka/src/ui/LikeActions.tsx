import type { LikeDecreaseOutput, LikeIncreaseOutput, LikeValidateOutput } from '@kobato/api/contracts/public/likes'

import { readStorageJson, writeStorageJson } from '@kobato/api/floor/utils/storage-json'
import { joinUrl } from '@kobato/api/floor/utils/urls'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import QQIcon from '@kobato/sdk/document/brand/qq.svg?react'
import WechatIcon from '@kobato/sdk/document/brand/wechat.svg?react'
import WeiboIcon from '@kobato/sdk/document/brand/weibo.svg?react'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { IconButtonContent } from '@kobato/sdk/document/ui/icon-button-content'
import { useHydrated } from '@kobato/sdk/document/use-hydrated'
import { useMutation } from '@tanstack/react-query'
import { HeartIcon } from 'lucide-react'
import { startTransition, Suspense, lazy, useCallback, useEffect, useOptimistic, useRef, useState } from 'react'
import z from 'zod'

import { PublicButton } from '@/ui/design/components/PublicButton'
import { QRDialog } from '@/ui/widgets/QRDialog'

interface LikeButtonProps {
  permalink: string
  commentKey: string
  likes: number
}

const LIKE_TOKENS_KEY = 'like-tokens'

const NumberFlow = lazy(() => import('@number-flow/react'))

const likeTokensSchema = z.record(verbatimStringSchema, verbatimStringSchema)

function readTokenMap(): Record<string, string> {
  if (typeof window === 'undefined') {
    return {}
  }
  return readStorageJson(window.localStorage, LIKE_TOKENS_KEY, likeTokensSchema) ?? {}
}

function readLikeToken(permalink: string): string | null {
  return readTokenMap()[permalink] ?? null
}

function writeLikeToken(permalink: string, token: string | null): void {
  const map = readTokenMap()
  if (token === null) {
    delete map[permalink]
  } else {
    map[permalink] = token
  }
  if (typeof window !== 'undefined') {
    writeStorageJson(window.localStorage, LIKE_TOKENS_KEY, map)
  }
}

interface LikeButtonState {
  commentKey: string
  likes: number
  liked: boolean
}

interface LikeButtonInternalState extends LikeButtonState {
  token: string | null
}

export function createLikeButtonState(commentKey: string, likes: number): LikeButtonState {
  return { commentKey, likes, liked: false }
}

export function applyLikeOptimistic(state: LikeButtonState, action: 'like' | 'unlike'): LikeButtonState {
  if (action === 'like') {
    return { ...state, liked: true, likes: state.likes + 1 }
  }
  return { ...state, liked: false, likes: Math.max(0, state.likes - 1) }
}

export function LikeButton({ permalink, commentKey, likes: initialLikes }: LikeButtonProps) {
  const { t } = useI18n()
  const [baseState, setBaseState] = useState<LikeButtonInternalState>(() => ({
    ...createLikeButtonState(commentKey, initialLikes),
    token: null,
  }))
  const [state, addOptimistic] = useOptimistic<LikeButtonState, 'like' | 'unlike'>(baseState, applyLikeOptimistic)

  const showNumberFlow = useHydrated()

  const interactionStateRef = useRef({ permalink, version: 0 })

  const validate = useMutation({
    ...orpcQuery.public.likes.validate.mutationOptions(),
  })

  const increase = useMutation({
    ...orpcQuery.public.likes.increase.mutationOptions(),
  })

  const decrease = useMutation({
    ...orpcQuery.public.likes.decrease.mutationOptions(),
  })

  const validateMutate = validate.mutate
  const increaseMutateAsync = increase.mutateAsync
  const decreaseMutateAsync = decrease.mutateAsync

  const [lastPermalink, setLastPermalink] = useState(permalink)
  if (permalink !== lastPermalink) {
    setLastPermalink(permalink)
    setBaseState({ ...createLikeButtonState(commentKey, initialLikes), token: readLikeToken(permalink) })
  }

  useEffect(() => {
    const stateRef = interactionStateRef.current
    stateRef.permalink = permalink
    const versionAtStart = stateRef.version
    const token = readLikeToken(permalink)
    if (!token) {
      return
    }
    validateMutate(
      { key: commentKey, token },
      {
        onSuccess: (data: LikeValidateOutput) => {
          if (stateRef.permalink !== permalink || stateRef.version !== versionAtStart) {
            return
          }
          if (data.valid) {
            setBaseState((prev) => (data.key === prev.commentKey ? { ...prev, liked: true, token } : prev))
          } else {
            writeLikeToken(permalink, null)
            setBaseState((prev) => (data.key === prev.commentKey ? { ...prev, liked: false, token: null } : prev))
          }
        },
      },
    )
  }, [permalink, commentKey, validateMutate])

  const isPending = increase.isPending || decrease.isPending

  const onClick = useCallback(() => {
    if (isPending) {
      return
    }
    interactionStateRef.current.version += 1
    const versionAtClick = interactionStateRef.current.version
    const expectedPermalink = permalink

    if (state.liked) {
      const token = baseState.token ?? readLikeToken(permalink)
      if (!token) {
        return
      }
      startTransition(async () => {
        addOptimistic('unlike')
        try {
          const result: LikeDecreaseOutput = await decreaseMutateAsync({ key: commentKey, token })
          if (
            interactionStateRef.current.permalink !== expectedPermalink ||
            interactionStateRef.current.version !== versionAtClick
          ) {
            return
          }
          writeLikeToken(permalink, null)
          setBaseState((prev) =>
            prev.commentKey === commentKey ? { ...prev, liked: false, likes: result.likes, token: null } : prev,
          )
        } catch {
          // Optimistic transition reverts automatically.
        }
      })
    } else {
      startTransition(async () => {
        addOptimistic('like')
        try {
          const result: LikeIncreaseOutput = await increaseMutateAsync({ key: commentKey })
          if (
            interactionStateRef.current.permalink !== expectedPermalink ||
            interactionStateRef.current.version !== versionAtClick
          ) {
            return
          }
          const nextToken = result.token ?? null
          writeLikeToken(permalink, nextToken)
          setBaseState((prev) =>
            prev.commentKey === commentKey ? { ...prev, liked: true, likes: result.likes, token: nextToken } : prev,
          )
        } catch {
          // Optimistic transition reverts automatically.
        }
      })
    }
  }, [
    isPending,
    state.liked,
    baseState.token,
    permalink,
    addOptimistic,
    decreaseMutateAsync,
    increaseMutateAsync,
    commentKey,
  ])

  return (
    <div className="mt-12 text-center">
      <button
        type="button"
        title={t('public.like.title')}
        aria-pressed={state.liked}
        aria-label={state.liked ? t('public.like.unlike') : t('public.like.like')}
        data-liked={state.liked ? 'true' : 'false'}
        onClick={onClick}
        disabled={isPending}
        className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border border-like-bg bg-like-bg px-10 text-sm font-medium whitespace-nowrap text-ink-on-dark transition-all duration-200 ease-pop outline-none hover:scale-104 hover:border-like-bg-hover hover:bg-like-bg-hover hover:text-white hover:shadow-like-hover focus-visible:shadow-focus disabled:pointer-events-none disabled:opacity-50 data-[liked=true]:border-like-active data-[liked=true]:bg-like-active data-[liked=true]:text-white data-[liked=true]:shadow-like-active [&_svg]:pointer-events-none [&_svg]:shrink-0"
      >
        <HeartIcon
          className="me-1 -mt-0.5 size-[1.1em] align-middle"
          fill="currentColor"
          size="1em"
          strokeWidth={0}
          aria-hidden
        />
        {showNumberFlow ? (
          <Suspense fallback={<span>{state.likes}</span>}>
            <NumberFlow value={state.likes} />
          </Suspense>
        ) : (
          <span>{state.likes}</span>
        )}
      </button>
    </div>
  )
}

interface LikeShareProps {
  post: {
    title: string
    summary: string
    cover: string
    permalink: string
  }
}

export function LikeShare({ post }: LikeShareProps) {
  const { website } = useSiteIdentity()
  const { t } = useI18n()
  const postURL = joinUrl(website, post.permalink)
  const qq = new URLSearchParams({
    url: postURL,
    pics: post.cover,
    summary: post.summary,
  }).toString()
  const weibo = new URLSearchParams({
    url: postURL,
    type: 'button',
    language: 'zh_cn',
    pic: post.cover,
    searchPic: 'true',
    title: `【${post.title}】${post.summary}`,
  }).toString()

  return (
    <div className="mt-6 text-center">
      <span className="mx-1">
        <PublicButton
          tone="surface"
          size="icon-lg"
          shape="circle"
          className="size-10.5"
          render={
            <a href={`https://connect.qq.com/widget/shareqq/index.html?${qq}`} aria-label={t('public.like.shareQq')} />
          }
          title={t('public.like.shareQq')}
        >
          <IconButtonContent>
            <QQIcon className="size-5" />
          </IconButtonContent>
        </PublicButton>
      </span>
      <span className="mx-1">
        <QRDialog
          url={postURL}
          name={t('public.like.wechatQrHint')}
          title={t('public.like.shareWechat')}
          trigger={<WechatIcon className="size-5" />}
          tone="surface"
          className="size-10.5"
        />
      </span>
      <span className="mx-1">
        <PublicButton
          tone="surface"
          size="icon-lg"
          shape="circle"
          className="size-10.5"
          render={
            <a href={`https://service.weibo.com/share/share.php?${weibo}`} aria-label={t('public.like.shareWeibo')} />
          }
          title={t('public.like.shareWeibo')}
        >
          <IconButtonContent>
            <WeiboIcon className="size-5" />
          </IconButtonContent>
        </PublicButton>
      </span>
    </div>
  )
}
