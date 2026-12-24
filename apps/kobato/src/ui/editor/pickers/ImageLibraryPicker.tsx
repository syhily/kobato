import type { AdminImageDto } from '@kobato/api/contracts/admin/images'

import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@kobato/sdk/document/ui/dialog'
import { Input } from '@kobato/sdk/document/ui/input'
import { UI_SYMBOLS } from '@kobato/sdk/ui-symbols'
import { useQuery } from '@tanstack/react-query'
import { ImageIcon, SearchIcon, UploadIcon } from 'lucide-react'
import { type ReactNode, isValidElement, useState } from 'react'

import { UploadImageDialog } from '@/ui/design/components/image-edit/UploadImageDialog'
export interface ImageLibraryPickerProps {
  trigger?: ReactNode
  onPick: (image: AdminImageDto) => void
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function ImageLibraryPicker({ trigger, onPick, open: openProp, onOpenChange }: ImageLibraryPickerProps) {
  const { t } = useI18n()
  const [openInternal, setOpenInternal] = useState(false)
  const open = openProp ?? openInternal
  const setOpen = (next: boolean) => {
    if (openProp === undefined) {
      setOpenInternal(next)
    }
    onOpenChange?.(next)
  }
  const [q, setQ] = useState('')
  const [uploadOpen, setUploadOpen] = useState(false)

  const listQuery = useQuery(
    orpcQuery.admin.images.list.queryOptions({
      input: { kind: 'generic', limit: 60, q: q.trim() === '' ? undefined : q.trim() },
      enabled: open,
    }),
  )

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        {openProp === undefined ? (
          <DialogTrigger
            render={
              trigger !== undefined && isValidElement(trigger) ? (
                trigger
              ) : (
                <Button variant="outline" type="button">
                  <ImageIcon /> {t('admin.editor.imagePicker.choose')}
                </Button>
              )
            }
          />
        ) : null}
        <DialogContent height="viewport" width="3xl">
          <DialogHeader>
            <DialogTitle>{t('admin.editor.imagePicker.title')}</DialogTitle>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
            <div className="w-full max-w-md min-w-0">
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('admin.editor.imagePicker.search')}
              />
            </div>
            <div className="ml-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setOpen(false)
                  setUploadOpen(true)
                }}
              >
                <UploadIcon /> {t('admin.images.upload')}
              </Button>
            </div>
          </div>
          <div className="max-h-dialog-max-h-sm overflow-y-auto">
            {listQuery.isPending ? (
              <div className="p-8 text-center text-sm text-muted-foreground">{t('common.state.loading')}</div>
            ) : listQuery.data?.images.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">{t('admin.editor.imagePicker.empty')}</div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {listQuery.data?.images.map((image: AdminImageDto) => (
                  <ImageTile
                    key={image.id}
                    image={image}
                    onClick={() => {
                      onPick(image)
                      setOpen(false)
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <UploadImageDialog
        open={uploadOpen}
        kind={{ kind: 'generic' }}
        onClose={() => setUploadOpen(false)}
        onUploaded={(image) => {
          setUploadOpen(false)
          onPick(image)
        }}
      />
    </>
  )
}

interface ImageTileProps {
  image: AdminImageDto
  onClick: () => void
}

function ImageTile({ image, onClick }: ImageTileProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group relative aspect-square overflow-hidden rounded-xl border bg-muted/30',
        'transition hover:ring-2 hover:ring-primary',
      )}
      title={image.storagePath}
    >
      <img
        src={image.publicUrl}
        alt={image.note ?? image.storagePath}
        loading="lazy"
        decoding="async"
        className="size-full object-cover"
      />
      <span className="pointer-events-none absolute right-1 bottom-1 rounded bg-black/60 px-1.5 py-0.5 text-badge text-white opacity-0 transition group-hover:opacity-100">
        {image.width}
        {UI_SYMBOLS.dimensionSeparator}
        {image.height}
      </span>
    </button>
  )
}
