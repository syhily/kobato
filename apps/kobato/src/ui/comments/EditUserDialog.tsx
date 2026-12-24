import type { AdminCommentWire as AdminComment } from '@kobato/api/contracts/admin/comments'
import type { AdminUserUpdateInput } from '@kobato/api/contracts/admin/users'

import { idStr } from '@kobato/api/floor/utils/id'
import { orpc } from '@kobato/sdk/browser/client'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { onMutationError } from '@kobato/sdk/document/toast-api-error'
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
import { useMutation } from '@tanstack/react-query'
import { SaveIcon, XIcon } from 'lucide-react'
import { useState } from 'react'

import { Checkbox } from '@/ui/design/components/checkbox'
import { useDialogTarget } from '@/ui/design/lib/use-dialog-target'
import { buildUserUpdatePayload } from '@/ui/users/user-update-payload'

const DEFAULT_BADGE_TEXT_COLOR = '#ffffff'

export interface EditUserDialogProps {
  comment: AdminComment | null
  onClose: () => void
  onSaved: () => void
}

export function EditUserDialog({ comment, onClose, onSaved }: EditUserDialogProps) {
  const { t } = useI18n()
  const [name, setName] = useState(comment?.name ?? '')
  const [email, setEmail] = useState(comment?.email ?? '')
  const [link, setLink] = useState(comment?.link ?? '')
  const [badgeName, setBadgeName] = useState(comment?.badgeName ?? '')
  const [badgeColor, setBadgeColor] = useState(comment?.badgeColor ?? '#007a82')
  const [useTextOverride, setUseTextOverride] = useState(comment?.badgeTextColor != null)
  const [badgeTextColor, setBadgeTextColor] = useState(comment?.badgeTextColor ?? DEFAULT_BADGE_TEXT_COLOR)

  const edit = useDialogTarget(comment, {
    keyOf: (next) => next.id,
    seed: (next) => {
      if (next) {
        setName(next.name)
        setEmail(next.email)
        setLink(next.link ?? '')
        setBadgeName(next.badgeName ?? '')
        setBadgeColor(next.badgeColor ?? '#007a82')
        setUseTextOverride(next.badgeTextColor !== null && next.badgeTextColor !== undefined)
        setBadgeTextColor(next.badgeTextColor ?? DEFAULT_BADGE_TEXT_COLOR)
      }
    },
  })

  const mutation = useMutation({
    mutationFn: (input: AdminUserUpdateInput) => orpc.admin.users.update(input),
    onSuccess: () => onSaved(),
    onError: onMutationError('admin.toast.userSaveFailed', t),
  })

  const open = edit.open
  const submitting = mutation.isPending

  const badgePreviewStyle: { [key: `--${string}`]: string } = {
    '--badge-bg': badgeColor || 'var(--brand)',
    '--badge-fg': badgeTextColor,
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('admin.comments.editUser.title')}</DialogTitle>
          <DialogDescription>{t('admin.comments.editUser.description')}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!comment) {
              return
            }
            const payload = buildUserUpdatePayload({
              name,
              email,
              link,
              badgeName,
              badgeColor,
              useTextOverride,
              badgeTextColor,
            })
            mutation.mutate({ ...payload, id: idStr(comment.userId) })
          }}
          className="grid gap-4 sm:grid-cols-2"
        >
          <div className="flex flex-col gap-2 sm:col-span-1">
            <Label htmlFor="edit-user-name">{t('admin.users.edit.name')}</Label>
            <Input id="edit-user-name" type="text" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-1">
            <Label htmlFor="edit-user-email">{t('admin.users.edit.email')}</Label>
            <Input
              id="edit-user-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="edit-user-link">{t('admin.users.edit.link')}</Label>
            <Input
              id="edit-user-link"
              type="url"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://example.com"
            />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-1">
            <Label htmlFor="edit-user-badge-name">{t('admin.users.edit.badgeName')}</Label>
            <Input
              id="edit-user-badge-name"
              type="text"
              value={badgeName}
              onChange={(e) => setBadgeName(e.target.value)}
              placeholder={t('admin.comments.editUser.badgePlaceholder')}
            />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-1">
            <Label htmlFor="edit-user-badge-color">{t('admin.users.edit.badgeColor')}</Label>
            <Input
              id="edit-user-badge-color"
              type="color"
              value={badgeColor}
              onChange={(e) => setBadgeColor(e.target.value)}
              variant="swatch"
            />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <div className="flex items-center gap-2">
              <Checkbox
                id="edit-user-badge-text-toggle"
                checked={useTextOverride}
                onCheckedChange={(next) => setUseTextOverride(next === true)}
              />
              <span className="cursor-pointer">
                <Label htmlFor="edit-user-badge-text-toggle" weight="normal">
                  {t('admin.users.edit.customTextColor')}
                </Label>
              </span>
              <span className="text-xs text-muted-foreground">{t('admin.users.edit.textColorHint')}</span>
            </div>
            {useTextOverride && (
              <div className="flex items-center gap-3">
                <div className="w-20">
                  <Input
                    id="edit-user-badge-text-color"
                    type="color"
                    value={badgeTextColor}
                    onChange={(e) => setBadgeTextColor(e.target.value)}
                    variant="swatch"
                  />
                </div>
                <span
                  className="inline-flex items-center rounded-full bg-(--badge-bg) px-2.5 py-0.5 text-xs font-medium text-(--badge-fg)"
                  style={badgePreviewStyle}
                >
                  {badgeName || t('admin.users.edit.preview')}
                </span>
              </div>
            )}
          </div>
          <DialogFooter span="sm">
            <Button type="button" variant="outline" onClick={onClose}>
              <XIcon data-icon /> {t('common.action.cancel')}
            </Button>
            <Button type="submit" disabled={submitting}>
              <SaveIcon data-icon /> {submitting ? t('admin.users.edit.saving') : t('common.action.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
