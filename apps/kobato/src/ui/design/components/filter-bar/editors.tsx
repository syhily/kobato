import { useI18n } from '@kobato/sdk/document/I18nProvider'
import {
  Combobox,
  ComboboxContent,
  ComboboxItem,
  ComboboxTrigger,
  ComboboxValue,
} from '@kobato/sdk/document/ui/combobox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@kobato/sdk/document/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@kobato/sdk/document/ui/popover'
import { CheckIcon, ChevronDownIcon } from 'lucide-react'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'

import type { DateFilterValue } from '@/ui/design/components/filter-bar/date-filter'
import type { TextFilterValue } from '@/ui/design/components/filter-bar/text-filter'
import type {
  FilterOptionItem,
  OptionsFilterField,
  SearchFieldState,
  SearchFilterField,
  TextFilterField,
} from '@/ui/design/components/filter-bar/types'

import { DateRangeCalendarPicker } from '@/ui/design/components/filter-bar/calendar-picker'
import { SearchableOptionList } from '@/ui/design/components/filter-bar/option-list'
export function OptionsValueEditor<K extends string>({
  field,
  value,
  onChange,
}: {
  field: OptionsFilterField<K>
  value: string
  onChange: (value: string, label: string) => void
}) {
  const currentLabel = field.options.find((o) => o.value === value)?.label ?? value
  const [open, setOpen] = useState(false)

  const select = (option: FilterOptionItem) => {
    onChange(option.value, option.label)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="flex h-full cursor-pointer items-center gap-1 px-3 text-sm text-foreground transition hover:bg-secondary"
          >
            {currentLabel}
          </button>
        }
      />
      {field.searchable ? (
        <PopoverContent align="start" width="lg" padding="none">
          <SearchableOptionList
            options={field.options}
            selectedValue={value}
            onSelect={select}
            placeholder={field.searchPlaceholder}
            emptyMessage={field.searchEmptyMessage}
            renderOption={field.renderOption}
          />
        </PopoverContent>
      ) : (
        <PopoverContent align="start" width="xs" padding="compact">
          {field.options.map((option) => (
            <button
              key={option.value}
              type="button"
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm transition hover:bg-accent hover:text-accent-foreground"
              onClick={() => select(option)}
            >
              {option.label}
            </button>
          ))}
        </PopoverContent>
      )}
    </Popover>
  )
}

export function SearchComboboxEditor<K extends string>({
  field,
  value,
  label,
  state,
  onChange,
}: {
  field: SearchFilterField<K>
  value: string
  label: string
  state: SearchFieldState
  onChange: (value: string, label: string) => void
}) {
  const { t } = useI18n()
  const [inputValue, setInputValue] = useState('')

  return (
    <Combobox<FilterOptionItem>
      items={state.items}
      value={{ value, label }}
      onValueChange={(item) => {
        setInputValue('')
        if (item) {
          onChange(item.value, item.label)
        }
      }}
      inputValue={inputValue}
      onInputValueChange={(nextValue) => {
        setInputValue(nextValue)
        state.setQuery(nextValue)
      }}
      filter={null}
    >
      <ComboboxTrigger variant="embedded">
        <ComboboxValue placeholder={field.placeholder} />
      </ComboboxTrigger>
      <ComboboxContent<FilterOptionItem>
        inputPlaceholder={field.inputPlaceholder}
        emptyMessage={state.isPending ? t('common.state.loading') : (field.emptyMessage ?? t('common.combobox.empty'))}
      >
        {(item) => (
          <ComboboxItem key={item.value} value={item}>
            {field.renderOption ? field.renderOption(item, item.value === value) : item.label}
          </ComboboxItem>
        )}
      </ComboboxContent>
    </Combobox>
  )
}

function TextOperatorTrigger({
  value,
  onChange,
  operators,
}: {
  value: string
  onChange: (op: string) => void
  operators: readonly { value: string; label: string }[]
}) {
  const currentLabel = operators.find((o) => o.value === value)?.label ?? value
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="flex h-9 w-full cursor-pointer items-center justify-between gap-1 border-r border-line-muted px-3 text-sm transition hover:bg-accent focus-visible:shadow-focus focus-visible:outline-none"
          >
            {currentLabel}
            <ChevronDownIcon className="size-3.5 text-muted-foreground" />
          </button>
        }
      />
      <DropdownMenuContent align="start" width="xs">
        {operators.map((option) => (
          <DropdownMenuItem key={option.value} onClick={() => onChange(option.value)}>
            <span>{option.label}</span>
            {option.value === value && <CheckIcon className="ml-auto size-3.5 text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function TextFilterEditor<K extends string>({
  field,
  value,
  onChange,
}: {
  field: TextFilterField<K>
  value: TextFilterValue
  onChange: (next: TextFilterValue) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [localValue, setLocalValue] = useState(value.value)
  const lastLocalCommitRef = useRef(value.value)

  useEffect(() => {
    if (value.value === lastLocalCommitRef.current) {
      return
    }
    if (document.activeElement !== inputRef.current) {
      setLocalValue(value.value)
      lastLocalCommitRef.current = value.value
    }
  }, [value.value])

  const commit = (next: string) => {
    lastLocalCommitRef.current = next
    onChange({ op: value.op, value: next })
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      commit(localValue.trim())
    }
  }

  const handleBlur = () => {
    commit(localValue.trim())
  }

  const handleOperatorChange = (nextOp: string) => {
    onChange({ op: nextOp, value: value.value })
  }

  const showOperator = field.operators.length > 1

  return (
    <div className="flex size-full items-stretch">
      {showOperator && (
        <TextOperatorTrigger value={value.op} onChange={handleOperatorChange} operators={field.operators} />
      )}
      <div className="flex flex-1 items-stretch">
        <input
          ref={inputRef}
          aria-label={field.inputAria ?? field.label}
          autoComplete="off"
          placeholder={field.inputPlaceholder ?? field.label}
          type="text"
          value={localValue}
          onChange={(e) => setLocalValue(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          className="min-w-0 flex-1 bg-transparent px-2.5 text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
    </div>
  )
}

export function FreetextEditor({
  value,
  placeholder,
  onCommit,
}: {
  value: string
  placeholder: string
  onCommit: (value: string) => void
}) {
  const [draft, setDraft] = useState(value)

  const commit = () => {
    const trimmed = draft.trim()
    if (trimmed !== value) {
      onCommit(trimmed)
    }
  }

  return (
    <input
      type="text"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit()
        }
      }}
      placeholder={placeholder}
      className="h-9 min-w-0 flex-1 bg-transparent px-2.5 text-sm outline-none placeholder:text-muted-foreground"
    />
  )
}

export function DateRangeEditor({
  value,
  onChange,
}: {
  value: DateFilterValue
  onChange: (next: DateFilterValue) => void
}) {
  return (
    <div className="flex h-full items-center px-2">
      <DateRangeCalendarPicker from={value.from} to={value.to} onChange={(from, to) => onChange({ from, to })} />
    </div>
  )
}
