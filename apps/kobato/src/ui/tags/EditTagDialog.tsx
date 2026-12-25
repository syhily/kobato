import type { AdminTagDto } from '@kobato/api/contracts/admin/tags'

import { brandingVersionSuffix } from '@kobato/api/floor/settings/presentation'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useAssetsSettingsOptional } from '@kobato/sdk/document/blog-settings-context'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { onMutationSuccess } from '@kobato/sdk/document/toast-api-error'
import { Button } from '@kobato/sdk/document/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kobato/sdk/document/ui/dialog'
import { Input } from '@kobato/sdk/document/ui/input'
import { Label } from '@kobato/sdk/document/ui/label'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { SaveIcon, XIcon } from 'lucide-react'
import { useState } from 'react'

import { CoverInputRow } from '@/ui/design/components/image-edit/CoverInputRow'
import { useEditDialogTarget } from '@/ui/design/lib/use-edit-dialog-target'

interface EditTagDialogProps {
  tag: AdminTagDto | null | undefined
  onClose: () => void
  onSaved: (tag: AdminTagDto) => void
}

const EMPTY_DRAFT = {
  name: '',
  slug: '',
  ogImage: '',
}

interface UpsertTagInput {
  id?: string
  name: string
  slug?: string
  ogImage?: string
}

export function EditTagDialog({ tag, onClose, onSaved }: EditTagDialogProps) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const assets = useAssetsSettingsOptional()
  const defaultOgImage = `/images/open-graph.png${brandingVersionSuffix(assets?.branding?.openGraph)}`

  const edit = useEditDialogTarget(tag, {
    seed: (next) => {
      if (next === null) {
        setDraft(EMPTY_DRAFT)
      } else if (next !== undefined) {
        setDraft({
          name: next.name,
          slug: next.slug,
          ogImage: next.ogImage,
        })
      }
    },
    onSaved: (savedTag: AdminTagDto) => {
      void queryClient.invalidateQueries({ queryKey: orpcQuery.admin.tags.list.key() })
      onSaved(savedTag)
    },
  })

  const upsertMutation = useMutation({
    ...orpcQuery.admin.tags.upsert.mutationOptions(),
    onSuccess: onMutationSuccess<{ tag: AdminTagDto }>('admin.tags.form.saved', t, (payload) =>
      edit.complete(payload.tag),
    ),
    onError: (error) => {
      edit.fail(error.message)
    },
  })
  const { mutate: submit, isPending } = upsertMutation

  const open = edit.open
  const isEditing = edit.isEditing

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent size="fit">
        <DialogHeader>
          <DialogTitle>{isEditing ? t('admin.tags.form.editTitle') : t('admin.tags.form.newTitle')}</DialogTitle>
          <DialogDescription>
            {isEditing ? t('admin.tags.form.editDescription') : t('admin.tags.form.newDescription')}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const trimmedSlug = draft.slug.trim()
            const payload: UpsertTagInput = {
              ...(isEditing && tag ? { id: tag.id } : {}),
              name: draft.name.trim(),
              ...(trimmedSlug !== '' ? { slug: trimmedSlug } : {}),
              ...(draft.ogImage.trim() !== '' ? { ogImage: draft.ogImage.trim() } : {}),
            }
            submit(payload)
          }}
          className="grid grid-cols-1 gap-4 md:grid-cols-[auto_auto]"
        >
          <div className="flex w-full flex-col gap-4 md:w-64">
            <div className="flex flex-col gap-2">
              <Label htmlFor="tag-name">{t('admin.tags.form.name')}</Label>
              <Input
                id="tag-name"
                type="text"
                value={draft.name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                maxLength={20}
                required
                placeholder={t('admin.tags.form.namePlaceholder')}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="tag-slug">{t('admin.tags.form.slug')}</Label>
              <Input
                id="tag-slug"
                type="text"
                value={draft.slug}
                onChange={(e) => setDraft((prev) => ({ ...prev, slug: e.target.value }))}
                maxLength={80}
                placeholder={t('admin.tags.form.slugPlaceholder')}
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              />
              <p className="text-xs text-muted-foreground">{t('admin.tags.form.slugHint')}</p>
            </div>
          </div>
          <div className="flex w-full flex-col gap-2 md:w-64">
            <CoverInputRow
              label={t('admin.tags.form.og')}
              htmlFor="tag-og-image"
              description={t('admin.tags.form.ogHint')}
              value={draft.ogImage}
              onChange={(value) => setDraft((prev) => ({ ...prev, ogImage: value }))}
              uploadKind={{ kind: 'generic' }}
              fallbackSrc={defaultOgImage}
              thumbnail="og"
            />
          </div>
          {edit.errorMessage ? <p className="text-sm text-destructive md:col-span-2">{edit.errorMessage}</p> : null}
          <DialogFooter className="md:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              <XIcon data-icon /> {t('common.action.cancel')}
            </Button>
            <Button type="submit" disabled={isPending}>
              <SaveIcon data-icon />{' '}
              {isPending
                ? t('admin.tags.form.saving')
                : isEditing
                  ? t('common.action.save')
                  : t('admin.tags.form.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
