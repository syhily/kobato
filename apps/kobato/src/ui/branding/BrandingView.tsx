import type { AssetsLoaderShape, BrandingSlotStatus } from '@kobato/api/floor/settings/sections/assets'

import { uploadFileFacts } from '@kobato/api/contracts/primitives'
import { formatNumber } from '@kobato/api/floor/settings/format'
import { orpc } from '@kobato/sdk/browser/client'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { toastApiError } from '@kobato/sdk/document/toast-api-error'
import { Button } from '@kobato/sdk/document/ui/button'
import { Card, CardContent } from '@kobato/sdk/document/ui/card'
import { useCallback, useRef, useState } from 'react'
import { useRevalidator } from 'react-router'
import { toast } from 'sonner'

import { type SlotGroup, type SlotMeta, SLOT_GROUPS } from '@/ui/branding/branding-slot-groups'
import { AdminListPage } from '@/ui/design/components/list/AdminListPage'
import { UploadStatus } from '@/ui/design/components/upload-status'
import { useFileUpload } from '@/ui/design/lib/use-file-upload'

interface BrandingViewProps {
  branding: AssetsLoaderShape['branding'] | null
}

export function BrandingView({ branding }: BrandingViewProps) {
  const { t } = useI18n()
  return (
    <AdminListPage>
      <AdminListPage.Header title={t('admin.branding.title')} description={t('admin.branding.description')} />

      <div className="flex flex-col gap-8">
        {SLOT_GROUPS.map((group) => (
          <SlotGroupCard key={group.titleId} group={group} branding={branding} />
        ))}
      </div>
    </AdminListPage>
  )
}

function SlotGroupCard({ group, branding }: { group: SlotGroup; branding: AssetsLoaderShape['branding'] | null }) {
  const { t } = useI18n()
  return (
    <section>
      <header className="mb-3">
        <h2 className="text-lg font-semibold tracking-tight">{t(group.titleId)}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t(group.descriptionId)}</p>
      </header>
      <Card>
        <CardContent className="divide-y divide-border p-0">
          {group.slots.map((meta) => (
            <SlotRow key={meta.slot} meta={meta} status={branding?.[meta.slot] ?? { etag: '' }} />
          ))}
        </CardContent>
      </Card>
    </section>
  )
}

function SlotRow({ meta, status }: { meta: SlotMeta; status: BrandingSlotStatus }) {
  const revalidator = useRevalidator()
  const { locale, t } = useI18n()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [clearing, setClearing] = useState(false)

  const configured = status.etag !== ''
  const previewUrl = configured ? `${meta.publicPath}?v=${status.etag}` : meta.publicPath

  const {
    upload,
    pending,
    status: uploadStatus,
  } = useFileUpload({
    kind: 'branding',
    resumeKey: `branding:${meta.slot}`,
    create: (file, fields, signal) =>
      orpc.admin.uploads.create({ kind: 'branding', slot: fields.slot, file: uploadFileFacts(file) }, { signal }),
    complete: (uploadId) => orpc.admin.branding.upload({ uploadId }),
    t,
    fields: { slot: meta.slot },
    accept: [meta.accept],
    maxBytes: meta.maxBytes,
    messages: {
      invalidType: {
        title: t('admin.toast.invalidFileType'),
        description: t('admin.branding.invalidTypeDescription', { accept: meta.accept }),
      },
      tooLarge: (file) => ({
        title: t('admin.branding.tooLargeTitle', {
          size: formatNumber(file.size / 1024, {
            locale,
            style: 'unit',
            unit: 'kilobyte',
            unitDisplay: 'short',
            maximumFractionDigits: 0,
          }),
        }),
        description: t('admin.branding.tooLargeDescription', {
          label: t(meta.labelId),
          limit: formatNumber(meta.maxBytes / 1024, {
            locale,
            style: 'unit',
            unit: 'kilobyte',
            unitDisplay: 'short',
            maximumFractionDigits: 0,
          }),
        }),
      }),
      success: t('admin.branding.uploaded', { label: t(meta.labelId) }),
    },
    onStartOver: () => fileInputRef.current?.click(),
    onSuccess: () => revalidator.revalidate(),
  })

  const handleClear = useCallback(async () => {
    setClearing(true)
    try {
      await orpc.admin.branding.clear({ slot: meta.slot })
      toast.success(t('admin.branding.cleared', { label: t(meta.labelId) }))
      await revalidator.revalidate()
    } catch (err) {
      toastApiError(err, 'admin.toast.clearFailed', t)
    }
    setClearing(false)
  }, [meta, revalidator, t])

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div
          className={cn(
            'flex shrink-0 items-center justify-center rounded border p-2 sm:size-24',
            meta.darkPreview ? 'border-border-strong bg-surface-secondary' : 'bg-muted/40',
          )}
        >
          <img src={previewUrl} alt={t(meta.labelId)} loading="lazy" className="max-h-20 max-w-full object-contain" />
        </div>

        <div className="flex flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="text-sm font-semibold">{t(meta.labelId)}</h3>
            <code className="text-xs text-muted-foreground">{meta.publicPath}</code>
            <span className={cn('text-xs', configured ? 'text-status-success-fg' : 'text-muted-foreground')}>
              {configured ? t('admin.branding.customized') : t('admin.branding.default')}
            </span>
          </div>
          <p className="text-sm text-foreground/90">{t(meta.purposeId)}</p>
          <p className="text-xs text-muted-foreground">{t(meta.specId)}</p>
        </div>

        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:w-44">
          <input
            ref={fileInputRef}
            type="file"
            accept={meta.accept}
            aria-label={t('admin.branding.chooseAria', { label: t(meta.labelId) })}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) {
                void upload(f)
              }
              e.target.value = ''
            }}
          />
          <Button
            type="button"
            variant="default"
            disabled={pending || clearing}
            onClick={() => fileInputRef.current?.click()}
          >
            {pending
              ? t('admin.shared.upload.uploading')
              : configured
                ? t('admin.branding.replace')
                : t('admin.shared.upload.submit')}
          </Button>
          {configured ? (
            <Button type="button" variant="outline" disabled={pending || clearing} onClick={() => void handleClear()}>
              {clearing ? t('admin.branding.clearing') : t('admin.branding.clear')}
            </Button>
          ) : null}
        </div>
      </div>
      <UploadStatus {...uploadStatus} density="inline" />
    </div>
  )
}
