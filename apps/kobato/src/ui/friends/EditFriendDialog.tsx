import type { AdminFriendDto } from '@kobato/api/contracts/admin/friends'

import { extractFriendHostSafe, retargetFriendPosterUrl } from '@kobato/api/floor/assets/images'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { onMutationSuccess } from '@kobato/sdk/document/toast-api-error'
import { Button } from '@kobato/sdk/document/ui/button'
import { Checkbox } from '@kobato/sdk/document/ui/checkbox'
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
import { Textarea } from '@kobato/sdk/document/ui/textarea'
import { useMutation } from '@tanstack/react-query'
import { SaveIcon, XIcon } from 'lucide-react'
import { useMemo, useState } from 'react'

import { CoverInputRow } from '@/ui/design/components/image-edit/CoverInputRow'
import { useEditDialogTarget } from '@/ui/design/lib/use-edit-dialog-target'

interface EditFriendDialogProps {
  friend: AdminFriendDto | null | undefined
  onClose: () => void
  onSaved: (friend: AdminFriendDto) => void
}

const EMPTY_DRAFT = {
  website: '',
  description: '',
  homepage: '',
  poster: '',
  rssUrl: '',
  visible: true,
}

interface UpsertFriendInput {
  id?: string
  website: string
  description?: string | null
  homepage: string
  poster: string
  rssUrl?: string | null
  visible?: boolean
}

export function EditFriendDialog({ friend, onClose, onSaved }: EditFriendDialogProps) {
  const { t } = useI18n()
  const [draft, setDraft] = useState(EMPTY_DRAFT)

  const edit = useEditDialogTarget(friend, {
    seed: (next) => {
      if (next === null) {
        setDraft(EMPTY_DRAFT)
      } else if (next !== undefined) {
        setDraft({
          website: next.website,
          description: next.description ?? '',
          homepage: next.homepage,
          poster: next.poster,
          rssUrl: next.rssUrl ?? '',
          visible: next.visible,
        })
      }
    },
    onSaved,
  })

  const upsertMutation = useMutation({
    ...orpcQuery.admin.friends.upsert.mutationOptions(),
    onSuccess: onMutationSuccess<{ friend: AdminFriendDto }>('admin.friends.form.saved', t, (payload) =>
      edit.complete(payload.friend),
    ),
    onError: (error) => {
      edit.fail(error.message)
    },
  })
  const { mutate: submit, isPending } = upsertMutation

  const open = edit.open
  const isEditing = edit.isEditing

  const friendHost = useMemo(() => extractFriendHostSafe(draft.homepage), [draft.homepage])
  const homepageChanged = isEditing && friend && friend.homepage !== draft.homepage.trim()

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEditing ? t('admin.friends.form.editTitle') : t('admin.friends.form.newTitle')}</DialogTitle>
          <DialogDescription>
            {isEditing ? t('admin.friends.form.editDescription') : t('admin.friends.form.newDescription')}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const homepage = draft.homepage.trim()
            const poster = draft.poster.trim()
            const payload: UpsertFriendInput = {
              ...(isEditing && friend ? { id: friend.id } : {}),
              website: draft.website.trim(),
              homepage,
              poster: retargetFriendPosterUrl(poster, homepage) ?? poster,
              visible: draft.visible,
            }
            const description = draft.description.trim()
            if (description !== '') {
              payload.description = description
            }
            const rssUrl = draft.rssUrl.trim()
            if (rssUrl !== '') {
              payload.rssUrl = rssUrl
            }
            submit(payload)
          }}
          className="grid gap-4 sm:grid-cols-2"
        >
          <div className="flex flex-col gap-2 sm:col-span-1">
            <Label htmlFor="friend-website">{t('admin.friends.form.website')}</Label>
            <Input
              id="friend-website"
              type="text"
              value={draft.website}
              onChange={(e) => setDraft((prev) => ({ ...prev, website: e.target.value }))}
              maxLength={80}
              required
            />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-1">
            <Label htmlFor="friend-homepage">{t('admin.friends.form.homepage')}</Label>
            <Input
              id="friend-homepage"
              type="url"
              value={draft.homepage}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  homepage: e.target.value,
                  poster: retargetFriendPosterUrl(prev.poster, e.target.value) ?? prev.poster,
                }))
              }
              placeholder={t('admin.friends.form.homepagePlaceholder')}
              required
            />
          </div>
          <div className="sm:col-span-2">
            <CoverInputRow
              label={t('admin.friends.form.poster')}
              htmlFor="friend-poster"
              description={homepageChanged ? t('admin.friends.form.posterChanged') : t('admin.friends.form.posterHint')}
              value={draft.poster}
              onChange={(value) => setDraft((prev) => ({ ...prev, poster: value }))}
              uploadKind={friendHost === null ? null : { kind: 'friend', host: friendHost }}
              objectFit="contain"
              thumbnail="banner"
            />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="friend-description">{t('admin.friends.form.description')}</Label>
            <Textarea
              id="friend-description"
              value={draft.description}
              onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
              maxLength={999}
              rows={2}
              placeholder={t('admin.friends.form.descriptionPlaceholder')}
            />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="friend-rss">{t('admin.friends.form.rss')}</Label>
            <Input
              id="friend-rss"
              type="url"
              value={draft.rssUrl}
              onChange={(e) => setDraft((prev) => ({ ...prev, rssUrl: e.target.value }))}
              placeholder={t('admin.friends.form.rssPlaceholder')}
            />
          </div>
          <div className="flex items-center gap-2 sm:col-span-2">
            <Checkbox
              id="friend-visible"
              checked={draft.visible}
              onCheckedChange={(value) => setDraft((prev) => ({ ...prev, visible: value === true }))}
            />
            <span className="cursor-pointer">
              <Label className="font-normal" htmlFor="friend-visible">
                {t('admin.friends.form.visible')}
              </Label>
            </span>
            <span className="text-xs text-muted-foreground">{t('admin.friends.form.visibleHint')}</span>
          </div>
          {edit.errorMessage ? <p className="text-sm text-destructive sm:col-span-2">{edit.errorMessage}</p> : null}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              <XIcon data-icon /> {t('common.action.cancel')}
            </Button>
            <Button type="submit" disabled={isPending}>
              <SaveIcon data-icon />{' '}
              {isPending
                ? t('admin.friends.form.saving')
                : isEditing
                  ? t('common.action.save')
                  : t('admin.friends.form.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
