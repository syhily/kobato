import { slugShapeSchema, toSlug } from '@kobato/api/floor/utils/slug'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Badge } from '@kobato/sdk/document/ui/badge'
import { Button } from '@kobato/sdk/document/ui/button'
import { Input } from '@kobato/sdk/document/ui/input'
import { Label } from '@kobato/sdk/document/ui/label'
import { XIcon } from 'lucide-react'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'

interface AliasFieldProps {
  values: string[]
  onChange: (values: string[]) => void
  disabled?: boolean
}

export function AliasField({ values, onChange, disabled }: AliasFieldProps) {
  const { t } = useI18n()
  const [input, setInput] = useState('')

  const addAlias = useCallback(
    (raw: string) => {
      const slug = toSlug(raw)
      if (slug === '' || values.includes(slug)) {
        return
      }
      if (!slugShapeSchema.safeParse(slug).success) {
        toast.error(t('admin.posts.meta.aliasInvalid'))
        return
      }
      onChange([...values, slug])
      setInput('')
    },
    [values, onChange, t],
  )

  const removeAlias = useCallback(
    (slug: string) => {
      onChange(values.filter((v) => v !== slug))
    },
    [values, onChange],
  )

  return (
    <div className="grid gap-2">
      <Label>{t('admin.posts.meta.alias')}</Label>
      <div className="flex flex-wrap gap-1.5">
        {values.map((alias) => (
          <Badge key={alias} variant="outline" className="py-0.5 pr-1 pl-2">
            {alias}
            <button
              type="button"
              onClick={() => removeAlias(alias)}
              disabled={disabled}
              className="rounded-full p-0.5 hover:bg-muted disabled:opacity-50"
              aria-label={t('admin.posts.meta.aliasRemoveAria', { alias })}
            >
              <XIcon className="size-3" />
            </button>
          </Badge>
        ))}
      </div>
      <div className="flex gap-2">
        <div className="flex-1">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addAlias(input)
              }
            }}
            disabled={disabled}
            placeholder={t('admin.posts.meta.aliasPlaceholder')}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => addAlias(input)}
          disabled={disabled || input.trim() === ''}
        >
          {t('admin.posts.meta.aliasAdd')}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t('admin.posts.meta.aliasHint')}</p>
    </div>
  )
}
