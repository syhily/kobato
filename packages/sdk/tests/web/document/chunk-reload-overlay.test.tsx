import { act, render } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, describe, expect, it, vi } from 'vitest'

import { triggerChunkReload } from '../../../src/document/chunk-reload'
import { ChunkReloadOverlay } from '../../../src/document/ChunkReloadOverlay'
import { I18nProvider } from '../../../src/document/I18nProvider'

afterAll(() => {
  vi.resetModules()
})

const LOADING_LATEST = 'Loading the latest version'

function overlay() {
  return (
    <I18nProvider locale="zh-CN" messages={{ 'public.chrome.loadingLatest': LOADING_LATEST }}>
      <ChunkReloadOverlay />
    </I18nProvider>
  )
}

describe('document/ChunkReloadOverlay', () => {
  it('renders nothing on the server, before any chunk reload is pending', () => {
    expect(renderToStaticMarkup(overlay())).toBe('')
  })

  it('renders the full-screen splash with the brand logo once a chunk reload starts', () => {
    const view = render(overlay())
    expect(view.container.querySelector('output')).toBeNull()

    const originalAnimationFrame = window.requestAnimationFrame
    window.requestAnimationFrame = vi.fn(() => 0)
    try {
      act(() => {
        triggerChunkReload()
      })
    } finally {
      window.requestAnimationFrame = originalAnimationFrame
    }

    const splash = view.container.querySelector('output')
    expect(splash).not.toBeNull()
    expect(splash!.getAttribute('aria-live')).toBe('polite')
    expect(splash!.getAttribute('aria-label')).toBe(LOADING_LATEST)
    expect(splash!.className).toBe('fixed inset-0 flex items-center justify-center bg-surface-body z-(--z-nav-splash)')
    expect(splash!.innerHTML).toContain('aspect-1237/300')
    expect(splash!.innerHTML).toContain('w-logo-max')
    expect(view.container.querySelectorAll('img')).toHaveLength(2)
  })
})
