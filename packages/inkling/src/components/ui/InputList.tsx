import { Delayed } from '@kobato/inkling/components/ui/Delayed'
import { DropdownContainer } from '@kobato/inkling/components/ui/DropdownContainer'
import { Input } from '@kobato/inkling/components/ui/Input'
import { KeyboardSelectionWithGroups } from '@kobato/inkling/components/ui/KeyboardSelectionWithGroups'
import { Spinner } from '@kobato/inkling/components/ui/Spinner'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { cx } from '@kobato/inkling/utils/cx'
import {
  type ReactNode,
  type MouseEvent,
  type ReactElement,
  type ChangeEvent,
  useEffect,
  useRef,
  useState,
} from 'react'
export interface InputListItemData {
  value: string | null
  label: string
  type?: string
}

export interface InputListGroupData<T extends InputListItemData = InputListItemData> {
  label: string
  items: T[]
}

export const LIST_ITEM_CLASSES = {
  search:
    'my-0.5 flex cursor-pointer items-center justify-between gap-3 rounded-md px-4 py-2 text-left text-black dark:text-white',
  settings: 'm-0 cursor-pointer px-3 py-chrome-icon text-left hover:bg-grey-100 dark:hover:bg-grey-925',
} as const

const LIST_ITEM_SELECTED_CLASSES = {
  search: 'bg-grey-100 dark:bg-grey-900',
  settings: 'bg-grey-100 dark:bg-grey-925',
} as const

export type InputListItemVariant = keyof typeof LIST_ITEM_CLASSES

function isGroupList<T extends InputListItemData>(
  listOptions: T[] | InputListGroupData<T>[] | undefined,
): listOptions is InputListGroupData<T>[] {
  return !!listOptions && listOptions.length > 0 && 'items' in listOptions[0]
}

export function InputListLoadingItem({ dataTestId }: { dataTestId: string }) {
  const labels = useInklingLabels()

  return (
    <Delayed>
      <li className={`mb-0 px-4 py-2 text-left`} data-testid={`${dataTestId}-loading`}>
        <span className="block text-sm leading-tight font-medium text-grey-900 dark:text-white">
          {labels['search.loading']}
        </span>
      </li>
    </Delayed>
  )
}

export function InputListItem<T extends InputListItemData = InputListItemData>({
  dataTestId,
  item,
  selected,
  onClick,
  onMouseOver,
  scrollIntoView,
  variant,
  children,
}: {
  dataTestId: string
  item: T
  selected: boolean
  onClick: (item: T) => void
  onMouseOver: () => void
  scrollIntoView: boolean
  variant: InputListItemVariant
  children: ReactNode
}) {
  const itemRef = useRef<HTMLLIElement>(null)

  useEffect(() => {
    if (selected && scrollIntoView) {
      itemRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
    }
  }, [selected, scrollIntoView])

  const handleMouseDown = (event: MouseEvent) => {
    event.preventDefault()
    onClick(item)
  }

  const pointerClassName = !item.value ? 'pointer-events-none' : ''

  return (
    <li ref={itemRef} className={pointerClassName} data-testid={`${dataTestId}-listOption`}>
      <button
        aria-selected={selected}
        className={cx(selected && LIST_ITEM_SELECTED_CLASSES[variant], LIST_ITEM_CLASSES[variant])}
        role="option"
        type="button"
        onMouseDownCapture={handleMouseDown}
        onMouseOver={onMouseOver}
        onFocus={onMouseOver}
      >
        {children}
      </button>
    </li>
  )
}

export function InputListGroup({
  dataTestId,
  group,
  showSpinner,
}: {
  dataTestId: string
  group: { label: string }
  showSpinner?: boolean
}) {
  return (
    <li
      className="mt-2 mb-0 flex items-center justify-between border-t border-grey-200 px-4 pt-3 pb-2 text-ui-xs font-semibold tracking-wide text-grey-600 uppercase first-of-type:mt-0 first-of-type:border-t-0 dark:border-grey-900"
      data-testid={`${dataTestId}-listGroup`}
    >
      <div className="flex items-center gap-1.5">
        {group.label}
        {showSpinner && (
          <span className="ml-px" data-testid="input-list-spinner">
            <Spinner size="mini" />
          </span>
        )}
      </div>
    </li>
  )
}

const renderEmptyGroup = () => <></>

export function InputList<T extends InputListItemData = InputListItemData>({
  focusOnMount,
  variant = 'default',
  dataTestId,
  listOptions,
  isLoading,
  value,
  placeholder,
  onChange,
  onSelect,
  getItem,
}: {
  focusOnMount?: boolean
  variant?: 'default' | 'search'
  dataTestId: string
  listOptions?: T[] | InputListGroupData<T>[]
  isLoading?: boolean
  value: string
  placeholder?: string
  onChange: (value: string) => void
  onSelect?: (value: string, type?: string) => void
  getItem: (item: T, selected: boolean, onMouseOver: () => void, scrollIntoView: boolean) => ReactElement
}) {
  const [inputFocused, setInputFocused] = useState(false)

  const onFocus = () => {
    setInputFocused(true)
  }

  const onBlur = () => {
    setInputFocused(false)
  }

  const getGroup = (group: { label: string }, { showSpinner }: { showSpinner?: boolean } = {}) => {
    return <InputListGroup key={group.label} dataTestId={dataTestId} group={group} showSpinner={showSpinner} />
  }

  const onChangeEvent = (event: ChangeEvent<HTMLInputElement>) => {
    onChange(event.target.value)
  }

  const onSelectEvent = (item: T) => {
    if (item.value === null) {
      return
    }
    if (onSelect) {
      onSelect(item.value, item.type)
    } else {
      onChange(item.value)
    }
  }

  const showSuggestions = (isLoading || (listOptions && !!listOptions.length)) && inputFocused

  return (
    <>
      <div className="relative z-0">
        <Input
          focusOnMount={focusOnMount}
          variant={variant === 'search' ? 'search' : undefined}
          dataTestId={dataTestId}
          placeholder={placeholder}
          value={value}
          onBlur={onBlur}
          onChange={onChangeEvent}
          onFocus={onFocus}
        />
        {showSuggestions && (
          <DropdownContainer variant={variant} dataTestId={dataTestId}>
            {isLoading && !listOptions?.length && <InputListLoadingItem dataTestId={dataTestId} />}
            {isGroupList(listOptions) ? (
              <KeyboardSelectionWithGroups
                getGroup={getGroup}
                getItem={getItem}
                groups={listOptions}
                isLoading={isLoading}
                onSelect={onSelectEvent}
              />
            ) : (
              <KeyboardSelectionWithGroups
                getGroup={renderEmptyGroup}
                getItem={getItem}
                groups={[{ label: '', items: listOptions ?? [] }]}
                onSelect={onSelectEvent}
              />
            )}
          </DropdownContainer>
        )}
      </div>
    </>
  )
}
