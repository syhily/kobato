import type { AdminImageDto, UploadKind } from '@kobato/api/contracts/admin/images'

import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { Label } from '@kobato/sdk/document/ui/label'
import { ImageOffIcon, XIcon } from 'lucide-react'
import { useState } from 'react'

import { UploadImageDialog } from '@/ui/design/components/image-edit/UploadImageDialog'
import { useErroredSrc } from '@/ui/design/lib/use-errored-src'

export interface CoverInputRowProps {
  label: string
  htmlFor: string
  description?: string
  value: string
  onChange: (value: string) => void
  uploadKind: UploadKind | null
  fallbackSrc?: string
  thumbnailClassName?: string
  thumbnail?: 'default' | 'tall' | 'banner' | 'og'
  objectFit?: 'cover' | 'contain'
}

const THUMBNAIL_CLASSES = {
  default: 'h-24 w-full',
  tall: 'h-40 w-full',
  banner: 'aspect-3/1 w-full',
  og: 'aspect-og w-full',
} as const

export function CoverInputRow({
  label,
  htmlFor,
  description,
  value,
  onChange,
  uploadKind,
  fallbackSrc,
  thumbnailClassName,
  thumbnail = 'default',
  objectFit = 'cover',
}: CoverInputRowProps) {
  const { t } = useI18n()
  const [uploadOpen, setUploadOpen] = useState(false)

  const hasValue = value !== ''
  const previewSrc = hasValue ? value : (fallbackSrc ?? null)
  const [previewBroken, markPreviewErrored] = useErroredSrc(previewSrc)

  const onUploaded = (image: AdminImageDto) => {
    onChange(image.publicUrl)
    setUploadOpen(false)
  }

  const uploadDisabled = uploadKind === null
  const uploadTitle = uploadKind === null ? t('admin.shared.cover.uploadDisabled') : undefined

  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <Label htmlFor={htmlFor}>{label}</Label>
        {hasValue ? (
          <Button
            variant="ghost"
            size="icon"
            type="button"
            title={t('admin.shared.cover.clear')}
            aria-label={t('admin.shared.cover.clearLabel', { label })}
            onClick={() => onChange('')}
          >
            <XIcon />
          </Button>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={uploadDisabled}
          onClick={() => setUploadOpen(true)}
          className={cn(
            'flex items-center justify-center overflow-hidden rounded border bg-muted',
            thumbnailClassName ?? THUMBNAIL_CLASSES[thumbnail],
            uploadDisabled
              ? 'cursor-not-allowed opacity-60'
              : 'cursor-pointer hover:border-primary hover:ring-2 hover:ring-primary/30',
          )}
          title={uploadTitle ?? (value === '' ? t('admin.shared.cover.upload') : t('admin.shared.cover.replace'))}
        >
          {previewSrc !== null && !previewBroken ? (
            <img
              src={previewSrc}
              alt={hasValue ? label : t('admin.shared.cover.preview', { label })}
              loading="lazy"
              decoding="async"
              className={cn('size-full', objectFit === 'contain' ? 'object-contain' : 'object-cover')}
              onError={markPreviewErrored}
            />
          ) : (
            <ImageOffIcon className="size-4 text-muted-foreground" />
          )}
        </button>
      </div>

      {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}

      {uploadKind !== null && (
        <UploadImageDialog
          open={uploadOpen}
          kind={uploadKind}
          onClose={() => setUploadOpen(false)}
          onUploaded={onUploaded}
        />
      )}
    </div>
  )
}
