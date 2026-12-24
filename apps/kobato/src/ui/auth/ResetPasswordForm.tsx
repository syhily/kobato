import { MIN_PASSWORD_LENGTH } from '@kobato/api/floor/auth/security'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { Input } from '@kobato/sdk/document/ui/input'
import { Label } from '@kobato/sdk/document/ui/label'
import { ArrowRightIcon } from 'lucide-react'
import { useState } from 'react'
import { Form } from 'react-router'

import { PasswordToggle } from '@/ui/auth/PasswordToggle'

export interface ResetPasswordFormProps {
  action?: string
  token: string
  isSubmitting: boolean
  csrfToken?: string
}

export function ResetPasswordForm({ action, token, isSubmitting, csrfToken }: ResetPasswordFormProps) {
  const { t } = useI18n()
  const [showPassword, setShowPassword] = useState(false)

  return (
    <Form method="post" action={action} id="loginForm" className="flex w-full flex-col gap-6">
      <input type="hidden" name="reset_token" value={token} />
      {csrfToken ? <input type="hidden" name="csrf_token" value={csrfToken} /> : null}
      <div className="flex w-full flex-col gap-2">
        <Label htmlFor="loginForm-password" variant="section">
          {t('auth.reset.newPassword')}
        </Label>
        <div className="relative w-full">
          <Input
            id="loginForm-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="•••••••••••••••"
            required
            minLength={MIN_PASSWORD_LENGTH}
            disabled={isSubmitting}
            variant="auth"
            iconEnd="lg"
          />
          <div className="absolute inset-y-3 right-2 flex items-center">
            <PasswordToggle show={showPassword} onToggle={() => setShowPassword((v) => !v)} />
          </div>
        </div>
      </div>
      <div className="mt-7">
        <Button type="submit" variant="brand" width="full" disabled={isSubmitting}>
          {isSubmitting ? (
            t('auth.reset.saving')
          ) : (
            <>
              {t('auth.reset.submit')} <ArrowRightIcon className="ml-1 inline-block" size={18} />
            </>
          )}
        </Button>
      </div>
    </Form>
  )
}
