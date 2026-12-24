import { useAssetsSettingsOptional } from '@kobato/sdk/document/blog-settings-context'
import { DocumentFactsProvider, useDocumentFacts } from '@kobato/sdk/document/document-facts-context'
import { DocumentProviders } from '@kobato/sdk/document/DocumentProviders'
import { I18nProvider } from '@kobato/sdk/document/I18nProvider'
import { subscribeLocaleChange } from '@kobato/sdk/document/locale-sync'
import { useLocaleSyncPublish } from '@kobato/sdk/document/LocaleSyncProvider'
import { useTheme } from '@kobato/sdk/document/ThemeProvider'
import { documentFactsFor } from '@kobato/sdk/tests/utils/document-facts'
import { stubMatchMedia } from '@kobato/sdk/tests/utils/stub-match-media'
import { FakeBroadcastChannel } from '@kobato/test/fake-broadcast-channel'
import { fireEvent, render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

function StackProbe() {
  const facts = useDocumentFacts()
  const { resolvedTheme } = useTheme()
  const assets = useAssetsSettingsOptional()
  return (
    <output>
      {facts.locale}|{resolvedTheme}|{assets?.asset.host ?? 'no-assets'}|{facts.revision ?? 'no-revision'}
    </output>
  )
}

function renderProviders(facts = documentFactsFor()) {
  return renderToStaticMarkup(
    <I18nProvider locale="zh-CN" messages={documentFactsFor().messages}>
      <DocumentFactsProvider value={facts}>
        <DocumentProviders>
          <StackProbe />
        </DocumentProviders>
      </DocumentFactsProvider>
    </I18nProvider>,
  )
}

function PublishProbe() {
  const publish = useLocaleSyncPublish()
  return (
    <button type="button" onClick={() => publish('en-US')}>
      publish
    </button>
  )
}

beforeEach(() => {
  FakeBroadcastChannel.instances.length = 0
  vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel)
  stubMatchMedia()
})

afterEach(() => {
  vi.unstubAllGlobals()
  FakeBroadcastChannel.instances.length = 0
})

describe('document/DocumentProviders', () => {
  it('mounts the theme provider with the document theme as its initial resolved theme', () => {
    expect(renderProviders(documentFactsFor({ theme: 'dark' }))).toContain('|dark|')
    expect(renderProviders(documentFactsFor({ theme: null }))).toContain('|light|')
  })

  it('seeds the settings contexts from the document settings and leaves them absent without a bundle', () => {
    expect(renderProviders()).toContain('|assets.example.com|')
    expect(renderProviders(documentFactsFor({ settings: undefined }))).toContain('|no-assets|')
  })

  it('reads the document facts from the shell context, never from props', () => {
    const html = renderProviders(documentFactsFor({ locale: 'zh-TW', revision: 'boot-9' }))

    expect(html).toContain('<output>zh-TW|light|')
    expect(html).toContain('|boot-9</output>')
  })

  it('mounts locale sync under the catalog provider the shell owns: without an I18nProvider above, the wiring error surfaces', () => {
    expect(() =>
      renderToStaticMarkup(
        <DocumentFactsProvider value={documentFactsFor()}>
          <DocumentProviders>
            <StackProbe />
          </DocumentProviders>
        </DocumentFactsProvider>,
      ),
    ).toThrow(/I18nProvider/)
  })

  it('mounts locale sync on the document locale and revision (a publish carries the revision)', () => {
    const received: unknown[] = []
    const unsubscribe = subscribeLocaleChange('listener', (announcement) => received.push(announcement))
    const { getByRole } = render(
      <I18nProvider locale="zh-CN" messages={documentFactsFor().messages}>
        <DocumentFactsProvider value={documentFactsFor({ revision: 'boot-9' })}>
          <DocumentProviders>
            <PublishProbe />
          </DocumentProviders>
        </DocumentFactsProvider>
      </I18nProvider>,
    )

    fireEvent.click(getByRole('button', { name: 'publish' }))
    unsubscribe()

    expect(received).toEqual([{ locale: 'en-US', revision: 'boot-9' }])
  })

  it('keeps the provider stack in the shared order: theme → settings → motion config → locale sync', () => {
    const source = readFileSync(resolve(process.cwd(), 'packages/sdk/src/document/DocumentProviders.tsx'), 'utf8')
    const order = ['<ThemeProvider', '<BlogSettingsProvider', '<MotionConfig', '<LocaleSyncProvider'].map((tag) =>
      source.indexOf(tag),
    )
    expect(order.every((index) => index > -1)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(source).toContain('reducedMotion="user" transition={defaultTransition}')
    expect(source).not.toContain('useRouteLoaderData')
  })
})
