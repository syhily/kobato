import { isApiAccepted } from '@kobato/api/client/error'
import { uploadFileFacts } from '@kobato/api/contracts/primitives'
import { DEFAULT_LOCALE, type AppLocale } from '@kobato/api/floor/i18n/locales'
import { formatBytes } from '@kobato/api/floor/settings/format'
import { orpc } from '@kobato/sdk/browser/client'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@kobato/sdk/document/ui/dialog'
import { Label } from '@kobato/sdk/document/ui/label'
import { useDocumentCsrfToken } from '@kobato/sdk/document/use-document-csrf-token'
import { EyeIcon, EyeOffIcon, Loader2Icon } from 'lucide-react'
import { type ChangeEvent, type SyntheticEvent, useEffect, useRef, useState } from 'react'
import { Form, useNavigation } from 'react-router'

import { AuthInput } from '@/ui/design/components/AuthInput'
import { AuthSubmitButton } from '@/ui/design/components/AuthSubmitButton'
import { UploadStatus } from '@/ui/design/components/upload-status'
import { useFileUpload } from '@/ui/design/lib/use-file-upload'
import { waitForReady } from '@/ui/shared/wait-for-ready'

type InstallMode = 'install' | 'restore'

export function AdminInstallForm({ locale: selectedLocale = DEFAULT_LOCALE }: { locale?: AppLocale }) {
  const { locale, t } = useI18n()
  const navigation = useNavigation()
  const isSubmitting = navigation.state === 'submitting' && navigation.formMethod === 'POST'
  const [showPassword, setShowPassword] = useState(false)
  const csrfToken = useDocumentCsrfToken()

  const [mode, setMode] = useState<InstallMode>('install')
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [waitingForRestart, setWaitingForRestart] = useState(false)
  const [waitStatus, setWaitStatus] = useState<'polling' | 'timeout'>('polling')
  const pollAbortRef = useRef<AbortController | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const {
    upload: uploadRestore,
    pending: isRestoring,
    status,
  } = useFileUpload({
    kind: 'setupBackup',
    scope: 'account-setup',
    resumeKey: 'setup:restore',
    create: (file, _fields, signal) =>
      orpc.account.setup.uploads.create({ kind: 'setupBackup', file: uploadFileFacts(file) }, { signal }),
    complete: (uploadId, fields) => orpc.account.setup.restore({ uploadId, password: fields.password }),
    t,
    onStartOver: () => fileInputRef.current?.click(),
    onError: setRestoreError,
    onSuccess: (body) => {
      if (isApiAccepted(body)) {
        setWaitingForRestart(true)
        setWaitStatus('polling')
        pollAbortRef.current = new AbortController()
        void pollReady(pollAbortRef.current.signal)
      }
    },
  })

  useEffect(() => {
    return () => {
      pollAbortRef.current?.abort()
    }
  }, [])

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null
    if (file && !/\.(db|db\.tar\.gz|db\.gz|gz)$/i.test(file.name)) {
      setRestoreError(t('auth.install.unsupportedFormat'))
      setSelectedFile(null)
      e.target.value = ''
      return
    }
    setRestoreError(null)
    setSelectedFile(file)
  }

  async function pollReady(signal: AbortSignal) {
    const ready = await waitForReady(signal)
    if (ready.outcome === 'ready') {
      window.location.href = '/admin/signin'
    } else if (ready.outcome === 'timeout') {
      setWaitStatus('timeout')
    }
  }

  async function handleRestoreSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    setRestoreError(null)
    await uploadRestore(new FormData(e.currentTarget))
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <Dialog open={waitingForRestart}>
        <DialogContent showCloseButton={false} size="sm">
          <DialogHeader>
            <DialogTitle>
              <span className="flex items-center gap-2">
                <Loader2Icon className="animate-spin" size={18} />
                {waitStatus === 'polling' ? t('auth.install.restoringDb') : t('auth.install.connectTimeout')}
              </span>
            </DialogTitle>
            <DialogDescription>
              {waitStatus === 'polling' ? t('auth.install.restartReceived') : t('auth.install.restartTimeout')}
            </DialogDescription>
          </DialogHeader>
          {waitStatus === 'timeout' && (
            <Button onClick={() => (window.location.href = '/admin/signin')}>{t('auth.install.goSignin')}</Button>
          )}
        </DialogContent>
      </Dialog>

      <div className="flex w-full rounded-xl bg-muted/50 p-1">
        <button
          type="button"
          onClick={() => {
            setMode('install')
            setRestoreError(null)
            setSelectedFile(null)
          }}
          className={cn(
            'flex-1 rounded-xl py-2.5 text-sm font-medium transition-colors',
            mode === 'install'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {t('auth.install.fresh')}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('restore')
            setRestoreError(null)
            setSelectedFile(null)
          }}

          className={cn(
            'flex-1 rounded-xl py-2.5 text-sm font-medium transition-colors',
            mode === 'restore'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
            '',
          )}
        >
          {t('auth.install.fromBackup')}
        </button>
      </div>

      {mode === 'install' ? (
        <Form method="post" id="adminInstallForm" className="flex w-full flex-col gap-6">
          <input type="hidden" name="intent" value="install" />
          <input type="hidden" name="locale" value={selectedLocale} />
          {csrfToken ? <input type="hidden" name="csrf_token" value={csrfToken} /> : null}
          <div className="flex w-full flex-col gap-2">
            <Label className="text-md font-semibold" htmlFor="install-title">
              {t('auth.install.siteName')}
            </Label>
            <AuthInput
              id="install-title"
              name="title"
              type="text"
              autoComplete="off"
              placeholder={t('auth.install.siteNamePlaceholder')}
              required
              disabled={isSubmitting}
            />
          </div>

          <div className="flex w-full flex-col gap-2">
            <Label className="text-md font-semibold" htmlFor="install-name">
              {t('auth.install.nickname')}
            </Label>
            <AuthInput
              id="install-name"
              name="name"
              type="text"
              autoComplete="nickname"
              placeholder={t('auth.install.nicknamePlaceholder')}
              required
              disabled={isSubmitting}
            />
          </div>

          <div className="flex w-full flex-col gap-2">
            <Label className="text-md font-semibold" htmlFor="install-email">
              {t('auth.install.email')}
            </Label>
            <AuthInput
              id="install-email"
              name="email"
              type="email"
              autoComplete="username"
              placeholder={t('auth.shared.emailPlaceholder')}
              required
              disabled={isSubmitting}
            />
          </div>

          <div className="flex w-full flex-col gap-2">
            <Label className="text-md font-semibold" htmlFor="install-password">
              {t('auth.install.password')}
            </Label>
            <div className="relative w-full">
              <AuthInput
                className="pr-12"
                id="install-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder={t('auth.install.passwordPlaceholder')}
                required
                minLength={10}
                disabled={isSubmitting}
              />
              <div className="absolute inset-y-0 right-0 flex items-center pr-3">
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="px-1 text-muted-foreground hover:text-foreground"
                  aria-label={showPassword ? t('auth.shared.hidePassword') : t('auth.shared.showPassword')}
                >
                  {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-7">
            <AuthSubmitButton disabled={isSubmitting}>
              {isSubmitting ? (
                t('auth.install.creating')
              ) : (
                <>
                  {t('auth.install.create')} <span aria-hidden>&rarr;</span>
                </>
              )}
            </AuthSubmitButton>
          </div>
        </Form>
      ) : (
        <form
          onSubmit={(e) => {
            void handleRestoreSubmit(e)
          }}
          encType="multipart/form-data"
          className="flex w-full flex-col gap-6"
        >
          {csrfToken ? <input type="hidden" name="csrf_token" value={csrfToken} /> : null}
          <div className="flex w-full flex-col gap-2">
            <Label className="text-md font-semibold" htmlFor="restore-file">
              {t('auth.install.backupFile')}
            </Label>
            <input
              ref={fileInputRef}
              id="restore-file"
              name="file"
              type="file"
              accept=".db,.gz,application/gzip"
              required
              disabled={isRestoring}
              onChange={handleFileChange}
              className="sr-only"
              aria-label={t('auth.install.selectBackup')}
            />
            <div className="flex items-center gap-3 rounded-xl bg-muted px-3 py-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isRestoring}
                onClick={() => fileInputRef.current?.click()}
              >
                {selectedFile ? t('auth.install.reselect') : t('auth.install.select')}
              </Button>
              {selectedFile ? (
                <span className="text-sm text-muted-foreground">
                  {selectedFile.name}（{formatBytes(selectedFile.size, { locale })}）
                </span>
              ) : (
                <span className="text-sm text-muted-foreground">{t('auth.install.noFile')}</span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
            <p className="mb-2 font-medium text-foreground">{t('auth.install.restoreNotes')}</p>
            <ul className="flex list-disc flex-col gap-1 pl-4">
              <li>{t('auth.install.noteFormats')}</li>
              <li>{t('auth.install.noteDbOnly')}</li>
              <li>{t('auth.install.noteAssets')}</li>
            </ul>
          </div>

          {restoreError ? (
            <div role="alert" aria-live="polite" className="text-center text-sm leading-relaxed text-destructive">
              {restoreError}
            </div>
          ) : null}

          <UploadStatus {...status} density="dialog" />

          <div className="mt-7">
            <AuthSubmitButton disabled={isRestoring || restoreError !== null}>
              {isRestoring ? t('auth.install.restoring') : t('auth.install.uploadRestore')}
            </AuthSubmitButton>
          </div>
        </form>
      )}
    </div>
  )
}
