import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Label } from '@kobato/sdk/document/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kobato/sdk/document/ui/select'
import { useQuery } from '@tanstack/react-query'

interface CategoryFieldProps {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}

export function CategoryField({ value, onChange, disabled }: CategoryFieldProps) {
  const { t } = useI18n()
  const categoriesQuery = useQuery(orpcQuery.admin.categories.list.queryOptions({ input: {} }))
  const categories = categoriesQuery.data?.categories ?? []

  return (
    <div className="grid gap-2">
      <Label htmlFor="post-category">{t('admin.posts.meta.category')}</Label>
      <Select value={value} onValueChange={(v) => onChange(v ?? '')} disabled={disabled}>
        <SelectTrigger id="post-category" className="w-full">
          <SelectValue placeholder={t('admin.posts.meta.noCategory')}>
            {(selected) => {
              const match = categories.find((cat) => cat.id === selected)
              return match ? match.name : t('admin.posts.meta.noCategory')
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="">{t('admin.posts.meta.noCategory')}</SelectItem>
          {categories.map((cat) => (
            <SelectItem key={cat.id} value={cat.id}>
              {cat.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">{t('admin.posts.meta.categoryHint')}</p>
    </div>
  )
}
