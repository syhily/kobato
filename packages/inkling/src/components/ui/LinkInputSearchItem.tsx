import type { ListOptionItem } from '@kobato/document/types/host-integration-config'

import { HighlightedString } from '@kobato/inkling/components/ui/HighlightedString'
import { InputListItem } from '@kobato/inkling/components/ui/InputList'

export function LinkInputSearchItem({
  dataTestId,
  item,
  highlightString,
  selected,
  onMouseOver,
  scrollIntoView,
  onClick,
}: {
  dataTestId: string
  item: ListOptionItem
  highlightString?: string
  selected: boolean
  onMouseOver: () => void
  scrollIntoView: boolean
  onClick: (item: ListOptionItem) => void
}) {
  return (
    <InputListItem
      variant="search"
      dataTestId={dataTestId}
      item={item}
      scrollIntoView={scrollIntoView}
      selected={selected}
      onClick={onClick}
      onMouseOver={onMouseOver}
    >
      <span className="flex items-center gap-1.5 overflow-hidden">
        {item.Icon && <item.Icon className="size-3.5 stroke-hairline" />}
        <span
          className="block truncate text-sm leading-snug font-medium"
          data-testid={`${dataTestId}-listOption-label`}
        >
          <HighlightedString highlightString={highlightString} shouldHighlight={item.highlight} string={item.label} />
        </span>
      </span>
      {selected && (item.metaText || item.MetaIcon) && (
        <span
          className="flex shrink-0 items-center gap-1.5 text-ui-sm leading-snug tracking-tight text-grey-600 dark:text-grey-500"
          data-testid={`${dataTestId}-listOption-meta`}
        >
          <span title={item.metaIconTitle}>{item.MetaIcon && <item.MetaIcon className="size-3.5" />}</span>
          {item.metaText && <span>{item.metaText}</span>}
        </span>
      )}
    </InputListItem>
  )
}
