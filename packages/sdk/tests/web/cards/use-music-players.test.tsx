import type { MusicPlayerCardProps } from '@kobato/sdk/cards/music-player/music-player'

import { safeMediaSrc, useMusicPlayers } from '@kobato/sdk/cards/use-music-players'
import { renderHookWithInklingHost } from '@kobato/sdk/tests/utils/host'
import { act } from '@testing-library/react'
import { type ComponentType, createRef, type RefObject } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

function StubPlayerCard({ url, name, cover, lrc }: MusicPlayerCardProps) {
  return (
    <div data-stub-player="" data-url={url} data-cover={cover ?? ''} data-lrc={lrc ?? ''}>
      {name}
    </div>
  )
}

async function loadStubPlayerCard(): Promise<ComponentType<MusicPlayerCardProps>> {
  return StubPlayerCard
}

function mountContainer(html: string): { container: HTMLDivElement; ref: RefObject<HTMLDivElement | null> } {
  const container = document.createElement('div')
  container.innerHTML = html
  document.body.appendChild(container)
  const ref = createRef<HTMLDivElement>()
  ref.current = container
  return { container, ref }
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('safeMediaSrc', () => {
  it('accepts http(s) URLs and same-origin relative paths', () => {
    expect(safeMediaSrc('https://cdn.example/x.mp3')).toBe('https://cdn.example/x.mp3')
    expect(safeMediaSrc('http://cdn.example/x.mp3')).toBe('http://cdn.example/x.mp3')
    expect(safeMediaSrc('/storage/x.mp3')).toBe('/storage/x.mp3')
    expect(safeMediaSrc('  https://cdn.example/x.mp3  ')).toBe('https://cdn.example/x.mp3')
  })

  it('rejects every other scheme, protocol-relative paths, and empty values', () => {
    expect(safeMediaSrc('javascript:alert(1)')).toBeUndefined()
    expect(safeMediaSrc(' JaVaScRiPt:alert(1)')).toBeUndefined()
    expect(safeMediaSrc('data:audio/mpeg;base64,AAAA')).toBeUndefined()
    expect(safeMediaSrc('blob:https://cdn.example/1')).toBeUndefined()
    expect(safeMediaSrc('//evil.example/x.mp3')).toBeUndefined()
    expect(safeMediaSrc('')).toBeUndefined()
    expect(safeMediaSrc('   ')).toBeUndefined()
    expect(safeMediaSrc(null)).toBeUndefined()
    expect(safeMediaSrc(undefined)).toBeUndefined()
    expect(safeMediaSrc('not-a-url')).toBeUndefined()
  })
})

describe('useMusicPlayers', () => {
  it('replaces the static fallback with the real player on mount points carrying a URL', async () => {
    const html =
      '<div class="aplayer" data-id="7" data-name="Song" data-url="https://cdn/x.mp3" data-cover="https://cdn/x.jpg" data-lrc="[00:01.00]hi">' +
      '<div data-music-player-fallback=""><span>Song</span></div></div>'
    const { container, ref } = mountContainer(html)

    await act(async () => {
      renderHookWithInklingHost(() => useMusicPlayers(ref, html, { loadCard: loadStubPlayerCard }))
      await Promise.resolve()
    })

    const player = container.querySelector('[data-stub-player]')
    expect(player?.getAttribute('data-url')).toBe('https://cdn/x.mp3')
    expect(player?.getAttribute('data-cover')).toBe('https://cdn/x.jpg')
    expect(player?.getAttribute('data-lrc')).toBe('[00:01.00]hi')
    expect(player?.textContent).toBe('Song')
    expect(container.querySelector('[data-music-player-fallback]')).toBeNull()
  })

  it('keeps the empty placeholder for mount points without a URL', async () => {
    const { container, ref } = mountContainer('<div class="aplayer" data-id="7"></div>')
    await act(async () => {
      renderHookWithInklingHost(() =>
        useMusicPlayers(ref, '<div class="aplayer" data-id="7"></div>', {
          loadCard: loadStubPlayerCard,
        }),
      )
      await Promise.resolve()
    })
    expect(container.querySelector('[data-stub-player]')).toBeNull()
    expect(container.querySelector('.aplayer')).not.toBeNull()
  })

  it('no-ops when no mount points exist', () => {
    expect(() => renderHookWithInklingHost(() => useMusicPlayers({ current: null }, ''))).not.toThrow()
  })

  it('skips a mount point whose data-url is not an http(s) / same-origin URL', async () => {
    const html =
      '<div class="aplayer" data-name="Bad" data-url="javascript:alert(1)">' +
      '<div data-music-player-fallback=""><span>Bad</span></div></div>' +
      '<div class="aplayer" data-name="ProtocolRelative" data-url="//evil.example/x.mp3"></div>'
    const { container, ref } = mountContainer(html)
    await act(async () => {
      renderHookWithInklingHost(() => useMusicPlayers(ref, html, { loadCard: loadStubPlayerCard }))
      await Promise.resolve()
    })
    expect(container.querySelector('[data-stub-player]')).toBeNull()
    expect(container.querySelector('[data-music-player-fallback]')).not.toBeNull()
  })

  it('drops an unsafe data-cover but still hydrates the player', async () => {
    const html =
      '<div class="aplayer" data-name="Song" data-url="https://cdn/x.mp3" data-cover="javascript:alert(1)"></div>'
    const { container, ref } = mountContainer(html)
    await act(async () => {
      renderHookWithInklingHost(() => useMusicPlayers(ref, html, { loadCard: loadStubPlayerCard }))
      await Promise.resolve()
    })
    const player = container.querySelector('[data-stub-player]')
    expect(player?.getAttribute('data-url')).toBe('https://cdn/x.mp3')
    expect(player?.getAttribute('data-cover')).toBe('')
  })

  it('scans the container for mount points rather than gating on a bodyHtml substring', async () => {
    const html = '<div class="aplayer" data-name="Song" data-url="https://cdn/x.mp3"></div>'
    const { container, ref } = mountContainer(html)
    await act(async () => {
      renderHookWithInklingHost(() => useMusicPlayers(ref, 'rescan-key', { loadCard: loadStubPlayerCard }))
      await Promise.resolve()
    })
    expect(container.querySelector('[data-stub-player]')?.getAttribute('data-url')).toBe('https://cdn/x.mp3')
  })

  it('unmounts the old player and upgrades the new mount points when bodyHtml changes (client-side navigation)', async () => {
    const htmlA =
      '<div class="aplayer" data-name="Old" data-url="https://cdn/old.mp3">' +
      '<div data-music-player-fallback=""><span>Old</span></div></div>'
    const htmlB =
      '<div class="aplayer" data-name="New" data-url="https://cdn/new.mp3">' +
      '<div data-music-player-fallback=""><span>New</span></div></div>'
    const { container, ref } = mountContainer(htmlA)

    let rerender: (props: { html: string }) => void
    await act(async () => {
      ;({ rerender } = renderHookWithInklingHost(
        ({ html }) => useMusicPlayers(ref, html, { loadCard: loadStubPlayerCard }),
        {
          initialProps: { html: htmlA },
        },
      ))
      await Promise.resolve()
    })
    expect(container.querySelector('[data-stub-player]')?.getAttribute('data-url')).toBe('https://cdn/old.mp3')

    container.innerHTML = htmlB
    await act(async () => {
      rerender({ html: htmlB })
      await Promise.resolve()
    })

    const player = container.querySelector('[data-stub-player]')
    expect(player?.getAttribute('data-url')).toBe('https://cdn/new.mp3')
    expect(player?.textContent).toBe('New')
    expect(container.querySelectorAll('[data-stub-player]')).toHaveLength(1)
  })

  it('does not re-hydrate when the caller passes a fresh loadCard identity across renders', async () => {
    const html = '<div class="aplayer" data-name="Song" data-url="https://cdn/x.mp3"></div>'
    const { container, ref } = mountContainer(html)

    let rerender: (props: { html: string }) => void
    await act(async () => {
      ;({ rerender } = renderHookWithInklingHost(
        ({ html }) => useMusicPlayers(ref, html, { loadCard: () => Promise.resolve(StubPlayerCard) }),
        {
          initialProps: { html },
        },
      ))
      await Promise.resolve()
    })
    const first = container.querySelector('[data-stub-player]')
    expect(first).not.toBeNull()

    await act(async () => {
      rerender({ html })
      await Promise.resolve()
    })

    expect(container.querySelector('[data-stub-player]')).toBe(first)
  })
})
