import type { DragHandlerLike } from '@kobato/inkling/components/ui/cards/card-ui-types'

import { ButtonGroup, type ButtonGroupButton } from '@kobato/inkling/components/ui/ButtonGroup'
import { ColorOptionButtons } from '@kobato/inkling/components/ui/ColorOptionButtons'
import { ColorIndicator, type ColorSwatchData } from '@kobato/inkling/components/ui/ColorPicker'
import { Input } from '@kobato/inkling/components/ui/Input'
import { InputList, InputListItem } from '@kobato/inkling/components/ui/InputList'
import { MediaUploader, type MediaUploaderProps } from '@kobato/inkling/components/ui/MediaUploader'
import { SettingDescription, SettingLabel } from '@kobato/inkling/components/ui/SettingLabel'
import { TabView } from '@kobato/inkling/components/ui/TabView'
import { Toggle } from '@kobato/inkling/components/ui/Toggle'
import CardContext from '@kobato/inkling/context/CardContext'
import { useInklingLinkingSettings } from '@kobato/inkling/context/InklingHostIntegrationContext'
import useFloatingPanel from '@kobato/inkling/hooks/useFloatingPanel'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { cx } from '@kobato/inkling/utils/cx'
import {
  type ReactNode,
  type ChangeEvent,
  type FocusEvent,
  type MouseEvent,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react'
export type SettingsPanelProps = {
  darkMode?: boolean
  cardWidth?: 'regular' | 'wide' | 'full' | 'split'
  className?: string
} & (
  | { tabs?: false; defaultTab?: never; children: ReactNode }
  | { tabs: true; defaultTab?: string; children: Record<string, ReactNode> }
)

export function SettingsPanel({ children, darkMode, cardWidth, tabs, defaultTab, className = '' }: SettingsPanelProps) {
  const { nodeKey } = useContext(CardContext)
  const { ref } = useFloatingPanel({ cardWidth: cardWidth ?? 'regular', cardKey: nodeKey })

  const tabContent = useMemo<Record<string, ReactNode>>(() => {
    if (!tabs) {
      return { default: children }
    }
    return children
  }, [tabs, children])

  const tabItems = useMemo(() => {
    if (!tabs) {
      return []
    }
    return Object.keys(tabContent).map((key) => ({ id: key, label: key }))
  }, [tabs, tabContent])

  return (
    <div className={`mt-0! touch-none ${darkMode ? 'dark' : ''} ${className ?? ''}`}>
      <div
        ref={ref}
        className={cx(
          'not-inkling-prose fixed top-0 left-0 z-9999999 m-0 flex w-80 flex-col rounded-lg bg-white bg-clip-padding font-sans shadow-lg will-change-transform dark:bg-grey-950 dark:shadow-xl',
          !tabs && 'gap-3 p-6',
        )}
        data-testid="settings-panel"
        data-inkling-settings-panel
      >
        {tabs ? <TabView defaultTab={defaultTab} tabContent={tabContent} tabs={tabItems} /> : children}
      </div>
    </div>
  )
}

function SettingRow({
  label,
  description,
  stacked = false,
  className,
  dataTestId,
  children,
}: {
  label?: string
  description?: string
  stacked?: boolean
  className?: string
  dataTestId?: string
  children: ReactNode
}) {
  return (
    <div
      className={cx('flex w-full', stacked ? 'flex-col' : 'items-center justify-between', className)}
      data-testid={dataTestId}
    >
      <div>
        <SettingLabel>{label}</SettingLabel>
        {description && (
          <div className="mt-1 w-11/12">
            <SettingDescription>{description}</SettingDescription>
          </div>
        )}
      </div>
      <div className={cx('shrink-0', stacked ? '-mx-1 pt-1.5' : 'pl-2')}>{children}</div>
    </div>
  )
}

interface ToggleSettingProps {
  label?: string
  description?: string
  isChecked: boolean
  onChange: (checked: boolean) => void
  dataTestId?: string
}

export function ToggleSetting({ label, description, isChecked, onChange, dataTestId }: ToggleSettingProps) {
  const inputId = useId()
  return (
    <label className="cursor-pointer" htmlFor={inputId}>
      <SettingRow description={description} label={label}>
        <Toggle dataTestId={dataTestId} id={inputId} isChecked={isChecked} label={label} onChange={onChange} />
      </SettingRow>
    </label>
  )
}

interface InputSettingProps {
  label?: string
  hideLabel?: boolean
  description?: string
  onChange: (e: ChangeEvent<HTMLInputElement>) => void
  value: string
  placeholder?: string
  dataTestId?: string
  onBlur?: (e: FocusEvent<HTMLInputElement>) => void
}

export function InputSetting({
  label,
  hideLabel,
  description,
  onChange,
  value,
  placeholder,
  dataTestId,
  onBlur,
}: InputSettingProps) {
  return (
    <div className="flex w-full flex-col justify-between">
      {hideLabel ? (
        <div className="sr-only">{label}</div>
      ) : (
        <div className="mb-1.5">
          <SettingLabel>{label}</SettingLabel>
        </div>
      )}
      <Input dataTestId={dataTestId} placeholder={placeholder} value={value} onBlur={onBlur} onChange={onChange} />
      {description && <SettingDescription>{description}</SettingDescription>}
    </div>
  )
}

export interface ListOption {
  value: string
  label: string
}

interface InputUrlSettingProps {
  dataTestId?: string
  label?: string
  value: string
  onChange: (value: string) => void
}

export function InputUrlSetting({ dataTestId, label, value, onChange }: InputUrlSettingProps) {
  const { fetchAutocompleteLinks } = useInklingLinkingSettings()
  const labels = useInklingLabels()
  const [listOptions, setListOptions] = useState<ListOption[]>([])

  useEffect(() => {
    if (fetchAutocompleteLinks) {
      let cancelled = false
      fetchAutocompleteLinks()
        .then((links) => {
          if (cancelled) {
            return
          }
          setListOptions(
            links?.map((link) => {
              return { value: link.value ?? '', label: link.label }
            }) ?? [],
          )
        })
        .catch(() => {
          if (cancelled) {
            return
          }
          setListOptions([])
        })
      return () => {
        cancelled = true
      }
    }
  }, [fetchAutocompleteLinks])

  const filteredSuggestedUrls = listOptions.filter((u) => {
    return u.label.toLowerCase().includes(value.toLowerCase())
  })

  return (
    <InputListSetting
      dataTestId={dataTestId}
      label={label}
      listOptions={filteredSuggestedUrls}
      placeholder={labels['settings.url.placeholder']}
      value={value}
      onChange={onChange}
    />
  )
}

interface InputListSettingProps {
  dataTestId?: string
  description?: string
  label?: string
  listOptions: ListOption[]
  onChange: (value: string) => void
  placeholder?: string
  value: string
}

export function InputListSetting({
  dataTestId,
  description,
  label,
  listOptions,
  onChange,
  placeholder,
  value,
}: InputListSettingProps) {
  function onClick(item: ListOption) {
    onChange(item.value)
  }

  const getItem = (item: ListOption, selected: boolean, onMouseOver: () => void, scrollIntoView: boolean) => {
    return (
      <InputListItem
        key={item.value}
        variant="settings"
        selected={selected}
        dataTestId={dataTestId ?? ''}
        item={item}
        scrollIntoView={scrollIntoView}
        onClick={onClick}
        onMouseOver={onMouseOver}
      >
        <span
          className="block text-sm leading-tight font-normal text-black dark:text-white"
          data-testid={`${dataTestId}-listOption-${item.label}`}
        >
          {item.label}
        </span>
        <span
          className="block truncate text-xs leading-tight text-grey-700 dark:text-grey-600"
          data-testid={`${dataTestId}-listOption-${item.value}`}
        >
          {item.value}
        </span>
      </InputListItem>
    )
  }

  return (
    <div className="flex w-full flex-col justify-between">
      <SettingLabel>{label}</SettingLabel>
      <InputList
        dataTestId={dataTestId ?? ''}
        getItem={getItem}
        listOptions={listOptions}
        placeholder={placeholder ?? ''}
        value={value}
        onChange={onChange}
      />
      {description && <SettingDescription>{description}</SettingDescription>}
    </div>
  )
}

interface ButtonGroupSettingProps {
  label?: string
  onClick: (name: string) => void
  selectedName?: string
  buttons: ButtonGroupButton[]
  hasTooltip?: boolean
}

export function ButtonGroupSetting({ label, onClick, selectedName, buttons, hasTooltip }: ButtonGroupSettingProps) {
  return (
    <SettingRow className="text-ui-sm" label={label}>
      <ButtonGroup buttons={buttons} hasTooltip={hasTooltip} selectedName={selectedName} onClick={onClick} />
    </SettingRow>
  )
}

interface ColorOptionSettingProps {
  label?: string
  onClick: (name: string) => void
  selectedName?: string
  buttons: Array<{ name: string; label?: string; color?: string }>
  layout?: 'inline' | 'stacked'
  dataTestId?: string
}

export function ColorOptionSetting({
  label,
  onClick,
  selectedName,
  buttons,
  layout,
  dataTestId,
}: ColorOptionSettingProps) {
  return (
    <SettingRow className="text-ui-sm" dataTestId={dataTestId} label={label} stacked={layout === 'stacked'}>
      <ColorOptionButtons buttons={buttons} selectedName={selectedName} onClick={onClick} />
    </SettingRow>
  )
}

interface ColorPickerSettingProps {
  label?: string
  isExpanded?: boolean
  onSwatchChange?: (value: string) => void
  onPickerChange?: (value: string) => void
  onTogglePicker?: (isExpanded?: boolean) => void
  value: string
  swatches?: ColorSwatchData[]
  eyedropper?: boolean
  hasTransparentOption?: boolean
  dataTestId?: string
  children?: ReactNode
  showChildren?: boolean
}

export function ColorPickerSetting({
  label,
  isExpanded,
  onSwatchChange,
  onPickerChange,
  onTogglePicker,
  value,
  swatches,
  eyedropper,
  hasTransparentOption,
  dataTestId,
  children,
  showChildren,
}: ColorPickerSettingProps) {
  const markClickedInside = (event: MouseEvent) => {
    event.stopPropagation()
  }

  return (
    <div className="flex-col" data-testid={dataTestId} onClick={markClickedInside}>
      <SettingRow className="text-ui-sm" label={label}>
        <ColorIndicator
          eyedropper={eyedropper}
          hasTransparentOption={hasTransparentOption}
          isExpanded={isExpanded}
          showChildren={showChildren}
          swatches={swatches ?? []}
          value={value}
          onChange={onPickerChange ?? (() => undefined)}
          onSwatchChange={onSwatchChange ?? (() => undefined)}
          onTogglePicker={onTogglePicker ?? (() => undefined)}
        >
          {children}
        </ColorIndicator>
      </SettingRow>
    </div>
  )
}

interface MediaUploadSettingProps extends Omit<MediaUploaderProps, 'className' | 'dragHandler'> {
  className?: string
  label?: string
  hideLabel?: boolean
  stacked?: boolean
  isDraggedOver?: boolean
  placeholderRef?: DragHandlerLike['setRef']
}

export function MediaUploadSetting({
  className,
  label,
  hideLabel,
  stacked,
  isDraggedOver,
  placeholderRef,
  errors = [],
  src,
  type,
  ...uploaderProps
}: MediaUploadSettingProps) {
  return (
    <div className={cx(className, !stacked && 'flex justify-between gap-3')} data-testid="media-upload-setting">
      {hideLabel ? (
        <div className="sr-only">{label}</div>
      ) : (
        <div className="mb-2 shrink-0">
          <SettingLabel>{label}</SettingLabel>
        </div>
      )}
      <MediaUploader
        frame={stacked ? 'panel' : src ? 'strip' : type !== 'button' ? 'thumb' : undefined}
        dragHandler={placeholderRef ? { isDraggedOver: !!isDraggedOver, setRef: placeholderRef } : undefined}
        errors={errors}
        src={src}
        type={type}
        {...uploaderProps}
      />
    </div>
  )
}
