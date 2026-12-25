import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Label } from '@kobato/sdk/document/ui/label'
import { Form } from 'react-router'

import { AuthInput } from '@/ui/design/components/AuthInput'
import { AuthSubmitButton } from '@/ui/design/components/AuthSubmitButton'

interface SetupTokenVerifyFormProps {
  isSubmitting: boolean
  csrfToken?: string
  actionData?: { error?: string; setupTokenVerified?: boolean } | null
}

export function SetupTokenVerifyForm({ isSubmitting, csrfToken, actionData }: SetupTokenVerifyFormProps) {
  const { t } = useI18n()
  return (
    <div className="flex w-full flex-col gap-6">
      <p className="text-center text-sm text-muted-foreground">{t('auth.setupToken.hint')}</p>

      {actionData?.error ? (
        <div role="alert" aria-live="polite" className="text-center text-sm leading-relaxed text-destructive">
          {actionData.error}
        </div>
      ) : null}

      <Form method="post" id="setupTokenVerifyForm" className="flex w-full flex-col gap-6">
        <input type="hidden" name="intent" value="verify-token" />
        {csrfToken ? <input type="hidden" name="csrf_token" value={csrfToken} /> : null}
        <div className="flex w-full flex-col gap-2">
          <Label className="text-md font-semibold" htmlFor="setup-token">
            Setup Token
          </Label>
          <AuthInput
            id="setup-token"
            name="setup_token"
            type="text"
            autoComplete="off"
            placeholder={t('auth.setupToken.placeholder')}
            required
            disabled={isSubmitting}
          />
        </div>

        <div className="mt-7">
          <AuthSubmitButton disabled={isSubmitting}>
            {isSubmitting ? t('auth.setupToken.submitting') : t('auth.setupToken.submit')}
          </AuthSubmitButton>
        </div>
      </Form>
    </div>
  )
}
