import { walkFiles } from '@tests/arch/repo-files'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const INTERNAL_MOCK_BASELINE: Record<string, number> = {
  'apps/kobato/tests/arch/duckdb-project-files.test.ts': 1,
  'apps/kobato/tests/arch/mock-ratchet.test.ts': 1,
  'apps/kobato/tests/arch/workspace-stub-seam.test.ts': 2,
  'apps/kobato/tests/it/routes/admin/dashboard.duckdb.test.ts': 1,
  'apps/kobato/tests/it/routes/auth/setup-flow.test.ts': 1,
  'apps/kobato/tests/it/routes/auth/setup.test.ts': 2,
  'apps/kobato/tests/it/routes/auth/signin-magiclink.test.ts': 1,
  'apps/kobato/tests/it/routes/auth/signin-otp.test.ts': 1,
  'apps/kobato/tests/it/routes/auth/signin-reset.test.ts': 1,
  'apps/kobato/tests/it/routes/auth/signin.test.ts': 1,
  'apps/kobato/tests/it/routes/post-analytics-parity.duckdb.test.ts': 1,
  'apps/kobato/tests/snaps/ui/account/my-comments-data.test.tsx': 1,
  'apps/kobato/tests/snaps/ui/account/my-comments.test.tsx': 1,
  'apps/kobato/tests/snaps/ui/friends/friends-branches.test.tsx': 1,
  'apps/kobato/tests/snaps/ui/tags/tags-branches.test.tsx': 1,
  'apps/kobato/tests/snaps/ui/users/users-branches.test.tsx': 1,
  'apps/kobato/tests/unit/server/client-assets-root.test.ts': 1,
  'apps/kobato/tests/unit/ui/design/components/CommentMarkdownEditor.test.tsx': 1,
  'apps/kobato/tests/unit/ui/design/lib/use-file-upload.test.tsx': 1,
  'apps/kobato/tests/unit/ui/editor/page-body-editor.test.tsx': 2,
  'apps/kobato/tests/unit/ui/editor/page-editor-upload.test.tsx': 1,
  'apps/kobato/tests/unit/ui/shell/app-sidebar-footer.test.tsx': 1,
  'apps/kobato/tests/unit/ui/shell/version-dialog.test.tsx': 1,
  'apps/sayaka/tests/snaps/ui/like-and-actions.test.tsx': 1,
  'apps/sayaka/tests/unit/ui/comments/comments-reply-flow.test.tsx': 1,
  'packages/inkling/tests/unit/components/InklingHostComposer.test.tsx': 1,
  'packages/inkling/tests/unit/components/InklingNestedComposerWordCount.test.tsx': 2,
  'packages/inkling/tests/unit/components/collaboration-ancestry.test.tsx': 2,
  'packages/inkling/tests/unit/components/core-plugins-parity.test.tsx': 1,
  'packages/inkling/tests/unit/components/ui/HeaderCard.test.tsx': 3,
  'packages/inkling/tests/unit/nodes/BookmarkNodeComponent.test.tsx': 2,
  'packages/inkling/tests/unit/nodes/CodeBlockNodeComponent.test.tsx': 1,
  'packages/inkling/tests/unit/nodes/GalleryNodeComponent.test.tsx': 2,
  'packages/inkling/tests/unit/nodes/ImageNodeComponent.test.tsx': 2,
  'packages/inkling/tests/unit/nodes/decorate-card.test.tsx': 1,
  'packages/inkling/tests/unit/nodes/header/header-accent-color.test.ts': 1,
  'packages/inkling/tests/unit/plugins/AtLinkPlugin.test.tsx': 1,
  'packages/inkling/tests/unit/plugins/EmojiPickerPlugin.test.tsx': 1,
  'packages/inkling/tests/unit/plugins/TKPlugin.test.tsx': 1,
  'packages/inkling/tests/unit/plugins/WordCountPlugin.test.tsx': 1,
  'packages/sdk/tests/unit/browser/client.test.ts': 1,
  'packages/sdk/tests/web/document/i18n-provider.test.tsx': 1,
  'packages/server/tests/it/server/domains/engagement/comments/backfill-markdown.test.ts': 1,
  'packages/server/tests/it/server/domains/engagement/comments/canonicalize.test.ts': 1,
  'packages/server/tests/it/server/domains/media/branding/management.test.ts': 1,
  'packages/server/tests/it/server/domains/media/fonts/services.test.ts': 1,
  'packages/server/tests/it/server/domains/media/images/upload.test.ts': 2,
  'packages/server/tests/it/server/http/controllers/backup-setup-restore.test.ts': 3,
  'packages/server/tests/unit/server/domains/audit/highlight.test.ts': 1,
  'packages/server/tests/unit/server/domains/identity/session-storage.test.ts': 1,
  'packages/server/tests/unit/server/domains/media/fonts/slice-contract.test.ts': 1,
  'packages/server/tests/unit/server/domains/media/fonts/vendor/napi-split.test.ts': 1,
  'packages/server/tests/unit/server/domains/media/storage/image-variant.test.ts': 1,
  'packages/server/tests/unit/server/domains/publishing/canonicalize.test.ts': 1,
  'packages/server/tests/unit/server/domains/update/job-restart.test.ts': 4,
  'packages/server/tests/unit/server/domains/update/job.test.ts': 1,
  'packages/server/tests/unit/server/domains/update/service.test.ts': 4,
  'packages/server/tests/unit/server/http/app.test.ts': 3,
  'packages/server/tests/unit/server/http/controllers/public/content-bootstrap.test.ts': 2,
  'packages/server/tests/unit/server/http/kobato-app.test.ts': 1,
  'packages/server/tests/unit/server/infra/cache/registry-trace.test.ts': 1,
  'packages/server/tests/unit/server/infra/cache/registry.test.ts': 1,
  'packages/server/tests/unit/server/infra/image/process-worker-handler.test.ts': 1,
  'packages/server/tests/unit/server/infra/image/process-worker.test.ts': 1,
  'packages/server/tests/unit/server/infra/lexical/lexical-prerender.test.ts': 1,
}
const MODULE_SPY_BASELINE: Record<string, number> = {
  'apps/kobato/tests/arch/mock-ratchet.test.ts': 2,
  'apps/kobato/tests/arch/workspace-stub-seam.test.ts': 6,
  'apps/kobato/tests/snaps/ui/audit/audit-branches.test.tsx': 1,
  'apps/kobato/tests/snaps/ui/images/images-branches.test.tsx': 1,
  'apps/kobato/tests/snaps/ui/music/music-detail-branches.test.tsx': 3,
  'apps/kobato/tests/snaps/ui/music/musics-branches.test.tsx': 1,
  'apps/kobato/tests/snaps/ui/music/musics-view.test.tsx': 1,
  'apps/kobato/tests/snaps/ui/pages/page-editor-shell.test.tsx': 1,
  'apps/kobato/tests/snaps/ui/posts/posts-branches.test.tsx': 1,
  'apps/kobato/tests/unit/ui/auth/admin-install-form.test.tsx': 1,
  'apps/kobato/tests/unit/ui/auth/login-form-passkey.test.tsx': 7,
  'apps/kobato/tests/unit/ui/branding/branding-view-upload.test.tsx': 1,
  'apps/kobato/tests/unit/ui/design/components/image-edit/upload-image-dialog.test.tsx': 1,
  'apps/kobato/tests/unit/ui/design/components/notifications/notifications-drawer.read-state.test.tsx': 1,
  'apps/kobato/tests/unit/ui/design/lib/use-list-page.test.tsx': 4,
  'apps/kobato/tests/unit/ui/editor-shell/drafts/draft-session.test.tsx': 4,
  'apps/kobato/tests/unit/ui/editor-shell/drafts/use-create-draft.test.tsx': 3,
  'apps/kobato/tests/unit/ui/editor-shell/drafts/use-local-draft.test.tsx': 4,
  'apps/kobato/tests/unit/ui/editor-shell/make-editor-adapter.test.ts': 1,
  'apps/kobato/tests/unit/ui/editor-shell/use-editor-shell-layout.test.tsx': 2,
  'apps/kobato/tests/unit/ui/editor/page-editor-upload.test.tsx': 2,
  'apps/kobato/tests/unit/ui/fonts/font-upload-button.test.tsx': 1,
  'apps/kobato/tests/unit/ui/music/player/admin-music-player-float.test.tsx': 3,
  'apps/kobato/tests/unit/ui/settings/analytics-form.test.tsx': 1,
  'apps/kobato/tests/unit/ui/settings/fonts-form.test.tsx': 1,
  'apps/kobato/tests/unit/ui/settings/mail/mail-form.test.tsx': 1,
  'apps/kobato/tests/unit/ui/settings/shell/settings-flush-provider.test.tsx': 1,
  'apps/kobato/tests/unit/ui/settings/shell/settings-panel.test.tsx': 1,
  'apps/sayaka/tests/unit/ui/chrome/lazy-user-menu.test.tsx': 1,
  'apps/sayaka/tests/unit/ui/chrome/user-menu.test.tsx': 1,
  'apps/sayaka/tests/unit/ui/comments/comment-item/comment-avatar.test.tsx': 3,
  'apps/sayaka/tests/unit/ui/like-actions-validate-race.test.tsx': 1,
  'apps/sayaka/tests/unit/ui/post/use-footnote-previews.test.ts': 4,
  'packages/db/tests/it/metric-query.test.ts': 2,
  'packages/inkling/tests/unit/components/ImageCard.test.tsx': 1,
  'packages/inkling/tests/unit/components/InklingNestedEditor.test.tsx': 2,
  'packages/inkling/tests/unit/components/SettingsPanel.test.tsx': 1,
  'packages/inkling/tests/unit/components/ui/BookmarkCard.test.tsx': 1,
  'packages/inkling/tests/unit/components/ui/CardActionToolbar.test.tsx': 1,
  'packages/inkling/tests/unit/components/ui/ColorPicker.test.tsx': 1,
  'packages/inkling/tests/unit/components/ui/EmojiPickerPortal.test.tsx': 2,
  'packages/inkling/tests/unit/components/ui/VideoCard.test.tsx': 1,
  'packages/inkling/tests/unit/hooks/use-editor-body-reset.test.ts': 1,
  'packages/inkling/tests/unit/hooks/useCardMenu.test.tsx': 4,
  'packages/inkling/tests/unit/hooks/useCardWriter.test.ts': 1,
  'packages/inkling/tests/unit/hooks/useDropTarget.test.tsx': 1,
  'packages/inkling/tests/unit/hooks/useFloatingPanel.test.tsx': 3,
  'packages/inkling/tests/unit/hooks/useGalleryReorder.test.ts': 1,
  'packages/inkling/tests/unit/hooks/useHeaderBackgroundImage.test.ts': 1,
  'packages/inkling/tests/unit/hooks/useMediaCardUpload.test.tsx': 1,
  'packages/inkling/tests/unit/hooks/usePinturaEditor.test.ts': 1,
  'packages/inkling/tests/unit/hooks/usePreviewLease.test.tsx': 2,
  'packages/inkling/tests/unit/hooks/useSlashCardMenuTrigger.test.tsx': 1,
  'packages/inkling/tests/unit/nodes/AudioNodeComponent.test.tsx': 4,
  'packages/inkling/tests/unit/nodes/ButtonNodeComponent.test.tsx': 1,
  'packages/inkling/tests/unit/nodes/CalloutNodeComponent.test.tsx': 1,
  'packages/inkling/tests/unit/nodes/CodeBlockNodeComponent.test.tsx': 1,
  'packages/inkling/tests/unit/nodes/FileNodeComponent.test.tsx': 2,
  'packages/inkling/tests/unit/nodes/GalleryNodeComponent.test.tsx': 3,
  'packages/inkling/tests/unit/nodes/HeaderNodeComponent.test.tsx': 1,
  'packages/inkling/tests/unit/nodes/HtmlNodeComponent.test.tsx': 1,
  'packages/inkling/tests/unit/nodes/ImageNodeComponent.test.tsx': 3,
  'packages/inkling/tests/unit/nodes/ToggleNodeComponent.test.tsx': 1,
  'packages/inkling/tests/unit/nodes/VideoNodeComponent.test.tsx': 4,
  'packages/inkling/tests/unit/plugins/CardInsertPlugin.test.ts': 3,
  'packages/inkling/tests/unit/plugins/DragDropReorderPlugin.test.tsx': 2,
  'packages/inkling/tests/unit/plugins/EmojiPickerPlugin.test.tsx': 2,
  'packages/inkling/tests/unit/plugins/ExternalControlPlugin.test.ts': 1,
  'packages/inkling/tests/unit/plugins/ImagePlugin.test.tsx': 4,
  'packages/inkling/tests/unit/plugins/InklingBehaviourPlugin.test.ts': 1,
  'packages/inkling/tests/unit/plugins/PlusCardMenuPlugin.test.tsx': 1,
  'packages/inkling/tests/unit/plugins/SlashCardMenuPlugin.test.tsx': 3,
  'packages/inkling/tests/unit/plugins/TKPlugin.test.tsx': 3,
  'packages/inkling/tests/unit/plugins/TypographyPlugin.test.tsx': 2,
  'packages/inkling/tests/unit/plugins/behaviour/at-link.test.ts': 1,
  'packages/inkling/tests/unit/plugins/behaviour/caption-type-to-focus.test.ts': 1,
  'packages/inkling/tests/unit/plugins/behaviour/card-adjacency.test.ts': 5,
  'packages/inkling/tests/unit/plugins/behaviour/card-menu-trigger.test.ts': 4,
  'packages/inkling/tests/unit/plugins/behaviour/clipboard-protocol.test.tsx': 1,
  'packages/inkling/tests/unit/plugins/behaviour/footnotes.test.ts': 1,
  'packages/inkling/tests/unit/plugins/behaviour/link-editing.test.ts': 1,
  'packages/inkling/tests/unit/plugins/behaviour/register-click-and-cut.test.ts': 1,
  'packages/inkling/tests/unit/plugins/behaviour/register-keyboard-navigation.test.ts': 2,
  'packages/inkling/tests/unit/plugins/behaviour/tk-select-from-indicator.test.ts': 1,
  'packages/inkling/tests/unit/plugins/behaviour/update-scan.test.ts': 1,
  'packages/inkling/tests/unit/plugins/behaviour/word-counter.test.ts': 2,
  'packages/inkling/tests/unit/utils/collaboration.test.ts': 1,
  'packages/inkling/tests/unit/utils/draggable-utils.test.ts': 1,
  'packages/inkling/tests/unit/utils/preview-lease.test.ts': 4,
  'packages/inkling/tests/unit/utils/upload-intent-audio.test.ts': 2,
  'packages/inkling/tests/unit/utils/upload-intent-gallery.test.ts': 1,
  'packages/inkling/tests/unit/utils/upload-intent-header-background.test.ts': 1,
  'packages/inkling/tests/unit/utils/upload-intent-image.test.ts': 2,
  'packages/inkling/tests/unit/utils/upload-intent-video.test.ts': 1,
  'packages/inkling/tests/unit/utils/upload-intent.test.ts': 2,
  'packages/sdk/tests/unit/browser/use-notifications.test.ts': 1,
  'packages/sdk/tests/web/resumable-upload-store.test.ts': 3,
  'packages/server/tests/it/server/bootstrap/start-kobato.test.ts': 4,
  'packages/server/tests/it/server/domains/audit/archive.test.ts': 2,
  'packages/server/tests/it/server/domains/backup/backup.test.ts': 1,
  'packages/server/tests/it/server/domains/engagement/comments/comments-page-data.test.ts': 4,
  'packages/server/tests/it/server/domains/engagement/comments/services-access-token.test.ts': 3,
  'packages/server/tests/it/server/domains/engagement/comments/update-own-comment.test.ts': 3,
  'packages/server/tests/it/server/domains/media/fonts/render.test.ts': 1,
  'packages/server/tests/it/server/domains/media/storage/s3-migration.test.ts': 1,
  'packages/server/tests/it/server/domains/music/read.test.ts': 1,
  'packages/server/tests/it/server/domains/music/services-and-providers.test.ts': 8,
  'packages/server/tests/it/server/domains/notifications/email.test.ts': 1,
  'packages/server/tests/it/server/domains/publishing/descriptor-and-services.test.ts': 1,
  'packages/server/tests/it/server/domains/publishing/descriptor-mutations.test.ts': 4,
  'packages/server/tests/it/server/domains/publishing/lifecycle.test.ts': 3,
  'packages/server/tests/it/server/domains/publishing/render-warmup.test.ts': 2,
  'packages/server/tests/it/server/domains/publishing/services.test.ts': 1,
  'packages/server/tests/it/server/http/controllers/admin/backup.test.ts': 3,
  'packages/server/tests/it/server/http/controllers/admin/images.test.ts': 2,
  'packages/server/tests/it/server/http/controllers/admin/renders.test.ts': 1,
  'packages/server/tests/it/server/http/controllers/avatar.test.ts': 3,
  'packages/server/tests/it/server/http/controllers/backup-download.test.ts': 2,
  'packages/server/tests/it/server/http/controllers/comment-public.test.ts': 4,
  'packages/server/tests/it/server/http/controllers/feeds.controller.test.ts': 1,
  'packages/server/tests/it/server/http/controllers/sitemap.controller.test.ts': 1,
  'packages/server/tests/it/server/http/listing-etag.test.ts': 1,
  'packages/server/tests/it/server/http/log-correlation.test.ts': 1,
  'packages/server/tests/it/server/render/og/images-og-lookup.test.ts': 1,
  'packages/server/tests/unit/server/domains/backup/restore-completion.test.ts': 3,
  'packages/server/tests/unit/server/domains/media/branding/storage.test.ts': 2,
  'packages/server/tests/unit/server/domains/settings/section-changes.test.ts': 1,
  'packages/server/tests/unit/server/http/controllers/admin/update.controller.test.ts': 1,
  'packages/server/tests/unit/server/http/kobato-app.test.ts': 1,
  'packages/server/tests/unit/server/http/middlewares/request-context.test.ts': 2,
  'packages/server/tests/unit/server/infra/cache/registry.test.ts': 1,
  'packages/server/tests/unit/server/infra/config.test.ts': 12,
  'packages/server/tests/unit/server/infra/logger/sink.test.ts': 1,
  'packages/server/tests/unit/server/infra/trace/logs-runtime.test.ts': 1,
  'packages/server/tests/unit/server/infra/trace/metrics.test.ts': 2,
  'packages/server/tests/unit/server/infra/trace/runtime-lifecycle.test.ts': 2,
  'packages/server/tests/unit/server/infra/trace/sqlite.test.ts': 2,
  'packages/server/tests/unit/utils/lazy-app-accessors.test.ts': 3,
}
const REACT_ROUTER_MOCK_FILES: ReadonlySet<string> = new Set([
  'apps/kobato/tests/arch/mock-ratchet.test.ts',
  'apps/kobato/tests/snaps/routes/admin/library/branding.test.tsx',
  'apps/kobato/tests/snaps/ui/auth/forms.test.tsx',
  'apps/kobato/tests/snaps/ui/branding/branding.test.tsx',
  'apps/kobato/tests/snaps/ui/settings/forms.test.tsx',
  'apps/kobato/tests/snaps/ui/settings/medium-complexity.test.tsx',
  'apps/kobato/tests/snaps/ui/settings/storage/storage-cards.test.tsx',
  'apps/kobato/tests/unit/root-layout-fonts.test.tsx',
  'apps/kobato/tests/unit/root.i18n.test.tsx',
  'apps/kobato/tests/unit/routes/auth/setup-locale.test.tsx',
  'apps/kobato/tests/unit/ui/analytics/use-analytics-state.test.ts',
  'apps/kobato/tests/unit/ui/branding/branding-view-clear.test.tsx',
  'apps/kobato/tests/unit/ui/branding/branding-view-upload.test.tsx',
  'apps/kobato/tests/unit/ui/design/components/notifications/notifications-drawer.test.tsx',
  'apps/kobato/tests/unit/ui/fonts/font-slots.test.tsx',
  'apps/kobato/tests/unit/ui/fonts/font-upload-button.test.tsx',
  'apps/kobato/tests/unit/ui/sessions/use-session-sort.test.tsx',
  'apps/sayaka/tests/unit/document/use-rum.test.tsx',
])
const SONNER_MOCK_FILES: ReadonlySet<string> = new Set([
  'apps/kobato/tests/arch/mock-ratchet.test.ts',
  'apps/kobato/tests/snaps/ui/design/components/primitives.test.tsx',
  'apps/kobato/tests/unit/ui/branding/branding-view-clear.test.tsx',
  'apps/kobato/tests/unit/ui/design/components/primitives-i18n.test.tsx',
  'apps/kobato/tests/unit/ui/editor/page-editor-upload.test.tsx',
  'apps/kobato/tests/unit/ui/settings/backup/use-backup-restore.test.tsx',
])

