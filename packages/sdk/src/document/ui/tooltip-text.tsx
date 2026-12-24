import { Tooltip } from '@kobato/sdk/document/ui/tooltip'

export function TooltipText({ text }: { text: string }) {
  return (
    <Tooltip placement="top">
      <Tooltip.Trigger as="button" type="button" variant="hint">
        {text}
      </Tooltip.Trigger>
      <Tooltip.Content>{text}</Tooltip.Content>
    </Tooltip>
  )
}
