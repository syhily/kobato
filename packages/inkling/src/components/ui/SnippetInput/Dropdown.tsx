import ReplaceIcon from '@kobato/inkling/assets/icons/inkling-sync.svg?react'
import PlusIcon from '@kobato/inkling/assets/icons/plus.svg?react'
import { type SnippetItem } from '@kobato/inkling/context/InklingHostIntegrationContext'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { interpolateLabel } from '@kobato/inkling/labels/inkling-labels'

export const Dropdown = ({
  snippets,
  onCreateSnippet,
  onUpdateSnippet,
  value,
  isCreateButtonActive,
  activeMenuItem,
}: {
  snippets: SnippetItem[]
  onCreateSnippet?: () => void
  onUpdateSnippet?: (name: string) => void
  value?: string
  isCreateButtonActive?: boolean
  activeMenuItem?: number
}) => {
  const labels = useInklingLabels()

  return (
    <ul className="absolute -mt-hairline w-full max-w-60 rounded-b border border-grey-200 bg-white shadow-md dark:border-grey-900 dark:bg-grey-950">
      <li className="mb-0 block">
        <button
          className={`flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-sm font-medium text-green-600 hover:bg-grey-100 dark:hover:bg-black ${isCreateButtonActive ? 'bg-grey-100 dark:bg-black' : ''}`}
          type="button"
          onClick={onCreateSnippet}
        >
          <span>{interpolateLabel(labels['snippet.create'], { name: value ?? '' })}</span>
          <PlusIcon className="size-3 stroke-green-600 stroke-bold" />
        </button>
      </li>

      {!!snippets.length && (
        <DropdownSection activeMenuItem={activeMenuItem} list={snippets} onClick={onUpdateSnippet} />
      )}
    </ul>
  )
}

const DropdownSection = ({
  list = [],
  onClick,
  activeMenuItem,
}: {
  list?: SnippetItem[]
  onClick?: (name: string) => void
  activeMenuItem?: number
}) => {
  const labels = useInklingLabels()

  return (
    <li>
      <hr className="border-t border-grey-200 dark:border-grey-900" />
      <span className="block px-3 pt-3 pb-2 text-ui-xs font-semibold tracking-wide text-grey-600 uppercase dark:text-grey-800">
        {labels['snippet.replaceExisting']}
      </span>
      <ul role="menu">
        {list.map((item: SnippetItem, index: number) => (
          <DropdownItem key={item.name} active={activeMenuItem} index={index} name={item.name} onClick={onClick} />
        ))}
      </ul>
    </li>
  )
}

const DropdownItem = ({
  onClick,
  name,
  active,
  index,
}: {
  onClick?: (name: string) => void
  name: string
  active?: number
  index: number
}) => {
  return (
    <li className="mb-1">
      <button
        className={`flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-sm hover:bg-grey-100 ${index === active ? 'bg-grey-100 dark:bg-black' : ''} bg-transparent dark:hover:bg-black`}
        type="button"
        onClick={() => onClick?.(name)}
      >
        <span>{name}</span>
        <div className="size-5 fill-grey-900">
          <ReplaceIcon className="size-4 fill-grey-900 dark:fill-grey-600" />
        </div>
      </button>
    </li>
  )
}
