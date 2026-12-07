import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Form } from 'react-router'

import { Button } from '@/ui/design/components/button'
import { Input } from '@/ui/design/components/input'
import { Label } from '@/ui/design/components/label'

export interface SetupTokenVerifyFormProps {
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
          <Label htmlFor="setup-token" variant="section">
            Setup Token
          </Label>
          <Input
            id="setup-token"
            name="setup_token"
            type="text"
            autoComplete="off"
            placeholder={t('auth.setupToken.placeholder')}
            required
            disabled={isSubmitting}
            variant="auth"
          />
        </div>

        <div className="mt-7">
          <Button type="submit" variant="brand" width="full" disabled={isSubmitting}>
            {isSubmitting ? t('auth.setupToken.submitting') : t('auth.setupToken.submit')}
          </Button>
        </div>
      </Form>
    </div>
  )
}
