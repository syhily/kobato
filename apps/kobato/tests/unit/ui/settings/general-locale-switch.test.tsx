import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SiteIdentitySettings } from '@kobato/api/floor/settings/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
// @vitest-environment happy-dom
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { testQueryClient } from '@tests/utils/render'
import {
  installSettingsUpdateStub,
  settingsUpdateFailure,
  type SettingsCommitCall,
  type SettingsUpdateStub,
} from '@tests/utils/stub-settings-update'
import { clearTestToasts, toastSnapshots } from '@tests/utils/toast-probe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { GeneralForm } from '@/ui/settings/general/GeneralForm'
import { SettingsFlushProvider } from '@/ui/settings/shell/SettingsFlushProvider'
import { SettingsPanel } from '@/ui/settings/shell/SettingsPanel'

const SITE_IDENTITY = TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!
const reload = vi.fn()

function renderForm(siteIdentity: SiteIdentitySettings = SITE_IDENTITY) {
  return render(
    <QueryClientProvider client={testQueryClient}>
      {wrapWithI18n(
        <SettingsFlushProvider>
          <SettingsPanel>
            <GeneralForm siteIdentity={siteIdentity} timeZones={['Asia/Shanghai', 'UTC']} />
          </SettingsPanel>
        </SettingsFlushProvider>,
      )}
    </QueryClientProvider>,
  )
}

function setInput(id: string, value: string): void {
  const input = testFixture<HTMLInputElement | null>(document.getElementById(id))
  expect(input).not.toBeNull()
  fireEvent.change(input!, { target: { value } })
}

