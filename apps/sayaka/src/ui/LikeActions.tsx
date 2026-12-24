import type {
  LikeDecreaseOutput as DecreaseLikeOutput,
  LikeIncreaseOutput as IncreaseLikeOutput,
  LikeValidateOutput as ValidateLikeTokenOutput,
} from '@kobato/api/contracts/public/likes'

import { joinUrl } from '@kobato/api/floor/utils/urls'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import QQIcon from '@kobato/sdk/document/brand/qq.svg?react'
import WechatIcon from '@kobato/sdk/document/brand/wechat.svg?react'
import WeiboIcon from '@kobato/sdk/document/brand/weibo.svg?react'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { IconButtonContent } from '@kobato/sdk/document/ui/icon-button-content'
import { useHydrated } from '@kobato/sdk/document/use-hydrated'
import { useMutation } from '@tanstack/react-query'
import { HeartIcon } from 'lucide-react'
import { startTransition, Suspense, lazy, useCallback, useEffect, useOptimistic, useRef, useState } from 'react'

import { QRDialog } from '@/ui/widgets/QRDialog'

export interface LikeButtonProps {
  permalink: string
  commentKey: string
  likes: number
}

const LIKE_TOKENS_KEY = 'like-tokens'

const NumberFlow = lazy(() => import('@number-flow/react'))

function isRecordOfStrings(value: unknown): value is Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  for (const [, v] of Object.entries(value)) {
    if (typeof v !== 'string') {
      return false
    }
  }
  return true
}

function readTokenMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LIKE_TOKENS_KEY)
    if (!raw) {
      return {}
    }
    const parsed: unknown = JSON.parse(raw)
    if (isRecordOfStrings(parsed)) {
      return parsed
    }
  } catch {}
  return {}
}

function readLikeToken(permalink: string): string | null {
  return readTokenMap()[permalink] ?? null
}

function writeLikeToken(permalink: string, token: string | null): void {
  try {
    const map = readTokenMap()
    if (token === null) {
      delete map[permalink]
    } else {
      map[permalink] = token
    }
    localStorage.setItem(LIKE_TOKENS_KEY, JSON.stringify(map))
  } catch {
    // Private browsing or full storage: the in-memory token still serves the session.
  }
}

export interface LikeButtonState {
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
        onSuccess: (data: ValidateLikeTokenOutput) => {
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
          const result: DecreaseLikeOutput = await decreaseMutateAsync({ key: commentKey, token })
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
          const result: IncreaseLikeOutput = await increaseMutateAsync({ key: commentKey })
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
      <Button
        variant="like"
        size="lg-wide"
        shape="pill"
        title={t('public.like.title')}
        aria-pressed={state.liked}
        aria-label={state.liked ? t('public.like.unlike') : t('public.like.like')}
        data-liked={state.liked ? 'true' : 'false'}
        onClick={onClick}
        disabled={isPending}
      >
        <HeartIcon
          className="me-1 -mt-0.5 size-heart align-middle"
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
      </Button>
    </div>
  )
}

export interface LikeShareProps {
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
        <Button
          variant="light"
          size="iconMd"
          shape="circle"
          render={
            <a href={`https://connect.qq.com/widget/shareqq/index.html?${qq}`} aria-label={t('public.like.shareQq')} />
          }
          title={t('public.like.shareQq')}
        >
          <IconButtonContent>
            <QQIcon className="size-5" />
          </IconButtonContent>
        </Button>
      </span>
      <span className="mx-1">
        <QRDialog
          url={postURL}
          name={t('public.like.wechatQrHint')}
          title={t('public.like.shareWechat')}
          trigger={<WechatIcon className="size-5" />}
          variant="light"
          size="iconMd"
          shape="circle"
        />
      </span>
      <span className="mx-1">
        <Button
          variant="light"
          size="iconMd"
          shape="circle"
          render={
            <a href={`https://service.weibo.com/share/share.php?${weibo}`} aria-label={t('public.like.shareWeibo')} />
          }
          title={t('public.like.shareWeibo')}
        >
          <IconButtonContent>
            <WeiboIcon className="size-5" />
          </IconButtonContent>
        </Button>
      </span>
    </div>
  )
}
