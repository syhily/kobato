// @vitest-environment happy-dom

import type { ReactElement } from 'react'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { testQueryClient } from '@tests/utils/render'
import { installSettingsUpdateStub, type SettingsUpdateStub } from '@tests/utils/stub-settings-update'
import { beforeEach, describe, expect, it } from 'vitest'

import { useSettingsCard } from '@/ui/settings/shell/use-settings-card'

function renderUi(ui: ReactElement) {
  return render(<QueryClientProvider client={testQueryClient}>{wrapWithI18n(ui)}</QueryClientProvider>)
}

type PairSource = NonNullable<typeof TEST_BLOG_SETTINGS_BUNDLE.siteIdentity>
const PAIR_BASE = structuredClone(TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!)
const pairSource = (title: string, description: string): PairSource => ({ ...PAIR_BASE, title, description })

interface PairState {
  title: string
  description: string
}

function pairProps(source: PairSource) {
  return {
    section: 'general' as const,
    source,
    toState: (s: PairSource): PairState => ({ title: s.title, description: s.description }),
    fromState: (state: PairState) => ({ title: state.title, description: state.description }),
  }
}

function PairHarness({ source, results }: { source: PairSource; results: boolean[] }) {
  const { form, flushOnBlur, flush } = useSettingsCard(pairProps(source))
  return (
    <div>
      <input aria-label="title" {...form.register('title')} onBlur={flushOnBlur} />
      <input aria-label="other" {...form.register('description')} onBlur={flushOnBlur} />
      <button
        type="button"
        onClick={() => {
          void flush().then((ok) => results.push(ok))
        }}
      >
        flush
      </button>
    </div>
  )
}

type ListSource = PairSource
const listSource = (keywords: string[], title: string): ListSource => ({ ...PAIR_BASE, keywords, title })

interface ListState {
  keywords: string[]
  title: string
}

function ListHarness({ source }: { source: ListSource }) {
  const { form, flushOnBlur } = useSettingsCard({
    section: 'general',
    source,
    toState: (s: ListSource): ListState => ({ keywords: [...s.keywords], title: s.title }),
    fromState: (state: ListState) => ({ keywords: state.keywords, title: state.title }),
  })
  return (
    <div>
      <input aria-label="title" {...form.register('title')} onBlur={flushOnBlur} />
      <button
        type="button"
        onClick={() => {
          form.setValue('keywords', ['b', 'a'])
        }}
      >
        reorder
      </button>
    </div>
  )
}

describe('useSettingsCard — sparse whole-card commit', () => {
  let stub: SettingsUpdateStub

  beforeEach(() => {
    stub = installSettingsUpdateStub()
  })

  it('posts only the fields that moved — untouched siblings stay out of the patch', async () => {
    renderUi(<PairHarness source={pairSource('Hello', 'keep-me')} results={[]} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'title' }), { target: { value: 'Changed' } })
    fireEvent.blur(screen.getByRole('textbox', { name: 'title' }))

    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({ section: 'general', payload: { title: 'Changed' } })
  })

  it('posts nothing when the form only differs before normalization', async () => {
    function TrimHarness({ source }: { source: PairSource }) {
      const { form, flushOnBlur } = useSettingsCard({
        section: 'general',
        source,
        toState: (s: PairSource): PairState => ({ title: s.title, description: s.description }),
        fromState: (state: PairState) => ({ title: state.title.trim(), description: state.description }),
      })
      return <input aria-label="title" {...form.register('title')} onBlur={flushOnBlur} />
    }

    renderUi(<TrimHarness source={pairSource('Hello', 'x')} />)
    const title = screen.getByRole('textbox', { name: 'title' })

    fireEvent.change(title, { target: { value: '  Hello  ' } })
    fireEvent.blur(title)
    await new Promise((resolve) => setImmediate(resolve))
    expect(stub.commits).toHaveLength(0)

    fireEvent.blur(title)
    await new Promise((resolve) => setImmediate(resolve))
    expect(stub.commits).toHaveLength(0)
    expect(title).toHaveValue('  Hello  ')
  })

  it('never adopts response values it did not submit (no write-back of andescription tab’s field)', async () => {
    let first = true
    stub.respond((call) => {
      if (first) {
        first = false
        return { warnings: [], section: pairSource('Persisted', 'from-andescription-tab') }
      }
      return { warnings: [], section: call.payload }
    })
    renderUi(<PairHarness source={pairSource('Hello', 'keep-me')} results={[]} />)
    const title = screen.getByRole('textbox', { name: 'title' })
    const description = screen.getByRole('textbox', { name: 'other' })

    fireEvent.change(title, { target: { value: 'Persisted' } })
    fireEvent.blur(title)
    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({ section: 'general', payload: { title: 'Persisted' } })

    expect(description).toHaveValue('keep-me')
    fireEvent.blur(description)
    await new Promise((resolve) => setImmediate(resolve))
    expect(stub.commits).toHaveLength(1)
  })

  it('carries a list reorder atomically alongside an unrelated edit', async () => {
    renderUi(<ListHarness source={listSource(['a', 'b'], 'old')} />)

    fireEvent.click(screen.getByRole('button', { name: 'reorder' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'title' }), { target: { value: 'new' } })
    fireEvent.blur(screen.getByRole('textbox', { name: 'title' }))

    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({ section: 'general', payload: { keywords: ['b', 'a'], title: 'new' } })
  })

  it('commits a reorder on its own when the next blur touches only a clean field', async () => {
    renderUi(<ListHarness source={listSource(['a', 'b'], 'old')} />)
    const title = screen.getByRole('textbox', { name: 'title' })

    fireEvent.click(screen.getByRole('button', { name: 'reorder' }))
    expect(stub.commits).toHaveLength(0)
    fireEvent.blur(title)

    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(stub.commits[0]).toEqual({ section: 'general', payload: { keywords: ['b', 'a'] } })
  })
})
