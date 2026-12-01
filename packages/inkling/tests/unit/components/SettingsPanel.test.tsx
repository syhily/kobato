import type { CardConfig } from '@kobato/inkling/context/InklingHostIntegrationContext'
import type { ListOptionItem } from '@kobato/inkling/hooks/useSearchLinks'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { SettingLabel } from '@kobato/inkling/components/ui/SettingLabel'
import {
  ButtonGroupSetting,
  ColorOptionSetting,
  ColorPickerSetting,
  InputListSetting,
  InputSetting,
  InputUrlSetting,
  MediaUploadSetting,
  SettingsPanel,
  ToggleSetting,
} from '@kobato/inkling/components/ui/SettingsPanel'
import { act, fireEvent, render, screen } from '@testing-library/react'
import React from 'react'
import { afterAll, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  contextValue: { cardConfig: {} as CardConfig },
}))

function EmptyIcon() {
  return <svg />
}

function createListOptionItem(): ListOptionItem {
  return {
    Icon: EmptyIcon,
    highlight: false,
    label: 'Example',
    type: 'url',
    value: 'https://example.com',
  }
}

const passthrough_InklingHostIntegrationContext = await import('@kobato/inkling/context/InklingHostIntegrationContext')
vi.spyOn(passthrough_InklingHostIntegrationContext, 'useInklingLinkingSettings').mockImplementation(
  unsafeCast<typeof passthrough_InklingHostIntegrationContext.useInklingLinkingSettings>(
    () => mocks.contextValue.cardConfig,
  ),
)

afterAll(() => {
  vi.restoreAllMocks()
})

describe('SettingsPanel', function () {
  it('renders children in the default (non-tab) layout', function () {
    render(
      <SettingsPanel>
        <div data-testid="child-content">Hello settings</div>
      </SettingsPanel>,
    )

    expect(screen.getByTestId('settings-panel')).toBeInTheDocument()
    expect(screen.getByTestId('child-content')).toHaveTextContent('Hello settings')
  })

  it('applies a dark mode class when requested', function () {
    render(
      <SettingsPanel darkMode>
        <div>content</div>
      </SettingsPanel>,
    )

    expect(screen.getByTestId('settings-panel').parentElement).toHaveClass('dark')
  })

  it('renders tabs from a record of children', function () {
    render(
      <SettingsPanel tabs defaultTab="general">
        {{
          general: <div data-testid="general-tab">General</div>,
          advanced: <div data-testid="advanced-tab">Advanced</div>,
        }}
      </SettingsPanel>,
    )

    expect(screen.getByTestId('tab-general')).toHaveTextContent('general')
    expect(screen.getByTestId('tab-general')).toHaveClass('capitalize')
    expect(screen.getByTestId('tab-advanced')).toHaveTextContent('advanced')
  })

  describe('setting helpers', function () {
    it('renders ToggleSetting', function () {
      render(<ToggleSetting isChecked={false} label="Enable feature" onChange={() => undefined} />)
      expect(screen.getByRole('checkbox', { name: 'Enable feature' })).toBeInTheDocument()
    })

    it('renders InputSetting', function () {
      render(<InputSetting label="Name" value="Inkling" onChange={() => undefined} />)
      expect(screen.getByDisplayValue('Inkling')).toBeInTheDocument()
    })

    it('renders ButtonGroupSetting', function () {
      render(<ButtonGroupSetting buttons={[{ name: 'left' }]} label="Alignment" onClick={() => undefined} />)
      expect(screen.getByText('Alignment')).toBeInTheDocument()
    })

    it('renders ColorOptionSetting', function () {
      render(<ColorOptionSetting buttons={[{ name: 'red', color: '#f00' }]} label="Color" onClick={() => undefined} />)
      expect(screen.getByText('Color')).toBeInTheDocument()
    })

    it('renders ColorPickerSetting', function () {
      render(<ColorPickerSetting label="Picker" value="#000000" />)
      expect(screen.getByText('Picker')).toBeInTheDocument()
    })

    it('renders InputListSetting', function () {
      render(
        <InputListSetting
          label="URL"
          listOptions={[{ value: 'https://example.com', label: 'Example' }]}
          placeholder="https://..."
          value=""
          onChange={() => undefined}
        />,
      )
      expect(screen.getByText('URL')).toBeInTheDocument()
    })

    it('renders MediaUploadSetting', function () {
      render(<MediaUploadSetting label="Cover" onFileChange={() => undefined} onRemoveMedia={() => undefined} />)
      expect(screen.getByText('Cover')).toBeInTheDocument()
      expect(screen.getByTestId('media-upload-setting')).toBeInTheDocument()
    })
  })

  describe('settings chrome', function () {
    it('renders SettingLabel with the shared label styling', function () {
      render(<SettingLabel>My label</SettingLabel>)

      const label = screen.getByText('My label')
      expect(label.tagName).toBe('DIV')
      expect(label).toHaveClass('text-sm', 'font-medium', 'tracking-normal', 'text-grey-900', 'dark:text-grey-300')
    })

    it('renders SettingDescription with the shared styling inside the row description wrapper', function () {
      render(
        <ToggleSetting description="Help text" isChecked={false} label="Enable feature" onChange={() => undefined} />,
      )

      const description = screen.getByText('Help text')
      expect(description.tagName).toBe('P')
      expect(description).toHaveClass('text-xs', 'leading-snug', 'font-normal', 'text-grey-700', 'dark:text-grey-600')
      expect(description.parentElement).toHaveClass('mt-1', 'w-11/12')
    })
  })

  describe('InputUrlSetting', function () {
    it('shows autocomplete suggestions once links resolve', async function () {
      const fetchAutocompleteLinks = vi.fn(async (): Promise<ListOptionItem[]> => [createListOptionItem()])
      mocks.contextValue.cardConfig = { fetchAutocompleteLinks }

      render(<InputUrlSetting dataTestId="url" label="URL" value="" onChange={() => undefined} />)

      fireEvent.focus(screen.getByRole('textbox'))

      expect(await screen.findByTestId('url-listOption-Example')).toBeInTheDocument()
    })

    it('ignores autocomplete results that resolve after unmount', async function () {
      let resolveLinks: ((links: ListOptionItem[]) => void) | undefined
      const fetchAutocompleteLinks = vi.fn(
        () =>
          new Promise<ListOptionItem[]>((resolve) => {
            resolveLinks = resolve
          }),
      )
      mocks.contextValue.cardConfig = { fetchAutocompleteLinks }

      const { unmount } = render(<InputUrlSetting dataTestId="url" label="URL" value="" onChange={() => undefined} />)

      expect(fetchAutocompleteLinks).toHaveBeenCalled()

      unmount()
      if (!resolveLinks) {
        throw new Error('Expected autocomplete request to create a resolver')
      }
      resolveLinks([createListOptionItem()])
      await act(async () => undefined)
    })
  })
})
