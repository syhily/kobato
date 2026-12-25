import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { UploadState } from '@kobato/sdk/browser/resumable-upload'
import type { StoredUploadRecord } from '@kobato/sdk/browser/resumable-upload-model'

import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { CheckIcon, Loader2Icon } from 'lucide-react'

import { UploadStatus, type UploadStatusActions } from '@/ui/design/components/upload-status'

export type RestoreStep = 'uploading' | 'decrypting' | 'extracting' | 'switching' | 'restarting'

const STEP_ORDER: RestoreStep[] = ['uploading', 'decrypting', 'extracting', 'switching', 'restarting']

const STEP_LABELS: Record<RestoreStep, UiMessageId> = {
  uploading: 'admin.settings.backup.progress.uploading',
  decrypting: 'admin.settings.backup.progress.decrypting',
  extracting: 'admin.settings.backup.progress.extracting',
  switching: 'admin.settings.backup.progress.switching',
  restarting: 'admin.settings.backup.progress.restarting',
}

export interface RestoreUploadPanel {
  state: UploadState | null
  pending?: readonly StoredUploadRecord[]
  actions: UploadStatusActions
}

interface RestoreProgressPanelProps {
  current: RestoreStep
  percent: number | null
  hasDecrypt: boolean
  upload?: RestoreUploadPanel
}

export function RestoreProgressPanel({ current, percent, hasDecrypt, upload }: RestoreProgressPanelProps) {
  const { t } = useI18n()
  const steps = STEP_ORDER.filter((step) => hasDecrypt || step !== 'decrypting')
  const currentIndex = steps.indexOf(current)
  const showUploadStatus = current === 'uploading' && upload !== undefined
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-muted/30 p-4">
      <span className="sr-only" role="status">
        {t(STEP_LABELS[current])}
      </span>
      {steps.map((step, index) => {
        const status = index < currentIndex ? 'done' : index === currentIndex ? 'active' : 'pending'
        const progressStyle: { [key: `--${string}`]: string | undefined } = {
          '--restore-progress': percent === null ? undefined : `${percent}%`,
        }
        return (
          <div key={step} className="flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  'flex size-5 shrink-0 items-center justify-center rounded-full border',
                  status === 'done' && 'border-status-success-border bg-status-success-bg text-status-success-fg',
                  status === 'active' && 'border-primary text-primary',
                  status === 'pending' && 'border-border text-muted-foreground',
                )}
              >
                {status === 'done' ? (
                  <CheckIcon size={12} />
                ) : status === 'active' ? (
                  <Loader2Icon size={12} className="animate-spin" />
                ) : (
                  <span className="size-1 rounded-full bg-current" />
                )}
              </span>
              <span className={cn('text-sm', status === 'pending' && 'text-muted-foreground')}>
                {t(STEP_LABELS[step])}
              </span>
              {status === 'active' && step === 'uploading' && showUploadStatus ? null : (
                <>
                  {status === 'active' && percent !== null && (
                    <span className="ml-auto flex items-center gap-2">
                      <span className="h-1.5 w-32 overflow-hidden rounded-full bg-muted">
                        <span
                          className="block h-full w-(--restore-progress) rounded-full bg-primary transition-all"
                          style={progressStyle}
                        />
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">{percent}%</span>
                    </span>
                  )}
                  {status === 'active' && percent === null && (
                    <span className="ml-auto text-xs text-muted-foreground">
                      {t('admin.settings.backup.progress.processing')}
                    </span>
                  )}
                </>
              )}
            </div>
            {step === 'uploading' && showUploadStatus ? (
              <UploadStatus actions={upload.actions} density="inline" pending={upload.pending} state={upload.state} />
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
