import type { CommentItemWire as CommentItemType } from '@kobato/api/contracts/public/comments'

import { avatarImageUrl } from '@kobato/api/floor/assets/avatar'
import { brandingVersionSuffix } from '@kobato/api/floor/settings/presentation'
import { safeHref } from '@kobato/api/floor/utils/safe-url'
import { useAssetsSettingsOptional } from '@kobato/sdk/document/blog-settings-context'
import { cn } from '@kobato/sdk/document/cn'
import { AvatarSkeleton } from '@kobato/sdk/document/ui/avatar'
import { useEffect, useRef, useState } from 'react'

import { commentAuthorClass, commentAvatarClass } from '@/ui/comments/comment-item/presentation'

type AvatarLoadState = 'loading' | 'loaded' | 'error'

export function CommentAvatar({ comment, depth }: { comment: CommentItemType; depth: number }) {
  const assets = useAssetsSettingsOptional()
  const defaultAvatar = `/images/default-avatar.png${brandingVersionSuffix(assets?.branding?.defaultAvatar)}`
  const avatarSrc = avatarImageUrl(comment.userId)
  const imageRef = useRef<HTMLImageElement>(null)
  const [loadState, setLoadState] = useState<AvatarLoadState>('loading')

  useEffect(() => {
    const image = imageRef.current
    if (!image) {
      return
    }
    if (!image.complete) {
      setLoadState('loading')
      return
    }
    setLoadState(image.naturalWidth > 0 ? 'loaded' : 'error')
  }, [])

  const avatarStyle: { [key: `--${string}`]: string | undefined } = {
    '--avatar': `url('${defaultAvatar}')`,
  }

  return (
    <div
      className={cn(commentAvatarClass(depth), 'bg-(image:--avatar) bg-cover bg-center bg-no-repeat')}
      style={avatarStyle}
    >
      <img
        ref={imageRef}
        alt={comment.name}
        src={avatarSrc}
        className="size-full rounded-full object-cover"
        height={40}
        width={40}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoadState('loaded')}
        onError={() => setLoadState('error')}
      />
      {loadState === 'loading' && <AvatarSkeleton />}
    </div>
  )
}

export function CommentAuthorLine({ comment }: { comment: CommentItemType }) {
  const authorHref = safeHref(comment.link)
  const badgeStyle: { [key: `--${string}`]: string | undefined } = {
    '--badge-bg': comment.badgeColor || 'var(--brand)',
    '--badge-fg': comment.badgeTextColor || 'var(--canvas)',
  }
  return (
    <div className={commentAuthorClass}>
      {authorHref === undefined ? (
        comment.name
      ) : (
        <a href={authorHref} rel="nofollow noreferrer" target="_blank" className="align-middle">
          {comment.name}
        </a>
      )}
      {comment.badgeName && (
        <span
          className={cn(
            'inline-flex shrink-0 items-center',
            'px-1.5 py-0.5 leading-badge whitespace-nowrap',
            'rounded-full text-badge font-bold',
            'bg-(--badge-bg) text-(--badge-fg)',
          )}
          style={badgeStyle}
        >
          {comment.badgeName}
        </span>
      )}
    </div>
  )
}
