import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Label } from '@kobato/sdk/document/ui/label'
import { SendIcon } from 'lucide-react'
import { Form, Link } from 'react-router'

import { AuthInput } from '@/ui/design/components/AuthInput'
import { AuthSubmitButton } from '@/ui/design/components/AuthSubmitButton'

interface LostPasswordFormProps {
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
        <Label className="text-md font-semibold" htmlFor="loginForm-email">
          {t('auth.lost.title')}
        </Label>
        <AuthInput
          id="loginForm-email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder={t('auth.shared.emailPlaceholder')}
          required
          disabled={isSubmitting}
        />
      </div>
      <div className="mt-7">
        <AuthSubmitButton disabled={isSubmitting}>
          {isSubmitting ? (
            t('auth.lost.sending')
          ) : (
            <>
              {t('auth.lost.submit')} <SendIcon className="ml-1 inline-block" size={18} />
            </>
          )}
        </AuthSubmitButton>
      </div>
      <p className="text-center text-caption text-muted-foreground">
        <Link to="/admin/signin" className="transition-colors hover:text-foreground">
          {t('auth.lost.back')}
        </Link>
      </p>
    </Form>
  )
}
