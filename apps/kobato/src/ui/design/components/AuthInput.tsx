import { cn } from '@kobato/sdk/document/cn'
import { Input, type InputProps } from '@kobato/sdk/document/ui/input'

type AuthInputProps = Omit<InputProps, 'variant'>

function AuthInput({ className, ...props }: AuthInputProps) {
  return (
    <Input
      className={cn(
        'h-13.5 rounded-xl border-0 bg-muted/50 px-4 text-xl placeholder:text-muted-foreground/50 focus-visible:border-primary focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-primary/25 md:text-xl',
        className,
      )}
      {...props}
    />
  )
}

export { AuthInput }
