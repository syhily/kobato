import type { ListMusicOutput } from '@kobato/api/contracts/admin/music'
import type { NavigateFunction } from 'react-router'

import { formatLocalDate } from '@kobato/api/floor/settings/site-date'
import { orpc } from '@kobato/sdk/browser/client'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { transitions } from '@kobato/sdk/document/motion'
import { EagerMotionDiv, EagerMotionH1, EagerMotionP, EagerMotionSpan } from '@kobato/sdk/document/motion-elements'
import { onMutationError, onMutationSuccess } from '@kobato/sdk/document/toast-api-error'
import { Image } from '@kobato/sdk/document/ui/image'
import { type InfiniteData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, Pause, Trash2, X, Copy, Pencil, Check, RotateCcw } from 'lucide-react'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'

import { ConfirmDialog, type ConfirmState } from '@/ui/design/components/ConfirmDialog'
import { LyricsDisplay } from '@/ui/music/LyricsDisplay'
import { buildMusicUpdate } from '@/ui/music/music-update'
import { useMusicPlayerActions, useMusicPlayerState, useMusicPlayerTime } from '@/ui/music/player/music-player-context'

const DATE_FORMAT = 'yyyy-LL-dd'

interface MusicDetailViewProps {
  id: string
  navigate: NavigateFunction
}