const TEST_GLOBS_ROOTS = ['apps', 'packages', 'tools']
const INTERNAL_MOCK_RE = /vi\.mock\(\s*['"]@kobato\//g
const REACT_ROUTER_MOCK_RE = /vi\.mock\(\s*['"]react-router['"]/g
const SONNER_MOCK_RE = /vi\.mock\(\s*['"]sonner['"]/g
const MODULE_SPY_RE = /vi\.spyOn\(\s*([^,\n]+),\s*['"][A-Za-z_$][\w$]*['"]/g
const EXTERNAL_SPY_TARGETS = new Set([
  'globalThis',
  'console',
  'process',
  'document',
  'window',
  'localStorage',
  'sessionStorage',
  'URL',
  'performance',
  'AbortSignal',
  'navigator',
])

function countMatches(source: string, re: RegExp): number {
  return source.match(re)?.length ?? 0
}

export function countInternalMocks(source: string): number {
  return countMatches(source, INTERNAL_MOCK_RE)
}

export function countModuleSpies(source: string): number {
  let count = 0
  for (const match of source.matchAll(MODULE_SPY_RE)) {
    const target = match[1].trim()
    if (!EXTERNAL_SPY_TARGETS.has(target)) {
      count += 1
    }
  }
  return count
}

function listTestFiles(): string[] {
  const out: string[] = []
  for (const root of TEST_GLOBS_ROOTS) {
    out.push(
      ...walkFiles(root, {
        extensions: ['.test.ts', '.test.tsx'],
        missing: 'skip',
      }).filter((file) => !file.includes('/node_modules/')),
    )
  }
  return out.sort()
}

describe('test isolation — internal mock ratchet (may only decrease, never increase)', () => {
  it('positive probes detect internal mocks, module spies, and router mocks', () => {
    expect(countInternalMocks("vi.mock('@kobato/server/domains/foo', () => ({}))")).toBe(1)
    expect(countInternalMocks("vi.mock('sonner', () => ({}))")).toBe(0)
    expect(countModuleSpies("vi.spyOn(fooModule, 'bar')")).toBe(1)
    expect(countModuleSpies("vi.spyOn(await import('@kobato/server/x'), 'run')")).toBe(1)
    expect(countModuleSpies("vi.spyOn(globalThis, 'fetch')")).toBe(0)
  })

  it('internal @kobato module vi.mock calls stay within the pinned file/count baseline and never spread', () => {
    const offenders: string[] = []
    for (const file of listTestFiles()) {
      if (file === 'apps/kobato/tests/arch/mock-ratchet.test.ts') {
        continue
      }
      const count = countInternalMocks(readFileSync(file, 'utf8'))
      const allowed = INTERNAL_MOCK_BASELINE[file] ?? 0
      if (count > allowed) {
        offenders.push(
          `${file}: ${count} internal vi.mock calls, baseline allows ${allowed} (inject ports or run real modules instead)`,
        )
      }
    }
    expect(offenders).toEqual([])
  })

  it('module-internal vi.spyOn calls stay within the pinned file/count baseline and never spread', () => {
    const offenders: string[] = []
    for (const file of listTestFiles()) {
      if (file === 'apps/kobato/tests/arch/mock-ratchet.test.ts') {
        continue
      }
      const count = countModuleSpies(readFileSync(file, 'utf8'))
      const allowed = MODULE_SPY_BASELINE[file] ?? 0
      if (count > allowed) {
        offenders.push(
          `${file}: ${count} module vi.spyOn calls, baseline allows ${allowed} (assert on DB/DTO/Outbox state or inject ports)`,
        )
      }
    }
    expect(offenders).toEqual([])
  })

  it('vi.mock("react-router") and vi.mock("sonner") never appear outside the pinned baseline files', () => {
    const rrOffenders: string[] = []
    const sonnerOffenders: string[] = []
    for (const file of listTestFiles()) {
      if (file === 'apps/kobato/tests/arch/mock-ratchet.test.ts') {
        continue
      }
      const source = readFileSync(file, 'utf8')
      if (REACT_ROUTER_MOCK_RE.test(source) && !REACT_ROUTER_MOCK_FILES.has(file)) {
        rrOffenders.push(file)
      }
      if (SONNER_MOCK_RE.test(source) && !SONNER_MOCK_FILES.has(file)) {
        sonnerOffenders.push(file)
      }
    }
    expect(rrOffenders).toEqual([])
    expect(sonnerOffenders).toEqual([])
  })
})
