import type { AdminImageDto, UploadKind } from '@kobato/api/contracts/admin/images'

import { uploadFileFacts } from '@kobato/api/contracts/primitives'
import { formatBytes } from '@kobato/api/floor/settings/format'
import { orpc } from '@kobato/sdk/browser/client'
import { type I18nValue, useI18n } from '@kobato/sdk/document/I18nProvider'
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
import { RotateCwIcon, SaveIcon, UploadIcon, XIcon } from 'lucide-react'
import {
  type SubmitEventHandler,
  type ChangeEvent,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import type { LockedAspect } from '@/ui/design/components/image-edit/ImageEditorCanvas'

import { UploadStatus } from '@/ui/design/components/upload-status'
import { useFileUpload } from '@/ui/design/lib/use-file-upload'
const ImageEditorCanvas = lazy(() =>
  import('@/ui/design/components/image-edit/ImageEditorCanvas').then((m) => ({
    default: m.ImageEditorCanvas,
  })),
)

interface UploadImageDialogProps {
  open: boolean
  kind: UploadKind
  onClose: () => void
  onUploaded: (image: AdminImageDto) => void
  initialFile?: File
}

const LOCKED_ASPECT: LockedAspect = { width: 1280, height: 425 }

function metadataFor(kind: UploadKind, note: string | undefined) {
  switch (kind.kind) {
    case 'category':
      return { kind: 'category' as const, slug: kind.slug, ...(note === undefined ? {} : { note }) }
    case 'friend':
      return { kind: 'friend' as const, host: kind.host, ...(note === undefined ? {} : { note }) }
    case 'generic':
      return { kind: 'generic' as const, ...(note === undefined ? {} : { note }) }
  }
}

function resumeKeyFor(kind: UploadKind): string {
  switch (kind.kind) {
    case 'category':
      return `image:category:${kind.slug}`
    case 'friend':
      return `image:friend:${kind.host}`
    case 'generic':
      return 'image:generic'
  }
}

export function UploadImageDialog({ open, kind, onClose, onUploaded, initialFile }: UploadImageDialogProps) {
  const { locale, t } = useI18n()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [file, setFile] = useState<File | null>(null)
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0)
  const [jpegQuality, setJpegQuality] = useState<number>(82)
  const [note, setNote] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [cropWidth, setCropWidth] = useState<number | null>(null)
  const [targetWidth, setTargetWidth] = useState<number | null>(null)
  const [targetWidthDraft, setTargetWidthDraft] = useState<string>('')
  const encoderRef = useRef<(() => Promise<{ blob: Blob; width: number; height: number }>) | null>(null)
  const [isPending, setIsPending] = useState(false)
  const [lastOpen, setLastOpen] = useState<{ open: boolean; initialFile: File | undefined } | null>(null)

  const trimmedNote = note.trim()
  const metadataFields: Record<string, string> = {}
  if (kind.kind === 'category') {
    metadataFields.slug = kind.slug
  }
  if (kind.kind === 'friend') {
    metadataFields.host = kind.host
  }
  if (trimmedNote !== '') {
    metadataFields.note = trimmedNote
  }

  const { upload, status } = useFileUpload({
    kind: 'image',
    resumeKey: resumeKeyFor(kind),
    create: (file, fields, signal) =>
      orpc.admin.uploads.create(
        { kind: 'image', metadata: metadataFor(kind, fields.note), file: uploadFileFacts(file) },
        { signal },
      ),
    complete: (uploadId) => orpc.admin.images.upload({ uploadId }),
    t,
    fields: metadataFields,
    onStartOver: () => fileInputRef.current?.click(),
    onSuccess: (body) => onUploaded(body.image),
  })
  if (lastOpen === null || lastOpen.open !== open || lastOpen.initialFile !== initialFile) {
    setLastOpen({ open, initialFile })
    if (open) {
      setFile(initialFile ?? null)
      setRotation(0)
      setJpegQuality(82)
      setNote('')
      setErrorMessage(null)
      setCropWidth(null)
      setTargetWidth(null)
      setTargetWidthDraft('')
      setIsPending(false)
    }
  }
  useEffect(() => {
    if (!open) {
      encoderRef.current = null
    }
  }, [open])

  const onSelectFile = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.files?.[0] ?? null
    if (next === null) {
      return
    }
    setFile(next)
    setRotation(0)
    setErrorMessage(null)
  }, [])

  const handleEncoderReady = useCallback((encoder: () => Promise<{ blob: Blob; width: number; height: number }>) => {
    encoderRef.current = encoder
  }, [])

  const handleCropChange = useCallback((nextCropWidth: number, _nextCropHeight: number) => {
    const rounded = Math.max(1, Math.round(nextCropWidth))
    setCropWidth(rounded)
    setTargetWidth((prev) => (prev !== null && prev > rounded ? rounded : prev))
  }, [])

  const commitTargetWidth = useCallback(
    (raw: string) => {
      const trimmed = raw.trim()
      if (trimmed === '') {
        setTargetWidth(null)
        setTargetWidthDraft('')
        return
      }
      const parsed = Number.parseInt(trimmed, 10)
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setTargetWidth(null)
        setTargetWidthDraft('')
        return
      }
      const cap = cropWidth ?? parsed
      const clamped = Math.min(parsed, cap)
      setTargetWidth(clamped)
      setTargetWidthDraft(String(clamped))
    },
    [cropWidth],
  )

  const performUpload = useCallback(async () => {
    if (file === null) {
      setErrorMessage(t('admin.shared.upload.selectFirst'))
      return
    }
    if (encoderRef.current === null) {
      setErrorMessage(t('admin.shared.upload.notReady'))
      return
    }
    setErrorMessage(null)
    setIsPending(true)
    try {
      const encoded = await encoderRef.current()
      const uploadFile = new File([encoded.blob], file.name, {
        type: encoded.blob.type,
        lastModified: file.lastModified,
      })
      await upload(uploadFile)
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : t('admin.toast.uploadFailed'))
    } finally {
      setIsPending(false)
    }
  }, [file, t, upload])

  const onSubmit: SubmitEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault()
    void performUpload()
  }

  const lockedAspect = kind.kind === 'generic' ? undefined : LOCKED_ASPECT

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !isPending && onClose()}>
      <DialogContent size="3xl" className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{titleFor(kind, t)}</DialogTitle>
            <DialogDescription>{t('admin.shared.upload.description')}</DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
            {file === null ? (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8">
                <UploadIcon className="size-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">{t('admin.shared.upload.selectHint')}</p>
                <Button type="button" onClick={() => fileInputRef.current?.click()}>
                  <UploadIcon data-icon /> {t('admin.shared.upload.selectImage')}
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  aria-label={t('admin.shared.upload.selectFileAria')}
                  onChange={onSelectFile}
                />
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <span className="text-sm font-medium">{file.name}</span>
                    <span className="text-xs text-muted-foreground">{formatBytes(file.size, { locale })}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setRotation((prev) => {
                          const next = (prev + 90) % 360
                          if (next === 0 || next === 90 || next === 180 || next === 270) {
                            return next
                          }
                          return prev
                        })
                      }
                    >
                      <RotateCwIcon data-icon /> {t('admin.shared.upload.rotate')}
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                      <UploadIcon data-icon /> {t('admin.shared.upload.reselect')}
                    </Button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      hidden
                      aria-label={t('admin.shared.upload.selectFileAria')}
                      onChange={onSelectFile}
                    />
                  </div>
                </div>
                <Suspense
                  fallback={<p className="text-sm text-muted-foreground">{t('admin.shared.upload.editorLoading')}</p>}
                >
                  <ImageEditorCanvas
                    file={file}
                    rotation={rotation}
                    jpegQuality={jpegQuality}
                    locked={lockedAspect}
                    outputWidth={kind.kind === 'generic' && targetWidth !== null ? targetWidth : undefined}
                    onCropChange={handleCropChange}
                    onReady={handleEncoderReady}
                  />
                </Suspense>
                {kind.kind === 'generic' && cropWidth !== null ? (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="upload-target-width">
                      {t('admin.shared.upload.outputWidth', { max: cropWidth })}
                    </Label>
                    <Input
                      id="upload-target-width"
                      type="number"
                      min={1}
                      max={cropWidth}
                      step={1}
                      inputMode="numeric"
                      value={targetWidthDraft}
                      onChange={(event) => setTargetWidthDraft(event.target.value)}
                      onBlur={(event) => commitTargetWidth(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          if (event.target instanceof HTMLInputElement) {
                            commitTargetWidth(event.target.value)
                          }
                        }
                      }}
                      placeholder={t('admin.shared.upload.outputWidthPlaceholder', { width: cropWidth })}
                    />
                    <p className="text-xs text-muted-foreground">{t('admin.shared.upload.outputWidthHint')}</p>
                  </div>
                ) : null}
                <div className="flex flex-col gap-2">
                  <Label htmlFor="upload-quality">{t('admin.shared.upload.quality', { quality: jpegQuality })}</Label>
                  <input
                    id="upload-quality"
                    type="range"
                    min={50}
                    max={95}
                    step={1}
                    value={jpegQuality}
                    onChange={(event) => setJpegQuality(Number(event.target.value))}
                    className="w-full"
                    aria-label={t('admin.shared.upload.qualityAria')}
                  />
                  <p className="text-xs text-muted-foreground">{t('admin.shared.upload.qualityHint')}</p>
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="upload-note">{t('admin.shared.upload.note')}</Label>
                  <Input
                    id="upload-note"
                    type="text"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={200}
                    placeholder={t('admin.shared.upload.notePlaceholder')}
                  />
                </div>
              </>
            )}
            {errorMessage ? <p className="text-sm text-destructive">{errorMessage}</p> : null}
            <UploadStatus {...status} density="dialog" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              <XIcon data-icon /> {t('common.action.cancel')}
            </Button>
            <Button type="submit" disabled={isPending || file === null}>
              <SaveIcon data-icon /> {isPending ? t('admin.shared.upload.uploading') : t('admin.shared.upload.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function titleFor(kind: UploadKind, t: I18nValue['t']): string {
  switch (kind.kind) {
    case 'category':
      return t('admin.shared.upload.categoryTitle', { slug: kind.slug })
    case 'friend':
      return t('admin.shared.upload.friendTitle', { host: kind.host })
    case 'generic':
      return t('admin.shared.upload.genericTitle')
  }
}
