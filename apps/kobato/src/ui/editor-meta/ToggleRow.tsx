import { LabelledCheckbox } from '@/ui/design/components/form/LabelledCheckbox'

interface ToggleRowProps {
  id: string
  label: string
  description: string
  checked: boolean
  onCheckedChange: (next: boolean) => void
  disabled?: boolean
}

export function ToggleRow(props: ToggleRowProps) {
  return <LabelledCheckbox {...props} />
}
