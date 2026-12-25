import { FONT_MAX_BYTES } from '@kobato/api/contracts/admin/fonts'
import { uploadFileFacts } from '@kobato/api/contracts/primitives'
import { orpc } from '@kobato/sdk/browser/client'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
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
import { useQueryClient } from '@tanstack/react-query'
import { CircleCheckIcon, UploadIcon } from 'lucide-react'
import { type ChangeEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { useRevalidator } from 'react-router'
import { toast } from 'sonner'

import { UploadStatus } from '@/ui/design/components/upload-status'
import { type FileUploadStatus, useFileUpload } from '@/ui/design/lib/use-file-upload'

type UploadPhase =
  | { kind: 'idle' }
  | { kind: 'input'; file: File; familyName: string }
  | { kind: 'running'; familyName: string }
  | { kind: 'success'; familyName: string }

const FONT_RESUME_KEY = 'font:package'

export function FontUploadButton() {
  const revalidator = useRevalidator()
  const queryClient = useQueryClient()
  const { t } = useI18n()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const familyInputRef = useRef<HTMLInputElement>(null)
  const uploadedFamilyRef = useRef('')
  const [phase, setPhase] = useState<UploadPhase>({ kind: 'idle' })

  const dialogOpen = phase.kind !== 'idle'

  const inputFamilyName = phase.kind === 'input' ? phase.familyName : ''
  const trimmedFamilyName = inputFamilyName.trim()

  const { upload, pending, status } = useFileUpload({
    kind: 'font',
    resumeKey: FONT_RESUME_KEY,
    create: (file, fields, signal) =>
      orpc.admin.uploads.create(
        { kind: 'font', familyName: fields.familyName, file: uploadFileFacts(file) },
        { signal },
      ),
    complete: (uploadId) => orpc.admin.fonts.upload({ uploadId }),
    t,
    fields: { familyName: trimmedFamilyName },
    accept: ['.ttf', '.otf'],
    maxBytes: FONT_MAX_BYTES,
    messages: {
      invalidType: { title: t('admin.fonts.upload.invalidType') },
      tooLarge: () => ({ title: t('admin.fonts.upload.tooLarge') }),
    },
    onStartOver: () => fileInputRef.current?.click(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: orpcQuery.admin.fonts.list.key() })
      void revalidator.revalidate()
      setPhase({ kind: 'success', familyName: uploadedFamilyRef.current })
    },
  })

  useEffect(() => {
    if (phase.kind === 'input') {
      const id = requestAnimationFrame(() => familyInputRef.current?.focus())
      return () => cancelAnimationFrame(id)
    }
  }, [phase.kind])

  const reset = () => {
    status.actions.cancel?.()
    setPhase({ kind: 'idle' })
  }

  const startUpload = async (file: File) => {
    if (trimmedFamilyName === '') {
      toast.error(t('admin.fonts.upload.familyNameRequired'))
      return
    }
    uploadedFamilyRef.current = trimmedFamilyName
    setPhase({ kind: 'running', familyName: inputFamilyName })
    await upload(file)
  }

  const onFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (f) {
      setPhase({
        kind: 'input',
        file: f,
        familyName: f.name.replace(/\.(ttf|otf)$/i, ''),
      })
    }
    e.target.value = ''
  }

  const busy = phase.kind === 'running' && pending

  return (
    <>
      <input ref={fileInputRef} type="file" accept=".ttf,.otf" hidden onChange={onFileSelected} />
      <Button type="button" size="sm" onClick={() => fileInputRef.current?.click()}>
        <UploadIcon data-icon />
        {t('admin.fonts.upload.button')}
      </Button>

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open && !busy) {
            reset()
          }
        }}
      >
        <DialogContent size="sm" showCloseButton={!busy}>
          {phase.kind === 'input' && (
            <UploadInputPhase
              familyName={phase.familyName}
              fileName={phase.file.name}
              familyInputRef={familyInputRef}
              onFamilyNameChange={(name) => setPhase({ ...phase, familyName: name })}
              onCancel={reset}
              onUpload={() => {
                void startUpload(phase.file)
              }}
              pendingRows={<UploadStatus {...status} density="dialog" state={null} />}
            />
          )}
          {phase.kind === 'running' && <UploadRunningPhase familyName={phase.familyName} status={status} />}
          {phase.kind === 'success' && <UploadSuccessPhase familyName={phase.familyName} onClose={reset} />}
        </DialogContent>
      </Dialog>
    </>
  )
}

function UploadInputPhase({
  familyName,
  fileName,
  familyInputRef,
  onFamilyNameChange,
  onCancel,
  onUpload,
  pendingRows,
}: {
  familyName: string
  fileName: string
  familyInputRef: RefObject<HTMLInputElement | null>
  onFamilyNameChange: (name: string) => void
  onCancel: () => void
  onUpload: () => void
  pendingRows: ReactNode
}) {
  const { t } = useI18n()
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('admin.fonts.upload.inputTitle')}</DialogTitle>
        <DialogDescription>{t('admin.fonts.upload.inputDescription', { file: fileName })}</DialogDescription>
      </DialogHeader>
      <Input
        ref={familyInputRef}
        value={familyName}
        onChange={(e) => onFamilyNameChange(e.target.value)}
        placeholder={t('admin.fonts.upload.familyPlaceholder')}
        maxLength={100}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            onUpload()
          }
        }}
      />
      {pendingRows}
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          {t('common.action.cancel')}
        </Button>
        <Button onClick={onUpload} disabled={familyName.trim() === ''}>
          {t('admin.shared.upload.submit')}
        </Button>
      </DialogFooter>
    </>
  )
}

function UploadRunningPhase({ familyName, status }: { familyName: string; status: FileUploadStatus }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col gap-4 py-4">
      <div className="w-full rounded-md border bg-muted/50 px-3 py-2 text-sm">
        <p>
          <span className="text-muted-foreground">{t('admin.fonts.upload.familyLabel')}</span>
          {familyName}
        </p>
      </div>
      <UploadStatus {...status} density="dialog" />
    </div>
  )
}

function UploadSuccessPhase({ familyName, onClose }: { familyName: string; onClose: () => void }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col items-center gap-4 py-4">
      <CircleCheckIcon className="size-10 text-status-success-fg" />
      <div className="text-center">
        <p className="font-semibold">{t('admin.fonts.upload.success')}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('admin.fonts.upload.successBody', { name: familyName })}
        </p>
      </div>
      <DialogFooter className="w-full">
        <Button className="w-full" onClick={onClose}>
          {t('common.action.close')}
        </Button>
      </DialogFooter>
    </div>
  )
}
