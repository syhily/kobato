import { useMusicPlayers } from '@kobato/inkling/cards/use-music-players'
import { renderHookWithInklingHost } from '@kobato/inkling/tests/utils/host'
import { stubMatchMedia } from '@kobato/inkling/tests/utils/stub-match-media'
import { act } from '@testing-library/react'
import { createRef, type RefObject } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

beforeAll(stubMatchMedia)

afterEach(() => {
  document.body.replaceChildren()
})

describe('useMusicPlayers i18n', () => {
  it('hydrates the real player with the host locale context', async () => {
    const html = '<div class="aplayer" data-name="Song" data-url="https://cdn/x.mp3"><div>Fallback</div></div>'
    const container = document.createElement('div')
    container.innerHTML = html
    document.body.appendChild(container)
    const ref: RefObject<HTMLDivElement | null> = createRef<HTMLDivElement>()
    ;(ref as { current: HTMLDivElement | null }).current = container

    renderHookWithInklingHost(() => useMusicPlayers(ref, html), { locale: 'en-US' })
    await act(async () => {
      await vi.waitFor(() => expect(container.textContent).not.toContain('Fallback'))
    })

    expect(container.textContent).toContain('Song')
    expect(container.querySelector('button[aria-label="Play"]')).not.toBeNull()
  })
})
