import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { ReactNode, Dispatch, SetStateAction } from 'react'
import type { NavigateFunction } from 'react-router'

import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@kobato/sdk/document/ui/sheet'
import { Trash2Icon, Undo2Icon } from 'lucide-react'

import type {
  EditorSidebarState,
  SidebarPublishStatus,
  SidebarRevisionSummary,
  SidebarSaveStatus,
} from '@/ui/editor-shell/editor-shell-types'

import { ConfirmDialog } from '@/ui/design/components/ConfirmDialog'
import { RevisionHistoryDrawer } from '@/ui/editor-shell/RevisionsDrawer'
import { useEditorDeleteRestore } from '@/ui/editor-shell/use-editor-delete-restore'

export interface MetaSidebarSlotProps<TMeta> {
  draft: TMeta
  onChange: (next: TMeta) => void
  disabled: boolean
  publishStatus: SidebarPublishStatus | null
  ogPreviewSlug: string | null
  revisionSummary: SidebarRevisionSummary | null
  saveStatus: SidebarSaveStatus
  extras: ReactNode
}

interface EditorMetaPanelDeleteRestore {
  listPath: string
  deleteFn: (id: string) => Promise<unknown>
  restoreFn: (id: string) => Promise<unknown>
  invalidateList: () => void
  navigate: NavigateFunction
}

interface EditorMetaPanelProps<TMeta> {
  entityKind: 'post' | 'page'
  entityLabelId: UiMessageId
  entity: { id: string; slug: string; title: string; deletedAt: string | null } | undefined
  metaOpen: boolean
  setMetaOpen: Dispatch<SetStateAction<boolean>>
  isLg: boolean
  sidebar: EditorSidebarState<TMeta>
  renderSidebar: (props: MetaSidebarSlotProps<TMeta>) => ReactNode
  deleteRestore: EditorMetaPanelDeleteRestore
}

export function EditorMetaPanel<TMeta>({
  entityKind,
  entityLabelId,
  entity,
  metaOpen,
  setMetaOpen,
  isLg,
  sidebar,
  renderSidebar,
  deleteRestore,
}: EditorMetaPanelProps<TMeta>) {
  const { t } = useI18n()
  const entityLabel = t(entityLabelId)
  const { confirm, setConfirm, handleDelete, handleRestore } = useEditorDeleteRestore({
    entity,
    entityLabelId,
    listPath: deleteRestore.listPath,
    deleteFn: deleteRestore.deleteFn,
    restoreFn: deleteRestore.restoreFn,
    invalidateList: deleteRestore.invalidateList,
    navigate: deleteRestore.navigate,
  })

  const extras =
    entity !== undefined ? (
      <>
        <div className="rounded-xl border bg-card p-2">
          <RevisionHistoryDrawer
            type={entityKind}
            ownerId={entity.id}
            currentToken={sidebar.expectedToken}
            currentBody={sidebar.body}
            onAdoptRevision={(revision) => sidebar.adoptRevisionFromHistory(revision)}
          />
        </div>
        <div className="group/delete rounded-xl border border-destructive/30 p-2 transition-colors hover:bg-destructive">
          {entity.deletedAt !== null ? (
            <Button
              className="w-full justify-start"
              variant="destructive-row"
              size="sm"
              type="button"
              onClick={handleRestore}
            >
              <Undo2Icon /> {t('admin.editor.meta.restore', { entity: entityLabel })}
            </Button>
          ) : (
            <Button
              className="w-full justify-start"
              variant="destructive-row"
              size="sm"
              type="button"
              onClick={handleDelete}
            >
              <Trash2Icon /> {t('admin.editor.meta.delete', { entity: entityLabel })}
            </Button>
          )}
        </div>
      </>
    ) : null

  const sidebarNode = renderSidebar({
    draft: sidebar.draft,
    onChange: sidebar.onChange,
    disabled: sidebar.disabled,
    publishStatus: sidebar.publishStatus,
    ogPreviewSlug: entity?.slug ?? null,
    revisionSummary: sidebar.revisionSummary,
    saveStatus: sidebar.saveStatus,
    extras,
  })

  const useSheet = !isLg

  return (
    <>
      {useSheet ? (
        <Sheet open={metaOpen} onOpenChange={setMetaOpen}>
          <SheetContent className="w-full gap-0 p-0" side="right">
            <SheetHeader className="border-b">
              <SheetTitle>{t('admin.editor.meta.infoTitle', { entity: entityLabel })}</SheetTitle>
              <SheetDescription>{t('admin.editor.meta.infoDescription')}</SheetDescription>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">{sidebarNode}</div>
          </SheetContent>
        </Sheet>
      ) : metaOpen ? (
        <aside className="hidden min-h-0 flex-col overflow-y-auto pr-1 lg:flex">{sidebarNode}</aside>
      ) : null}
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  )
}
