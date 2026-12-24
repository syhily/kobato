import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { Input } from '@kobato/sdk/document/ui/input'
import { Label } from '@kobato/sdk/document/ui/label'
import { SendIcon } from 'lucide-react'
import { Form, Link } from 'react-router'

export interface LostPasswordFormProps {
  action?: string
  isSubmitting: boolean
  csrfToken?: string
}

export function LostPasswordForm({ action, isSubmitting, csrfToken }: LostPasswordFormProps) {
  const { t } = useI18n()
  return (
    <Form method="post" action={action} id="loginForm" className="flex w-full flex-col gap-6">
      {csrfToken ? <input type="hidden" name="csrf_token" value={csrfToken} /> : null}
      <div className="flex w-full flex-col gap-2">
        <Label htmlFor="loginForm-email" variant="section">
          {t('auth.lost.title')}
        </Label>
        <Input
          id="loginForm-email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder={t('auth.shared.emailPlaceholder')}
          required
          disabled={isSubmitting}
          variant="auth"
        />
      </div>
      <div className="mt-7">
        <Button type="submit" variant="brand" width="full" disabled={isSubmitting}>
          {isSubmitting ? (
            t('auth.lost.sending')
          ) : (
            <>
              {t('auth.lost.submit')} <SendIcon className="ml-1 inline-block" size={18} />
            </>
          )}
        </Button>
      </div>
      <p className="text-center text-admin-sm text-muted-foreground">
        <Link to="/admin/signin" className="transition-colors hover:text-foreground">
          {t('auth.lost.back')}
        </Link>
      </p>
    </Form>
  )
}