export function MusicDetailView({ id, navigate }: MusicDetailViewProps) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const config = useSiteIdentity()
  const { load, toggle } = useMusicPlayerActions()
  const { currentTrack, isPlaying } = useMusicPlayerState()
  const currentTime = useMusicPlayerTime()
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [copied, setCopied] = useState(false)
  const [editing, setEditing] = useState(false)

  const [lastId, setLastId] = useState(id)
  if (id !== lastId) {
    setLastId(id)
    setEditing(false)
    setConfirm(null)
    setCopied(false)
  }

  const musicQuery = useQuery({
    ...orpcQuery.admin.music.get.queryOptions({
      input: { id },
      enabled: id !== '',
    }),
    placeholderData: () => {
      for (const [, data] of queryClient.getQueriesData<InfiniteData<ListMusicOutput, number>>({
        queryKey: orpcQuery.admin.music.list.key(),
      })) {
        const row = data?.pages.flatMap((page) => page.musics).find((candidate) => candidate.id === id)
        if (row) {
          return { music: row }
        }
      }
      return undefined
    },
  })

  const music = musicQuery.data?.music
  const isCurrent = currentTrack?.id === music?.id
  const isCurrentPlaying = isCurrent && isPlaying

  const [draftName, setDraftName] = useState('')
  const [draftArtist, setDraftArtist] = useState('')
  const [draftAlbum, setDraftAlbum] = useState('')
  const [draftLyric, setDraftLyric] = useState<string | undefined>('')

  const updateMutation = useMutation({
    mutationFn: (input: { id: string; name: string; artist: string[]; album: string; lyric?: string }) =>
      orpc.admin.music.update(input),
    onSuccess: (data) => {
      queryClient.setQueryData(orpcQuery.admin.music.get.key({ input: { id } }), { music: data.music })
      void queryClient.invalidateQueries({ queryKey: orpcQuery.admin.music.list.key() })
      toast.success(t('admin.musics.detail.saved'))
      setEditing(false)
    },
    onError: onMutationError('admin.toast.saveFailed', t),
  })

  const enterEdit = useCallback(() => {
    if (!music) {
      return
    }
    setDraftName(music.name)
    setDraftArtist(music.artist.join(' / '))
    setDraftAlbum(music.album)
    setDraftLyric(music.lyric ?? '')
    setEditing(true)
  }, [music])

  const cancelEdit = useCallback(() => {
    setEditing(false)
  }, [])

  const saveEdit = useCallback(() => {
    if (!music) {
      return
    }
    updateMutation.mutate(
      buildMusicUpdate(music, { name: draftName, artist: draftArtist, album: draftAlbum, lyric: draftLyric }),
    )
  }, [music, draftName, draftArtist, draftAlbum, draftLyric, updateMutation])

  const handlePlay = useCallback(() => {
    if (!music) {
      return
    }
    if (isCurrent) {
      toggle()
    } else {
      load(music)
    }
  }, [music, isCurrent, toggle, load])

  const handleCopyId = useCallback(() => {
    if (!music) {
      return
    }
    void navigator.clipboard
      .writeText(music.playerId)
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      })
      .catch(() => {
        toast.error(t('admin.musics.detail.copyFailed'))
      })
  }, [music, t])

  const deleteMutation = useMutation({
    mutationFn: (musicId: string) => orpc.admin.music.delete({ id: musicId }),
    onSuccess: onMutationSuccess('admin.musics.detail.deleted', t, () => {
      void queryClient.invalidateQueries({ queryKey: orpcQuery.admin.music.list.key() })
      void navigate('/admin/library/music')
    }),
    onError: onMutationError('admin.toast.deleteFailed', t),
  })

  const handleDelete = useCallback(() => {
    if (!music) {
      return
    }
    setConfirm({
      title: t('admin.musics.detail.deleteTitle', { name: music.name }),
      description: t('admin.musics.detail.deleteBody'),
      actionLabel: t('common.action.delete'),
      destructive: true,
      onConfirm: () => {
        deleteMutation.mutate(music.id)
        setConfirm(null)
      },
    })
  }, [music, deleteMutation, t])

  const isMutating = updateMutation.isPending

  if (musicQuery.isLoading) {
    return <DetailSkeleton />
  }

  if (musicQuery.isError) {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-muted-foreground">
        <p className="text-lg">{t('admin.list.loadFailed')}</p>
        <p className="mt-1 text-sm">{musicQuery.error?.message ?? t('admin.list.retryHint')}</p>
        <button
          type="button"
          onClick={() => void navigate('/admin/library/music')}
          className="mt-4 flex size-10 items-center justify-center rounded-full bg-surface-dim text-subtle-foreground transition-colors hover:bg-surface hover:text-foreground"
          aria-label={t('admin.musics.detail.back')}
        >
          <X className="size-5" />
        </button>
      </div>
    )
  }

  if (!music) {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-muted-foreground">
        <p className="text-lg">{t('admin.musics.detail.notFound')}</p>
        <button
          type="button"
          onClick={() => void navigate('/admin/library/music')}
          className="mt-4 flex size-10 items-center justify-center rounded-full bg-surface-dim text-subtle-foreground transition-colors hover:bg-surface hover:text-foreground"
          aria-label={t('admin.musics.detail.back')}
        >
          <X className="size-5" />
        </button>
      </div>
    )
  }

  return (
    <EagerMotionDiv
      className="relative min-h-full"
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={transitions.detailFade}
    >
      <button
        type="button"
        onClick={() => void navigate('/admin/library/music')}
        className="absolute top-2 right-0 z-40 flex size-10 items-center justify-center rounded-full bg-surface-dim/80 text-subtle-foreground backdrop-blur-sm transition-all hover:scale-110 hover:bg-surface hover:text-foreground active:scale-95 lg:top-4"
        aria-label={t('common.action.close')}
      >
        <X className="size-5" />
      </button>

      <div
        className={cn(
          '-mx-8 -mt-8 mb-8 bg-linear-to-b from-surface-dim/70 to-transparent p-8',
          'md:-mx-10 md:-mt-10 md:px-10',
          'lg:-mx-12 lg:-mt-12 lg:p-12',
        )}
      >
        <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-end">
          <EagerMotionDiv
            className="shrink-0"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ ...transitions.detailFade, delay: 0.05 }}
          >
            {music.coverUrl ? (
              <div className="size-56">
                <Image
                  src={music.coverUrl}
                  alt={music.name}
                  width={224}
                  height={224}
                  fill
                  radius="lg"
                  fit="cover"
                  shadow="2xl"
                />
              </div>
            ) : (
              <div className="size-56 rounded-lg bg-surface-dim shadow-2xl" />
            )}
          </EagerMotionDiv>

          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <EagerMotionSpan
              className="text-xs font-medium tracking-wider text-muted-foreground uppercase"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...transitions.detailFade, delay: 0.1 }}
            >
              {t('admin.musics.detail.single')}
            </EagerMotionSpan>

            {editing ? (
              <EagerMotionDiv
                className="flex flex-col gap-3"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={transitions.detailFade}
              >
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder={t('admin.musics.detail.songName')}
                  aria-label={t('admin.musics.detail.songName')}
                  className="w-full border-b-2 border-border-strong bg-transparent pb-1 text-4xl font-bold tracking-tight text-foreground transition-colors outline-none placeholder:text-muted-foreground/40 focus:border-primary sm:text-5xl lg:text-6xl"
                />
                <div className="flex flex-wrap items-center gap-2 text-base text-body-foreground">
                  <input
                    type="text"
                    value={draftArtist}
                    onChange={(e) => setDraftArtist(e.target.value)}
                    placeholder={t('admin.musics.detail.artistPlaceholder')}
                    aria-label={t('admin.musics.detail.artist')}
                    className="min-w-0 flex-1 border-b-2 border-border-strong bg-transparent pb-1 transition-colors outline-none placeholder:text-muted-foreground/40 focus:border-primary"
                  />
                  <span className="text-muted-foreground">·</span>
                  <input
                    type="text"
                    value={draftAlbum}
                    onChange={(e) => setDraftAlbum(e.target.value)}
                    placeholder={t('admin.musics.detail.album')}
                    aria-label={t('admin.musics.detail.album')}
                    className="min-w-0 flex-1 border-b-2 border-border-strong bg-transparent pb-1 transition-colors outline-none placeholder:text-muted-foreground/40 focus:border-primary"
                  />
                </div>
              </EagerMotionDiv>
            ) : (
              <>
                <EagerMotionH1
                  className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl lg:text-6xl"
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...transitions.detailFade, delay: 0.15 }}
                >
                  {music.name}
                </EagerMotionH1>
                <EagerMotionP
                  className="text-base text-body-foreground"
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...transitions.detailFade, delay: 0.2 }}
                >
                  {music.artist.join(' / ')} · {music.album}
                </EagerMotionP>
              </>
            )}
            <EagerMotionP
              className="text-sm text-muted-foreground"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...transitions.detailFade, delay: 0.25 }}
            >
              {music.source} · {music.uploaderName ?? '—'} · {formatLocalDate(music.createdAt, DATE_FORMAT, config)}
            </EagerMotionP>
          </div>
        </div>
      </div>

      <EagerMotionDiv
        className="mb-8 flex items-center gap-3"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...transitions.detailFade, delay: 0.3 }}
      >
        {!editing && (
          <>
            <button
              type="button"
              onClick={handlePlay}
              className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform hover:scale-105"
              aria-label={isCurrentPlaying ? t('music.pause') : t('music.play')}
            >
              {isCurrentPlaying ? <Pause className="size-7 fill-current" /> : <Play className="size-7 fill-current" />}
            </button>

            <button
              type="button"
              onClick={handleCopyId}
              className="flex items-center gap-2 rounded-full bg-surface-dim px-4 py-2 text-sm text-foreground transition-colors hover:bg-surface"
            >
              <Copy className="size-4" />
              {copied ? t('admin.musics.detail.copied') : t('admin.musics.detail.copyId')}
            </button>

            <button
              type="button"
              onClick={enterEdit}
              className="flex items-center gap-2 rounded-full bg-surface-dim px-4 py-2 text-sm text-foreground transition-colors hover:bg-surface"
            >
              <Pencil className="size-4" />
              {t('common.action.edit')}
            </button>

            <button
              type="button"
              onClick={handleDelete}
              className="flex items-center gap-2 rounded-full px-4 py-2 text-sm text-muted-foreground transition-colors hover:bg-surface-dim hover:text-destructive"
            >
              <Trash2 className="size-4" />
              {t('common.action.delete')}
            </button>
          </>
        )}

        {editing && (
          <>
            <button
              type="button"
              onClick={saveEdit}
              disabled={isMutating}
              className="flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-transform hover:scale-105 disabled:opacity-50"
            >
              <Check className="size-4" />
              {isMutating ? t('admin.musics.detail.saving') : t('common.action.save')}
            </button>
            <button
              type="button"
              onClick={cancelEdit}
              disabled={isMutating}
              className="flex items-center gap-2 rounded-full bg-surface-dim px-4 py-2.5 text-sm text-foreground transition-colors hover:bg-surface"
            >
              <RotateCcw className="size-4" />
              {t('common.action.cancel')}
            </button>
          </>
        )}
      </EagerMotionDiv>

      {!editing && (
        <EagerMotionDiv
          className="mb-8 grid grid-cols-2 gap-4 text-sm text-muted-foreground sm:grid-cols-4"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...transitions.detailFade, delay: 0.35 }}
        >
          <div>
            <span className="block text-xs text-muted-foreground/70">playerId</span>
            <span className="font-mono">{music.playerId}</span>
          </div>
          <div>
            <span className="block text-xs text-muted-foreground/70">sourceId</span>
            <span className="font-mono">{music.sourceId}</span>
          </div>
          <div>
            <span className="block text-xs text-muted-foreground/70">{t('admin.musics.detail.uploader')}</span>
            <span>{music.uploaderName ?? '—'}</span>
          </div>
          <div>
            <span className="block text-xs text-muted-foreground/70">{t('admin.musics.detail.updated')}</span>
            <span>{formatLocalDate(music.updatedAt, DATE_FORMAT, config)}</span>
          </div>
        </EagerMotionDiv>
      )}

      <EagerMotionDiv
        className="border-t border-border pt-8"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...transitions.detailFade, delay: 0.4 }}
      >
        <h2 className="mb-6 text-xl font-bold text-foreground">{t('admin.musics.detail.lyrics')}</h2>
        {editing ? (
          <textarea
            value={draftLyric}
            onChange={(e) => setDraftLyric(e.target.value)}
            placeholder={t('admin.musics.detail.lyricsPlaceholder')}
            aria-label={t('admin.musics.detail.lyrics')}
            className="h-96 w-full resize-y rounded-xl bg-surface-dim p-5 font-mono text-sm leading-relaxed text-foreground ring-1 ring-border-strong transition-shadow outline-none placeholder:text-muted-foreground/40 focus:ring-2 focus:ring-primary/30"
          />
        ) : (
          <LyricsDisplay lrcText={music.lyric} currentTime={isCurrent ? currentTime : 0} />
        )}
      </EagerMotionDiv>

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </EagerMotionDiv>
  )
}

function DetailSkeleton() {
  return (
    <div className="relative min-h-full animate-pulse">
      <div className="absolute top-2 right-0 z-40 size-10 rounded-full bg-surface-dim lg:top-4" />
      <div className="mb-8 flex flex-col items-start gap-6 sm:flex-row sm:items-end">
        <div className="size-56 rounded-lg bg-surface-dim" />
        <div className="flex flex-col gap-2">
          <div className="h-4 w-12 rounded bg-surface-dim" />
          <div className="h-16 w-64 rounded bg-surface-dim" />
          <div className="h-5 w-48 rounded bg-surface-dim" />
          <div className="h-4 w-32 rounded bg-surface-dim" />
        </div>
      </div>
      <div className="mb-8 flex gap-4">
        <div className="size-14 rounded-full bg-surface-dim" />
        <div className="h-10 w-24 rounded-full bg-surface-dim" />
      </div>
    </div>
  )
}
