import type { MusicPlayerCardProps } from '@kobato/sdk/cards/music-player/music-player'

import { isHttpUrl } from '@kobato/api/floor/utils/safe-url'
import { InklingHostProvider, useInklingHost } from '@kobato/sdk/context/InklingHostContext'
import { type ComponentType, type RefObject, useEffect, useEffectEvent } from 'react'
import { createRoot, type Root } from 'react-dom/client'

export type MusicPlayerCardLoader = () => Promise<ComponentType<MusicPlayerCardProps>>

export interface UseMusicPlayersOptions {
  loadCard?: MusicPlayerCardLoader
}

const loadDefaultCard: MusicPlayerCardLoader = () =>
  import('@kobato/sdk/cards/music-player/music-player').then((module) => module.MusicPlayerCard)

export function safeMediaSrc(value: string | null | undefined): string | undefined {
  if (value === null || value === undefined) {
    return undefined
  }
  const trimmed = value.trim()
  if (trimmed === '') {
    return undefined
  }
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? undefined : trimmed
  }
  return isHttpUrl(trimmed) ? trimmed : undefined
}

export function useMusicPlayers(
  containerRef: RefObject<HTMLElement | null>,
  bodyHtml: string,
  options?: UseMusicPlayersOptions,
): void {
  const host = useInklingHost()
  const getHost = useEffectEvent(() => host)
  const getLoadCard = useEffectEvent(() => options?.loadCard ?? loadDefaultCard)

  useEffect(() => {
    const container = containerRef.current
    if (container === null) {
      return
    }

    const mounts = container.querySelectorAll('.aplayer[data-url]')
    if (mounts.length === 0) {
      return
    }

    const loadCard = getLoadCard()
    let cancelled = false
    const roots: Root[] = []

    void loadCard().then((MusicPlayerCard) => {
      if (cancelled) {
        return
      }
      for (const mount of mounts) {
        const url = safeMediaSrc(mount.getAttribute('data-url'))
        if (url === undefined) {
          continue
        }
        const audio: MusicPlayerCardProps = {
          name: mount.getAttribute('data-name') ?? '',
          artist: mount.getAttribute('data-artist') ?? '',
          url,
          cover: safeMediaSrc(mount.getAttribute('data-cover')),
          lrc: mount.getAttribute('data-lrc') || undefined,
        }
        mount.replaceChildren()
        const root = createRoot(mount)
        root.render(
          <InklingHostProvider value={getHost()}>
            <MusicPlayerCard {...audio} />
          </InklingHostProvider>,
        )
        roots.push(root)
      }
    })

    return () => {
      cancelled = true
      setTimeout(() => {
        for (const root of roots) {
          root.unmount()
        }
      })
    }
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [containerRef, bodyHtml])
}
