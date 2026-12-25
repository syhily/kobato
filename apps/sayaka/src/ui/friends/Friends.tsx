import type { Friend } from '@kobato/api/floor/catalog/model'

import { shuffle } from '@kobato/api/floor/utils/sampling'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Image } from '@kobato/sdk/document/ui/image'
import { useMemo } from 'react'

import { coverBackdropClass, emptyStateBoxClass } from '@/ui/post/postChrome'

interface FriendsProps {
  friends: Friend[]
}

export function Friends({ friends }: FriendsProps) {
  const { t } = useI18n()
  const list = useMemo(
    () => shuffle([...friends], `friends:${friends.map((friend) => `${friend.website}:${friend.homepage}`).join('|')}`),
    [friends],
  )

  if (list.length === 0) {
    return (
      <div className={emptyStateBoxClass}>
        <div className="my-auto">
          <div>{t('public.friends.empty')}</div>
        </div>
      </div>
    )
  }

  return (
    <div className="not-typeset mt-10 px-4 md:mt-8 md:px-0">
      <h2 className="mb-6 text-xl text-muted-foreground md:mb-4 md:text-2xl">
        {t('public.friends.title')}{' '}
        <span className="mb-6 text-sm text-primary md:mb-4">{t('public.friends.subtitle')}</span>
      </h2>
      <div className="-mx-2 -mt-4 flex flex-wrap md:-mx-3 md:-mt-6">
        {list.map((friend) => (
          <div
            key={friend.website}
            className="mt-4 box-border flex w-full max-w-full shrink-0 px-2 md:mt-6 md:w-1/3 md:px-3"
          >
            <div className="relative m-0 mb-7 flex min-w-0 flex-1 flex-col bg-canvas wrap-break-word shadow-card">
              <div className="relative block aspect-3/1 shrink-0 overflow-hidden">
                <div className={cn('absolute inset-0', coverBackdropClass)}>
                  <Image
                    src={friend.poster}
                    alt={friend.website}
                    width={1280}
                    height={425}
                    thumbhash={friend.posterThumbhash}
                    sizes="(max-width: 768px) 100vw, 33vw"
                    fill
                    fit="cover"
                    block
                  />
                </div>
              </div>
              <div className="flex flex-1 flex-col justify-center px-4 pt-3 pb-4">
                <div className="flex-1">
                  <div className="m-0 block overflow-hidden leading-body font-semibold text-inherit">
                    {friend.website}
                  </div>
                  <div className="mt-1 line-clamp-2 text-sm text-subtle-foreground">
                    {friend.description ? friend.description : ' '}
                  </div>
                </div>
              </div>
              <a
                href={friend.homepage}
                target="_blank"
                rel="nofollow noreferrer"
                className="absolute inset-0 z-1 size-full"
                aria-label={t('public.friends.visit', { site: friend.website })}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
