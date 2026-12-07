import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { ArrowRightIcon } from 'lucide-react'
import { Form } from 'react-router'

import { Button } from '@/ui/design/components/button'

export interface MagicLinkConfirmFormProps {
  action?: string
  token: string
  isSubmitting: boolean
  csrfToken?: string
}

export function MagicLinkConfirmForm({ action, token, isSubmitting, csrfToken }: MagicLinkConfirmFormProps) {
  const { t } = useI18n()
  return (
    <Form
      method="post"
      action={action ?? '?action=magiclink'}
      id="magicLinkForm"
      className="flex w-full flex-col gap-6"
    >
      <input type="hidden" name="magic_token" value={token} />
      {csrfToken ? <input type="hidden" name="csrf_token" value={csrfToken} /> : null}
      <p className="text-center text-sm text-muted-foreground">{t('auth.magic.hint')}</p>
      <div className="mt-7">
        <Button type="submit" variant="brand" width="full" disabled={isSubmitting}>
          {isSubmitting ? (
            t('auth.magic.signingIn')
          ) : (
            <>
              {t('auth.magic.submit')} <ArrowRightIcon className="ml-1 inline-block" size={18} />
            </>
          )}
        </Button>
      </div>
    </Form>
  )
}