async function pickLocale(label: string): Promise<void> {
  fireEvent.click(document.getElementById('general-locale')!)
  const option = await screen.findByRole('option', { name: label })
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function echoCommit(call: SettingsCommitCall) {
  return Promise.resolve({
    warnings: [],
    section: {
      ...SITE_IDENTITY,
      ...call.payload,
    },
  })
}

let stub: SettingsUpdateStub

function committedPayloads(): Array<{ section: SettingsSection; payload: Record<string, unknown> }> {
  return stub.commits.map((call) => ({ section: call.section, payload: call.payload }))
}

function localeCommits(): Array<Record<string, unknown>> {
  return committedPayloads()
    .map((entry) => entry.payload)
    .filter((payload) => 'locale' in payload)
}

beforeEach(() => {
  stub = installSettingsUpdateStub({ answer: echoCommit })
  clearTestToasts()
  reload.mockReset()
  Object.defineProperty(window.location, 'reload', { configurable: true, writable: true, value: reload })
})

describe('General locale switch — flush all, then commit locale, then reload', () => {
  it('saves every dirty card BEFORE the locale, then reloads exactly once', async () => {
    renderForm()
    setInput('general-title', 'New Title')
    setInput('general-author-name', 'New Author')

    await pickLocale('English (United States)')

    await waitFor(() => expect(localeCommits()).toHaveLength(1))
    const payloads = committedPayloads()
    expect(payloads[payloads.length - 1].payload).toEqual({ locale: 'en-US' })
    const dirtyPayloads = payloads.slice(0, -1).map((entry) => entry.payload)
    expect(dirtyPayloads.some((payload) => payload.title === 'New Title')).toBe(true)
    expect(
      dirtyPayloads.some(
        (payload) => testFixture<{ name?: string } | undefined>(payload.author)?.name === 'New Author',
      ),
    ).toBe(true)
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
  })

  it('does NOT switch, save the locale, or reload when a dirty card fails to save', async () => {
    stub.respond((call) => {
      if ('title' in call.payload) {
        settingsUpdateFailure()
      }
      return echoCommit(call)
    })

    renderForm()
    setInput('general-title', 'Unsaved Title')
    await pickLocale('English (United States)')

    await waitFor(() => expect(toastSnapshots('error')).toHaveLength(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(localeCommits()).toHaveLength(0)
    expect(reload).not.toHaveBeenCalled()
    expect(testFixture<HTMLInputElement>(document.getElementById('general-title')).value).toBe('Unsaved Title')
    expect(document.body.textContent).toContain('简体中文（中国大陆）')
  })

  it('keeps invalid unsaved input (no rollback) and vetoes the switch', async () => {
    renderForm()
    setInput('general-title', '')
    setInput('general-author-name', 'Still here')

    await pickLocale('English (United States)')

    await waitFor(() => expect(toastSnapshots('error')).toHaveLength(1))
    expect(localeCommits()).toHaveLength(0)
    expect(reload).not.toHaveBeenCalled()
    expect(testFixture<HTMLInputElement>(document.getElementById('general-title')).value).toBe('')
  })

  it('does not reload when the locale commit itself fails, and the retry persists the NEW locale', async () => {
    const localePayloads: unknown[] = []
    let failFirstLocale = true
    stub.respond((call) => {
      if ('locale' in call.payload) {
        localePayloads.push(call.payload.locale)
        if (failFirstLocale) {
          failFirstLocale = false
          settingsUpdateFailure()
        }
      }
      return echoCommit(call)
    })

    renderForm()
    setInput('general-title', 'New Title')
    await pickLocale('English (United States)')

    await waitFor(() => expect(localePayloads).toEqual(['en-US']))
    expect(reload).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(document.getElementById('general-locale')!.textContent).toContain('简体中文（中国大陆）'),
    )

    await pickLocale('正體中文（台灣）')
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
    expect(localePayloads).toEqual(['en-US', 'zh-TW'])
  })

  it('keeps invalid text across the blur that precedes a locale pick, vetoing the switch', async () => {
    renderForm()
    const title = testFixture<HTMLInputElement>(document.getElementById('general-title'))

    fireEvent.change(title, { target: { value: '' } })
    fireEvent.blur(title)
    await waitFor(() => expect(toastSnapshots('error')).toHaveLength(1))
    expect(title.value).toBe('')
    expect(document.body.textContent).toContain('请填写站点标题')

    await pickLocale('English (United States)')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(localeCommits()).toHaveLength(0)
    expect(reload).not.toHaveBeenCalled()
    expect(title.value).toBe('')
    expect(document.body.textContent).toContain('请填写站点标题')
  })

  it('reloads only after every dirty card and the locale commit have settled', async () => {
    const titleGate = deferred<null>()
    stub.respond((call) => {
      if ('title' in call.payload) {
        return titleGate.promise.then(() => echoCommit(call))
      }
      return echoCommit(call)
    })

    renderForm()
    setInput('general-title', 'Delayed Title')
    await pickLocale('English (United States)')

    await waitFor(() => expect(document.getElementById('general-locale')).toHaveAttribute('aria-busy', 'true'))
    expect(localeCommits()).toHaveLength(0)
    expect(reload).not.toHaveBeenCalled()

    const workspace = document.querySelector('[inert]')
    expect(workspace).not.toBeNull()
    expect(workspace).toHaveAttribute('aria-busy', 'true')
    expect(workspace!.contains(document.getElementById('general-title'))).toBe(true)

    const trigger = document.getElementById('general-locale')!
    expect(trigger.matches(':disabled, [aria-disabled="true"]')).toBe(true)
    fireEvent.click(trigger)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.queryByRole('option', { name: '正體中文（台灣）' })).toBeNull()

    titleGate.resolve(null)
    await waitFor(() => expect(localeCommits()).toEqual([{ locale: 'en-US' }]))
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
    await waitFor(() => expect(document.querySelector('[inert]')).toBeNull())

    const payloads = committedPayloads().map((entry) => entry.payload)
    expect(payloads).toHaveLength(2)
    expect(payloads[0]).toMatchObject({ title: 'Delayed Title' })
    expect(payloads[1]).toEqual({ locale: 'en-US' })
    expect(testFixture<HTMLInputElement>(document.getElementById('general-title')).value).toBe('Delayed Title')
  })

  it('restores the workspace after a failed locale commit so other cards stay editable', async () => {
    stub.respond((call) => ('locale' in call.payload ? settingsUpdateFailure() : echoCommit(call)))

    renderForm()
    const title = testFixture<HTMLInputElement>(document.getElementById('general-title'))
    fireEvent.change(title, { target: { value: 'Before the failure' } })

    await pickLocale('English (United States)')
    await waitFor(() => expect(document.querySelector('[inert]')).toBeNull())
    expect(reload).not.toHaveBeenCalled()
    expect(title.value).toBe('Before the failure')

    fireEvent.change(title, { target: { value: 'After the failure' } })
    fireEvent.blur(title)
    await waitFor(() =>
      expect(committedPayloads().some((entry) => entry.payload.title === 'After the failure')).toBe(true),
    )
  })

  it('restores focus to the trigger after a vetoed switch whose portal option unmounted', async () => {
    const localeGate = deferred<null>()
    stub.respond((call) =>
      'locale' in call.payload ? localeGate.promise.then(() => settingsUpdateFailure()) : echoCommit(call),
    )

    renderForm()
    const trigger = testFixture<HTMLButtonElement>(document.getElementById('general-locale'))
    fireEvent.click(trigger)
    const option = await screen.findByRole('option', { name: 'English (United States)' })
    option.focus()
    fireEvent.pointerDown(option)
    fireEvent.click(option)

    await waitFor(() => expect(document.querySelector('[inert]')).not.toBeNull())
    expect(option.isConnected).toBe(false)
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
    expect(document.activeElement === null || document.activeElement === document.body).toBe(true)

    await act(async () => {
      localeGate.resolve(null)
    })
    await waitFor(() => expect(document.activeElement).toBe(trigger))
    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload for a same-value locale reselect or another general save', async () => {
    renderForm()

    await pickLocale('简体中文（中国大陆）')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(stub.commits).toHaveLength(0)
    expect(reload).not.toHaveBeenCalled()

    const title = testFixture<HTMLInputElement>(document.getElementById('general-title'))
    fireEvent.change(title, { target: { value: 'Only the title' } })
    fireEvent.blur(title)
    await waitFor(() => expect(stub.commits).toHaveLength(1))
    expect(reload).not.toHaveBeenCalled()
  })
})
