import '@kobato/inkling/register-card-decorate-adapter'
import type { InklingComposerProps } from '@kobato/inkling/components/InklingComposerBase'
import type { InklingHostWrapOptions } from '@kobato/inkling/tests/utils/host'
import type { ComponentProps } from 'react'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import InklingHostComposer from '@kobato/inkling/components/InklingHostComposer'
import { wrapWithInklingHost } from '@kobato/inkling/tests/utils/host'
import { emptyLexicalBody } from '@kobato/inkling/tests/utils/lexical'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const composerProps: { current: InklingComposerProps | null } = { current: null }

vi.mock('@kobato/inkling/components/InklingComposerBase', () => ({
  default: vi.fn((props: InklingComposerProps) => {
    composerProps.current = props
    return props.children
  }),
}))

type ComposerProps = ComponentProps<typeof InklingHostComposer>

function renderComposer(props: Partial<ComposerProps> = {}, options: InklingHostWrapOptions = {}) {
  render(
    wrapWithInklingHost(
      <InklingHostComposer nodes={[]} initialEditorState={emptyLexicalBody()} {...props}>
        <div data-testid="surface-child" />
      </InklingHostComposer>,
      options,
    ),
  )
}

beforeEach(() => {
  composerProps.current = null
})

describe('InklingHostComposer — host constants', () => {
  it('binds the host locale and the resolved theme, and leaves absent labels to the composer defaults', () => {
    renderComposer()
    expect(composerProps.current?.wordCountLanguage).toBe('zh-CN')
    expect(composerProps.current?.emojiLocale).toBe('zh')
    expect(composerProps.current?.darkMode).toBe(false)
    expect(composerProps.current?.labels).toBeUndefined()
  })

  it('switches the word-count language and the emoji locale with the host locale', () => {
    renderComposer({}, { locale: 'en-US' })
    expect(composerProps.current?.wordCountLanguage).toBe('en-US')
    expect(composerProps.current?.emojiLocale).toBe('en')

    renderComposer({}, { locale: 'zh-HK' })
    expect(composerProps.current?.wordCountLanguage).toBe('zh-HK')
    expect(composerProps.current?.emojiLocale).toBe('zh-hant')
  })

  it('flips darkMode with the host resolved theme', () => {
    renderComposer({}, { resolvedTheme: 'dark' })
    expect(composerProps.current?.darkMode).toBe(true)
  })

  it('passes the explicit host labels through untouched', () => {
    const labels = { 'placeholder.editor': 'HOST labels' }
    renderComposer({ labels })
    expect(composerProps.current?.labels).toBe(labels)
  })

  it('forwards the node set, seed, ui-prefs flags, host integration, and the surface child untouched', () => {
    const nodes = [] as NonNullable<ComposerProps['nodes']>
    const seed = emptyLexicalBody()
    const fileUploader = unsafeCast<NonNullable<InklingComposerProps['fileUploader']>>(vi.fn())
    const cardConfig = unsafeCast<NonNullable<InklingComposerProps['cardConfig']>>({ image: { captionEnabled: true } })
    renderComposer({
      nodes,
      initialEditorState: seed,
      fileUploader,
      cardConfig,
      isEmojiEnabled: false,
      codeEditor: 'plain',
      dragScrollContainerSelector: '[data-kobato-editor-scroll]',
    })
    expect(composerProps.current?.nodes).toBe(nodes)
    expect(composerProps.current?.initialEditorState).toBe(seed)
    expect(composerProps.current?.fileUploader).toBe(fileUploader)
    expect(composerProps.current?.cardConfig).toBe(cardConfig)
    expect(composerProps.current?.isEmojiEnabled).toBe(false)
    expect(composerProps.current?.codeEditor).toBe('plain')
    expect(composerProps.current?.dragScrollContainerSelector).toBe('[data-kobato-editor-scroll]')
    expect(screen.getByTestId('surface-child')).toBeInTheDocument()
  })
})
