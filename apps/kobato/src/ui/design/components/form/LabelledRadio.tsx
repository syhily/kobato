import { cn } from '@kobato/sdk/document/cn'
import { Label } from '@kobato/sdk/document/ui/label'

import { RadioGroupItem } from '@/ui/design/components/radio-group'

export interface LabelledRadioProps {
  id: string
  value: string
  label: string
  description: string
  disabled?: boolean
}

export function LabelledRadio({ id, value, label, description, disabled }: LabelledRadioProps) {
  return (
    <div className="flex items-start gap-3">
      <div className="pt-1">
        <RadioGroupItem id={id} value={value} disabled={disabled} aria-labelledby={`${id}-label`} />
      </div>
      <div className="flex flex-col gap-1">
        <Label id={`${id}-label`} htmlFor={id}>
          {label}
        </Label>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
    </div>
  )
}

export interface LabelledRadioCardProps {
  id: string
  value: string
  label: string
  description: string
  active: boolean
}

export function LabelledRadioCard({ id, value, label, description, active }: LabelledRadioCardProps) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex cursor-pointer items-start gap-2 rounded-xl border bg-background p-2 transition-colors',
        active ? 'border-primary ring-1 ring-primary/30' : 'hover:bg-accent/40',
      )}
    >
      <div className="pt-0.5">
        <RadioGroupItem id={id} value={value} aria-labelledby={`${id}-label`} />
      </div>
      <div className="grid gap-0.5 text-sm leading-tight">
        <span id={`${id}-label`} className="font-medium">
          {label}
        </span>
        <span className="text-xs text-muted-foreground">{description}</span>
      </div>
    </label>
  )
}
