import type { AdminImageDto } from '@kobato/api/contracts/admin/images'

import { formatBytes, formatIsoDateTimeSafe } from '@kobato/api/floor/settings/format'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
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
import { UI_SYMBOLS } from '@kobato/sdk/ui-symbols'
import { CheckIcon, CopyIcon, ExternalLinkIcon, RefreshCwIcon, Trash2Icon, XIcon } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
interface ImageDetailDialogProps {
  image: AdminImageDto | null
  open: boolean
  onClose: () => void
  copied: boolean
  isSavingNote: boolean
  isRecalculatingThumbhash: boolean
  onCopyUrl: (image: AdminImageDto) => void
  onSaveNote: (image: AdminImageDto, note: string | null) => void
  onDelete: (image: AdminImageDto) => void
  onRecalculateThumbhash: (image: AdminImageDto) => void
}

export function ImageDetailDialog({
  image,
  open,
  onClose,
  copied,
  isSavingNote,
  isRecalculatingThumbhash,
  onCopyUrl,
  onSaveNote,
  onDelete,
  onRecalculateThumbhash,
}: ImageDetailDialogProps) {
  const { locale, t } = useI18n()
  const { timeZone } = useSiteIdentity()
  const [editingNote, setEditingNote] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')
  const [lastKey, setLastKey] = useState<{ open: boolean; imageId: string | null }>({
    open,
    imageId: image?.id ?? null,
  })
  const inputRef = useRef<HTMLInputElement>(null)

  const nextKey = { open, imageId: image?.id ?? null }
  if (nextKey.open !== lastKey.open || nextKey.imageId !== lastKey.imageId) {
    setLastKey(nextKey)
    setEditingNote(false)
    setNoteDraft(!open || image === null ? '' : (image.note ?? ''))
  }

  useEffect(() => {
    if (editingNote) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [editingNote])

  if (image === null) {
    return null
  }

  const currentNote = image.note ?? ''
  const commitNote = () => {
    const trimmed = noteDraft.trim()
    const next = trimmed === '' ? null : trimmed
    if ((next ?? '') !== currentNote) {
      onSaveNote(image, next)
    }
    setEditingNote(false)
  }
  const cancelEdit = () => {
    setNoteDraft(currentNote)
    setEditingNote(false)
  }

  const fileName = image.storagePath.split('/').pop() ?? image.storagePath
  const viewerImageStyle: { [key: `--${string}`]: string } = { '--viewer-img-h': '35vh', '--viewer-img-h-sm': '50vh' }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="h-dvh max-h-dvh w-dvw max-w-dvw gap-0 overflow-hidden rounded-none border-0 p-0 sm:h-auto sm:max-h-[min(900px,92dvh)] sm:rounded-xl sm:border"
        size="3xl"
      >
        <div className="flex h-dvh flex-col sm:h-auto sm:max-h-[min(900px,92dvh)]">
          <DialogHeader className="shrink-0 px-4 pt-4 sm:px-6 sm:pt-6">
            <DialogTitle className="truncate text-base sm:text-lg">{fileName}</DialogTitle>
            <DialogDescription className="truncate text-xs sm:text-sm">{image.storagePath}</DialogDescription>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-2 sm:gap-4 sm:px-6">
            <div className="flex items-center justify-center rounded-xl border bg-muted">
              <img
                src={image.publicUrl}
                alt=""
                loading="lazy"
                decoding="async"
                className="max-h-(--viewer-img-h) w-auto max-w-full rounded-xl object-contain sm:max-h-(--viewer-img-h-sm) lg:max-h-[60vh]"
                style={viewerImageStyle}
              />
            </div>

            <dl className="grid grid-cols-2 gap-2 sm:gap-3">
              <MetaField label={t('admin.images.detail.dimensions')}>
                {image.width}
                {UI_SYMBOLS.dimensionSeparator}
                {image.height}
              </MetaField>
              <MetaField label={t('admin.images.detail.bytes')}>{formatBytes(image.byteSize, { locale })}</MetaField>
              <MetaField label={t('admin.images.detail.mime')}>{image.mimeType}</MetaField>
              <MetaField label={t('admin.images.detail.uploader')}>{image.uploaderName ?? '—'}</MetaField>
              <MetaField label={t('admin.images.detail.created')}>
                {formatIsoDateTimeSafe(image.createdAt, { locale, timeZone })}
              </MetaField>
              <MetaField label={t('admin.images.detail.updated')}>
                {formatIsoDateTimeSafe(image.updatedAt, { locale, timeZone })}
              </MetaField>
            </dl>

            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">{t('admin.images.detail.publicUrl')}</Label>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded border bg-muted px-2 py-1 font-mono text-xs">
                  {image.publicUrl}
                </code>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onCopyUrl(image)}
                    aria-label={t('admin.images.detail.copyAria')}
                  >
                    {copied ? <CheckIcon data-icon /> : <CopyIcon data-icon />}
                    <span className="hidden sm:inline">
                      {copied ? t('admin.images.detail.copied') : t('admin.images.detail.copy')}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    render={
                      <a
                        href={image.publicUrl}
                        target="_blank"
                        rel="nofollow noreferrer"
                        aria-label={t('admin.images.detail.openAria')}
                      >
                        <ExternalLinkIcon data-icon />
                        <span className="hidden sm:inline">{t('admin.images.detail.open')}</span>
                      </a>
                    }
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">{t('admin.images.detail.note')}</Label>
              {editingNote ? (
                <Input
                  ref={inputRef}
                  value={noteDraft}
                  maxLength={200}
                  disabled={isSavingNote}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  onBlur={commitNote}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      commitNote()
                    } else if (e.key === 'Escape') {
                      e.preventDefault()
                      cancelEdit()
                    }
                  }}
                  placeholder={t('admin.shared.upload.notePlaceholder')}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setNoteDraft(currentNote)
                    setEditingNote(true)
                  }}
                  className="cursor-text rounded border border-transparent px-2 py-1 text-left text-sm transition-colors outline-none hover:border-border-strong hover:bg-muted/50 focus-visible:border-border-strong focus-visible:bg-muted/50"
                  title={t('admin.images.detail.noteEditTitle')}
                >
                  {image.note || <span className="text-muted-foreground">{t('admin.images.detail.noteEmpty')}</span>}
                </button>
              )}
            </div>
          </div>

          <DialogFooter className="shrink-0 border-t px-4 py-3 sm:justify-between sm:px-6 sm:py-4">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => onDelete(image)}
              className="w-full sm:w-auto"
            >
              <Trash2Icon data-icon /> {t('common.action.delete')}
            </Button>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onRecalculateThumbhash(image)}
                disabled={isRecalculatingThumbhash}
                className="w-full sm:w-auto"
              >
                <RefreshCwIcon data-icon className={cn(isRecalculatingThumbhash && 'animate-spin')} />{' '}
                {isRecalculatingThumbhash
                  ? t('admin.images.detail.recalculating')
                  : t('admin.images.detail.recalculate')}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={onClose} className="w-full sm:w-auto">
                <XIcon data-icon /> {t('common.action.close')}
              </Button>
            </div>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function MetaField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}
