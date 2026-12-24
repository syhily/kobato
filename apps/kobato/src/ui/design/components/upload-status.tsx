import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { UploadPhase, UploadState } from '@kobato/sdk/browser/resumable-upload'
import type { StoredUploadRecord } from '@kobato/sdk/browser/resumable-upload-model'

import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button, type ButtonProps } from '@kobato/sdk/document/ui/button'

import { UploadProgress } from '@/ui/design/components/upload-progress'
import { useRetryCountdown } from '@/ui/design/lib/use-retry-countdown'

export interface UploadStatusActions {
  pause?: () => void
  resume?: () => void
  cancel?: () => void
  retry?: () => void
  discard?: (record: StoredUploadRecord) => void
}

export interface UploadStatusProps {
  state: UploadState | null
  pending?: readonly StoredUploadRecord[]
  actions: UploadStatusActions
  density: 'inline' | 'dialog'
}

const PHASE_LABELS = {
  preparing: 'admin.upload.phase.preparing',
  uploading: 'admin.upload.phase.uploading',
  paused: 'admin.upload.phase.paused',
  processing: 'admin.upload.phase.processing',
  success: 'admin.upload.phase.success',
  cancelled: 'admin.upload.phase.cancelled',
  error: 'admin.upload.phase.error',
} satisfies Record<Exclude<UploadState['phase'], 'idle' | 'retrying'>, UiMessageId>

interface RunAction {
  id: string
  label: UiMessageId
  variant: ButtonProps['variant']
  run: () => void
}

type UploadActionKind = 'pause' | 'resume' | 'retry' | 'start-over' | 'cancel'

interface ActionDef {
  id: string
  label: UiMessageId
  variant: ButtonProps['variant']
  pick: (actions: UploadStatusActions) => (() => void) | undefined
}

const ACTION_DEFS: Record<UploadActionKind, ActionDef> = {
  pause: { id: 'pause', label: 'admin.upload.action.pause', pick: (actions) => actions.pause, variant: 'outline' },
  resume: { id: 'resume', label: 'admin.upload.action.resume', pick: (actions) => actions.resume, variant: 'outline' },
  retry: { id: 'retry', label: 'common.action.retry', pick: (actions) => actions.retry, variant: 'outline' },
  'start-over': {
    id: 'start-over',
    label: 'admin.upload.action.startOver',
    pick: (actions) => actions.retry,
    variant: 'outline',
  },
  cancel: { id: 'cancel', label: 'common.action.cancel', pick: (actions) => actions.cancel, variant: 'ghost' },
}

type BarMode = 'empty' | 'total' | 'complete' | 'live'

interface PhaseRow {
  bar: BarMode
  actions: readonly UploadActionKind[] | ((state: UploadState) => readonly UploadActionKind[])
  hint: boolean | ((state: UploadState) => boolean)
  speed: boolean
}

const PHASE_ROWS: Record<UploadPhase, PhaseRow> = {
  idle: { bar: 'empty', actions: [], hint: false, speed: false },
  preparing: { bar: 'empty', actions: ['cancel'], hint: false, speed: false },
  uploading: { bar: 'live', actions: ['pause', 'cancel'], hint: false, speed: true },
  retrying: { bar: 'live', actions: ['pause', 'cancel'], hint: false, speed: false },
  paused: { bar: 'live', actions: ['resume', 'cancel'], hint: true, speed: false },
  processing: { bar: 'total', actions: [], hint: false, speed: false },
  success: { bar: 'complete', actions: [], hint: false, speed: false },
  error: {
    bar: 'live',
    actions: (state): readonly UploadActionKind[] => {
      const error = state.error
      if (error === null) {
        return ['start-over']
      }
      if (error.authRequired) {
        return ['resume']
      }
      return error.resumable ? ['retry', 'cancel'] : ['start-over']
    },
    hint: (state) => state.error?.resumable === true,
    speed: false,
  },
  cancelled: { bar: 'live', actions: [], hint: false, speed: false },
}

const DENSITY_STYLES: Record<UploadStatusProps['density'], { buttonSize: ButtonProps['size']; layout: string }> = {
  inline: { buttonSize: 'sm', layout: 'gap-2' },
  dialog: { buttonSize: 'default', layout: 'gap-4' },
}

function barInputFor(state: UploadState): { percent: number | null; sentBytes: number } {
  switch (PHASE_ROWS[state.phase].bar) {
    case 'empty':
      return { percent: null, sentBytes: 0 }
    case 'total':
      return { percent: null, sentBytes: state.totalBytes }
    case 'complete':
      return { percent: 100, sentBytes: state.totalBytes }
    case 'live':
      return { percent: state.percent, sentBytes: state.sentBytes }
  }
}

