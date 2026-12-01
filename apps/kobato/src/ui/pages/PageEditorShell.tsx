import type {
  AdminPageDetailDto,
  AdminPageDto,
  AdminPageUpsertMetaOutput as UpsertPageMetaOutput,
  UpsertPageMetaInput,
} from '@kobato/api/contracts/admin/pages'
import type { NavigateFunction } from 'react-router'

import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { orpc } from '@kobato/sdk/browser/client'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useQueryClient } from '@tanstack/react-query'

import { EditorScreen } from '@/ui/editor-shell/EditorScreen'
import { type EditorAdapterConfig, makeEditorAdapter } from '@/ui/editor-shell/make-editor-adapter'
import { buildPageUpsertPayload } from '@/ui/pages/build-page-upsert-payload'
import { metaDraftFromPage, MetaSidebar } from '@/ui/pages/MetaSidebar'
import { EMPTY_PAGE_META_DRAFT, pageMetaDraftsEqual, type PageMetaDraft } from '@/ui/pages/page-meta'

export interface PageEditorShellProps {
  mode: 'create' | 'edit'
  detail?: AdminPageDetailDto
  navigate: NavigateFunction
}

const getEntity = (d: AdminPageDetailDto) => d.page

const PAGE_EDITOR_ADAPTER_CONFIG: EditorAdapterConfig<
  PageMetaDraft,
  AdminPageDto,
  AdminPageDetailDto,
  UpsertPageMetaInput,
  UpsertPageMetaOutput
> = {
  entityKind: 'page',
  entityLabelId: 'admin.editor.entity.page',
  listPath: '/admin/pages',
  bannerBasePath: '',
  publicPath: (slug) => `/${slug}`,
  editPath: (id) => `/editor/page/${id}`,

  getEntity,

  emptyMeta: EMPTY_PAGE_META_DRAFT,
  metaDraftFromEntity: metaDraftFromPage,
  metaDraftsEqual: pageMetaDraftsEqual,
  localDraftConfig: {
    keyPrefix: 'cms-page-draft:',
    broadcastName: 'cms-page-draft',
    editType: 'page-edit',
    bodySchema: lexicalEditorStateSchema,
  },
  createDraftConfig: {
    keyPrefix: 'cms-page-draft:new:',
    sessionKey: 'cms-page-draft:new:session',
    broadcastName: 'cms-page-draft',
    createType: 'page-create',
    editType: 'page-edit',
    editKeyPrefix: 'cms-page-draft:',
    bodySchema: lexicalEditorStateSchema,
  },
  buildUpsertMetaPayload: buildPageUpsertPayload,

  api: orpc.admin.pages,
  unwrapEntity: (output) => output.page,
  listQueryKey: () => orpcQuery.admin.pages.list.key(),
}

export function PageEditorShell({ mode, detail, navigate }: PageEditorShellProps) {
  const queryClient = useQueryClient()

  const adapter = makeEditorAdapter(PAGE_EDITOR_ADAPTER_CONFIG, {
    queryClient,
    renderMetaSidebar: (props) => <MetaSidebar {...props} />,
  })

  return <EditorScreen mode={mode} detail={detail} navigate={navigate} adapter={adapter} />
}
