import { formatBytes } from '@kobato/api/floor/settings/format'
import { useI18n } from '@kobato/sdk/document/I18nProvider'

export interface UploadProgressProps {
  percent: number | null
  sentBytes: number
  totalBytes: number
  bytesPerSecond: number | null
  label?: string
}

export function UploadProgress({ percent, sentBytes, totalBytes, bytesPerSecond, label }: UploadProgressProps) {
  const { locale, t } = useI18n()
  return (
    <div className="flex min-w-0 flex-col gap-1" data-slot="upload-progress">
      <progress aria-label={label} className="w-full accent-primary" max={100} value={percent ?? undefined} />
      <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
        <span>
          {formatBytes(sentBytes, { locale })} / {formatBytes(totalBytes, { locale })}
        </span>
        {bytesPerSecond === null ? null : (
          <span>{t('admin.upload.label.speed', { speed: formatBytes(bytesPerSecond, { locale }) })}</span>
        )}
      </p>
    </div>
  )
}