function hintFor(state: UploadState): UiMessageId | null {
  const hint = PHASE_ROWS[state.phase].hint
  const mayShow = typeof hint === 'function' ? hint(state) : hint
  if (!mayShow) {
    return null
  }
  return state.reloadResumable ? 'admin.upload.reselect' : 'admin.upload.reloadUnavailable'
}

function runActionsFor(state: UploadState, actions: UploadStatusActions): RunAction[] {
  const configured = PHASE_ROWS[state.phase].actions
  const kinds = typeof configured === 'function' ? configured(state) : configured
  const list: RunAction[] = []
  for (const kind of kinds) {
    const def = ACTION_DEFS[kind]
    const run = def.pick(actions)
    if (run !== undefined) {
      list.push({ id: def.id, label: def.label, variant: def.variant, run })
    }
  }
  return list
}

function RetryingCountdown({ retryAt }: { retryAt: number | null }) {
  const { t } = useI18n()
  const seconds = useRetryCountdown(retryAt)
  return (
    <span className="shrink-0 text-xs text-muted-foreground">
      {t('admin.upload.phase.retrying', { seconds: seconds ?? 0 })}
    </span>
  )
}

export function UploadStatus({ state, pending, actions, density }: UploadStatusProps) {
  const { t } = useI18n()
  const densityStyle = DENSITY_STYLES[density]

  if (state === null && (pending === undefined || pending.length === 0)) {
    return null
  }

  const isRetrying = state?.phase === 'retrying'
  const phaseLabel =
    state === null || state.phase === 'idle' || state.phase === 'retrying' ? null : t(PHASE_LABELS[state.phase])
  const errorText =
    state?.phase === 'error' && state.error !== null
      ? state.error.authRequired
        ? t('admin.upload.authRequired')
        : state.error.message
      : null
  const liveText = phaseLabel === null ? '' : errorText === null ? phaseLabel : `${phaseLabel} ${errorText}`
  const hint = state === null ? null : hintFor(state)
  const runActions = state === null ? [] : runActionsFor(state, actions)
  const bar = state === null ? null : barInputFor(state)
  const bytesPerSecond = state === null || !PHASE_ROWS[state.phase].speed ? null : state.bytesPerSecond

  return (
    <div
      className={cn('flex min-w-0 flex-col text-sm', densityStyle.layout)}
      data-density={density}
      data-slot="upload-status"
    >
      {pending === undefined || pending.length === 0
        ? null
        : pending.map((record) => {
            const size = record.fileFacts.size
            const percent = size > 0 ? Math.floor((record.sentBytes / size) * 100) : 0
            return (
              <div className="flex min-w-0 items-center gap-3" data-slot="upload-pending-row" key={record.ticket.id}>
                <p className="min-w-0 flex-1 truncate">
                  {t('admin.upload.resumeAvailable', { fileName: record.fileFacts.name, percent })}
                </p>
                {actions.discard === undefined ? null : (
                  <Button
                    onClick={() => {
                      actions.discard?.(record)
                    }}
                    size={densityStyle.buttonSize}
                    type="button"
                    variant="ghost"
                  >
                    {t('admin.upload.action.discard')}
                  </Button>
                )}
              </div>
            )
          })}
      {state === null ? null : (
        <>
          <div className="flex min-w-0 items-baseline justify-between gap-x-3">
            <span className="min-w-0 truncate font-medium">{state.fileName}</span>
            {isRetrying ? (
              <RetryingCountdown key={state?.retryAt ?? 'waiting'} retryAt={state?.retryAt ?? null} />
            ) : null}
            <p
              aria-live="polite"
              className="shrink-0 text-xs text-muted-foreground"
              data-slot="upload-status-live"
              role="status"
            >
              {liveText}
            </p>
          </div>
          {bar === null ? null : (
            <UploadProgress
              bytesPerSecond={bytesPerSecond}
              label={state.fileName}
              percent={bar.percent}
              sentBytes={bar.sentBytes}
              totalBytes={state.totalBytes}
            />
          )}
          {hint === null ? null : <p className="text-xs text-muted-foreground">{t(hint)}</p>}
          {runActions.length === 0 ? null : (
            <div className="flex flex-wrap gap-2">
              {runActions.map((action) => (
                <Button
                  key={action.id}
                  onClick={action.run}
                  size={densityStyle.buttonSize}
                  type="button"
                  variant={action.variant}
                >
                  {t(action.label)}
                </Button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
