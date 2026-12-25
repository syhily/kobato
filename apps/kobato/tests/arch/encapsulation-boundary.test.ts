import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Representatives of the 975 internal-only declarations reclaimed from public module exports in iteration #9
const INTERNAL_ONLY_DECLARATIONS: ReadonlyArray<{ file: string; name: string }> = [
  { file: 'apps/inkling-demo/src/components/TitleTextBox.tsx', name: 'TitleTextBoxRef' },
  { file: 'apps/inkling-demo/src/hooks/use-file-upload.ts', name: 'FileTypeConfig' },
  { file: 'apps/inkling-demo/src/utils/gifConfig.ts', name: 'TenorConfig' },
  { file: 'apps/kobato/src/lib/format-message.ts', name: 'UiMessageValues' },
  { file: 'apps/kobato/src/server/workspace/spa-shell.ts', name: 'SpaShellHandler' },
  { file: 'apps/kobato/src/ui/account/MyCommentsView.tsx', name: 'MyCommentEntityOption' },
  { file: 'apps/kobato/src/ui/account/filter-fields.ts', name: 'MyCommentFilterFieldKey' },
  { file: 'apps/kobato/src/ui/analytics/MetricName.tsx', name: 'languageDisplayName' },
  { file: 'apps/kobato/src/ui/analytics/metric-labels.ts', name: 'HeatmapMetricKey' },
  { file: 'apps/kobato/src/ui/analytics/time-labels.ts', name: 'TimeLabelOptions' },
  { file: 'apps/kobato/src/ui/analytics/use-analytics-query.ts', name: 'AnalyticsQuerySlice' },
  { file: 'apps/kobato/src/ui/analytics/use-analytics-state.ts', name: 'AnalyticsViewMode' },
  { file: 'apps/kobato/src/ui/analytics/use-event-stream.ts', name: 'UseEventStreamOptions' },
  { file: 'apps/kobato/src/ui/audit/filter-fields.tsx', name: 'auditFilterQuerySchema' },
  { file: 'apps/kobato/src/ui/comments/filter-fields.ts', name: 'STATUS_OPTIONS' },
  { file: 'apps/kobato/src/ui/comments/use-comments-controller.ts', name: 'CommentList' },
  { file: 'apps/kobato/src/ui/design/components/calendar.tsx', name: 'CalendarDayButton' },
  { file: 'apps/kobato/src/ui/design/components/filter-bar/calendar-picker.tsx', name: 'parseRange' },
  { file: 'apps/kobato/src/ui/design/components/filter-bar/status-fields.ts', name: 'StatusOptionSpec' },
  { file: 'apps/kobato/src/ui/design/components/filter-bar/text-filter.ts', name: 'CommentTextFilterOperator' },
  { file: 'apps/kobato/src/ui/design/components/filter-bar/types.ts', name: 'FilterFieldIcon' },
  { file: 'apps/kobato/src/ui/design/components/filter-bar/url-codec.ts', name: 'UrlFilterFieldDescriptor' },
  { file: 'apps/kobato/src/ui/design/components/image-edit/ImageEditorCanvas.tsx', name: 'CropRect' },
  { file: 'apps/kobato/src/ui/design/components/list/AdminInfiniteListBody.tsx', name: 'AdminInfiniteListBodyEmpty' },
  {
    file: 'apps/kobato/src/ui/design/components/list/AdminInfiniteListFooter.tsx',
    name: 'AdminInfiniteListFooterState',
  },
  { file: 'apps/kobato/src/ui/design/lib/sortable.tsx', name: 'SortableMove' },
  { file: 'apps/kobato/src/ui/design/lib/use-edit-dialog-target.ts', name: 'EditDialogTarget' },
  { file: 'apps/kobato/src/ui/design/lib/use-file-upload.ts', name: 'FileUploadToast' },
  { file: 'apps/kobato/src/ui/design/lib/use-filter-pills.ts', name: 'UseFilterPillsOptions' },
  { file: 'apps/kobato/src/ui/design/lib/use-list-page.tsx', name: 'ListFilterUrlCodec' },
]

const exportPattern = (name: string): RegExp =>
  new RegExp(`^export\\s+(?:async\\s+)?(?:function|const|let|class|interface|type)\\s+${name}\\b`, 'm')

describe('module encapsulation boundary (iteration #9: over-exported internal declarations reclaimed)', () => {
  it('keeps reclaimed internal helpers private (not re-exported from their defining modules)', () => {
    for (const { file, name } of INTERNAL_ONLY_DECLARATIONS) {
      const source = readFileSync(file, 'utf8')
      expect(exportPattern(name).test(source), `${file}: ${name}`).toBe(false)
    }
  })

  it('positive probes: export detector matches declaration exports and ignores local declarations or member access', () => {
    expect(exportPattern('helper').test('export function helper() {}')).toBe(true)
    expect(exportPattern('helper').test('export const helper = 1')).toBe(true)
    expect(exportPattern('helper').test('function helper() {}')).toBe(false)
    expect(exportPattern('helper').test('export { helper as other }')).toBe(false)
  })
})
