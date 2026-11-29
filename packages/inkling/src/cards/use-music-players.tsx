import type { MusicPlayerCardProps } from '@kobato/inkling/cards/music-player/music-player'

import { isHttpUrl } from '@kobato/api/floor/utils/safe-url'
import { InklingHostProvider, useInklingHost } from '@kobato/inkling/context/InklingHostContext'
import { type RefObject, useEffect, useEffectEvent } from 'react'
import { createRoot, type Root } from 'react-dom/client'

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

export function useMusicPlayers(containerRef: RefObject<HTMLElement | null>, bodyHtml: string): void {
  const host = useInklingHost()
  const getHost = useEffectEvent(() => host)

  useEffect(() => {
    const container = containerRef.current
    if (container === null) {
      return
    }

    const mounts = container.querySelectorAll('.aplayer[data-url]')
    if (mounts.length === 0) {
      return
    }

    let cancelled = false
    const roots: Root[] = []

    void import('@kobato/inkling/cards/music-player/music-player').then(({ MusicPlayerCard }) => {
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
