import { cn } from '@kobato/sdk/document/cn'
import { Button, type ButtonProps } from '@kobato/sdk/document/ui/button'

type AuthSubmitButtonProps = Omit<ButtonProps, 'variant'>

function AuthSubmitButton({ className, type = 'submit', ...props }: AuthSubmitButtonProps) {
  return (
    <Button
      type={type}
      className={cn('h-13 w-full rounded-xl text-xl font-normal hover:bg-primary hover:opacity-90', className)}
      {...props}
    />
  )
}

export { AuthSubmitButton }
